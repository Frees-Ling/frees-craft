import {
  FreesUpdateService as IFreesUpdateService,
  FreesUpdateServiceKey,
  type FreesUpdateCheckResult,
  type FreesUpdateChannel,
  type FreesUpdateDownloadResult,
  type FreesUpdateInstallResult,
  type DownloadUpdateTask,
} from '@xmcl/runtime-api'
import {
  compareVersions,
  verifyUpdateManifest,
  type SignedUpdateManifest,
  type UpdatePayload,
} from '@xmcl/frees-craft'
import { createHash, randomBytes } from 'node:crypto'
import { version as developmentVersion } from '../../../../package.json'
import { createReadStream, createWriteStream, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { assetMatchesTarget, matchesUpdateChannel } from './updateChannel'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Inject, LauncherApp, LauncherAppKey } from '~/app'
import { AbstractService, ExposeServiceKey } from '~/service'
import { kTasks } from '~/infra/task'
import { HAS_DEV_SERVER, IS_DEV } from '~/constant'

const repository = 'Frees-Ling/frees-craft'
const secretService = 'frees-update'
const secretAccount = 'github-token'
const maxManifestBytes = 512 * 1024
const updateDownloadIdleMs = 60_000

interface GithubAsset {
  id: number
  name: string
  size: number
  browser_download_url: string
  url: string
}

interface GithubRelease {
  tag_name: string
  name: string
  body?: string
  html_url: string
  draft: boolean
  prerelease: boolean
  assets: GithubAsset[]
}


@ExposeServiceKey(FreesUpdateServiceKey)
export class FreesUpdateService extends AbstractService implements IFreesUpdateService {
  private installing = false
  private checkRevision = 0
  private lastCheck:
    | { release: GithubRelease; payload: UpdatePayload; manifest: SignedUpdateManifest; token: string }
    | undefined
  private downloading?: Map<string, Promise<FreesUpdateDownloadResult>>
  private downloaded?: Map<string, SignedUpdateManifest>

  constructor(@Inject(LauncherAppKey) app: LauncherApp) {
    super(app)
  }

  async checkUpdate(token?: string, channel: FreesUpdateChannel = 'stable'): Promise<FreesUpdateCheckResult> {
    const revision = this.checkRevision = (this.checkRevision ?? 0) + 1
    this.lastCheck = undefined
    // Public releases use anonymous requests. Old saved credentials must not
    // turn an otherwise public update check into an authentication failure.
    const effectiveToken = token?.trim() || ''
    const currentVersion = freesSoftwareVersion(this.app.version)
    const base: FreesUpdateCheckResult = {
      currentVersion,
      latestVersion: '',
      available: false,
      channel: '',
      generatedAt: '',
      releaseUrl: `https://github.com/${repository}/releases`,
      assets: [],
      notes: '',
      usedStoredToken: false,
    }
    const published: GithubRelease[] = []
    // Stable releases may be buried behind dozens of alpha builds.
    const pageSize = 100
    try {
      for (let page = 1; page <= 5; page++) {
        const releases = await this.fetchJson<GithubRelease[]>(
          `https://api.github.com/repos/${repository}/releases?per_page=${pageSize}&page=${page}`,
          effectiveToken,
        )
        if (!Array.isArray(releases)) return { ...base, error: 'update_check_failed' }
        published.push(...releases.filter(release => release && !release.draft &&
          typeof release.tag_name === 'string' && Array.isArray(release.assets) &&
          matchesUpdateChannel(release, channel)))
        if (releases.length < pageSize || published.length) break
        if (page === 5) return { ...base, error: 'update_release_scan_limit' }
      }
    } catch (error) {
      return { ...base, error: describeError(error, 'update_check_failed') }
    }
    if (!published.length) return { ...base, error: 'update_no_release' }
    const latest = published.reduce((best, release) =>
      compareVersions(release.tag_name, best.tag_name) > 0 ? release : best)
    base.latestVersion = latest.tag_name.replace(/^v/, '')
    base.releaseUrl = latest.html_url
    base.notes = typeof latest.body === 'string' ? latest.body.slice(0, 20_000) : ''
    const manifestAsset = latest.assets.find((asset) => asset.name === 'update-manifest.json')
    if (!manifestAsset) return { ...base, error: 'update_manifest_missing' }
    try {
      const bytes = await this.downloadAsset(manifestAsset, effectiveToken)
      if (bytes.byteLength > maxManifestBytes) return { ...base, error: 'update_manifest_too_large' }
      const manifest = JSON.parse(new TextDecoder().decode(bytes)) as SignedUpdateManifest
      const payload = verifyUpdateManifest(manifest)
      if (payload.version !== latest.tag_name.replace(/^v/, '')) throw new Error('update_manifest_release_mismatch')
      if (channel === 'stable' ? payload.channel !== 'stable' : payload.channel !== 'prerelease') {
        throw new Error('update_channel_mismatch')
      }
      base.channel = payload.channel
      base.generatedAt = payload.generatedAt
      base.latestVersion = payload.version
      base.available = compareVersions(payload.version, currentVersion) > 0
      base.assets = payload.assets.map((asset) => ({ ...asset }))
      if (base.available && revision === this.checkRevision) this.lastCheck = { release: latest, payload, manifest, token: effectiveToken }
      return base
    } catch (error) {
      return { ...base, error: describeError(error, 'update_manifest_invalid') }
    }
  }

  async downloadUpdate(assetName: string, token?: string) {
    if (!this.lastCheck) {
      const result = await this.checkUpdate(token)
      if (result.error || !this.lastCheck) throw new Error(result.error ?? 'update_not_checked')
    }
    const { release, payload, manifest, token: checkedToken } = this.lastCheck
    const meta = payload.assets.find((asset) => asset.name === assetName)
    if (!meta) throw new Error('update_asset_unknown')
    const asset = release.assets.find((candidate) => candidate.name === assetName)
    if (!asset) throw new Error('update_asset_missing')
    const effectiveToken = token?.trim() || checkedToken
    const active = this.downloading ??= new Map()
    const key = JSON.stringify([payload.version, meta.name])
    const existing = active.get(key)
    if (existing) return existing
    const operation = this.downloadVerifiedAsset(payload, manifest, meta, asset, effectiveToken)
    active.set(key, operation)
    try {
      return await operation
    } finally {
      active.delete(key)
    }
  }

  private async downloadVerifiedAsset(
    payload: UpdatePayload,
    manifest: SignedUpdateManifest,
    meta: UpdatePayload['assets'][number],
    asset: GithubAsset,
    effectiveToken: string,
  ): Promise<FreesUpdateDownloadResult> {
    const tasks = await this.app.registry.get(kTasks)
    const task = tasks.create<DownloadUpdateTask>({
      type: 'downloaUpdate',
      key: `frees-update-${payload.version}-${meta.name}`,
      operation: 'manual',
      version: payload.version,
    })
    const idle = new AbortController()
    const signal = AbortSignal.any([task.controller.signal, idle.signal])
    task.substate = { type: 'download-update.manual' }
    // The signed manifest is the authoritative size, so this total is known.
    // Downloads are cancellable but not resumable; report that truthfully.
    const progress = task.progress = {
      url: asset.browser_download_url,
      total: meta.bytes,
      progress: 0,
      speed: 0,
      acceptRanges: false,
    }
    return task.wrap((async () => {
      signal.throwIfAborted()
      const directory = join(this.app.host.getPath('downloads'), 'Frees Craft Updates', payload.version)
      mkdirSync(directory, { recursive: true, mode: 0o700 })
      if (meta.bytes > 4 * 1024 * 1024 * 1024) throw new Error('update_asset_too_large')
      const target = join(directory, meta.name)
      const temporary = `${target}.${randomBytes(6).toString('hex')}.part`
      let deadline: ReturnType<typeof setTimeout> | undefined
      const markProgress = () => {
        clearTimeout(deadline)
        deadline = setTimeout(() => idle.abort(new Error('update_asset_idle_timeout')), updateDownloadIdleMs)
        deadline.unref()
      }
      try {
        markProgress()
        const response = await fetch(this.assetUrl(asset, effectiveToken), {
          signal,
          headers: {
            accept: 'application/octet-stream',
            ...(effectiveToken ? { authorization: `Bearer ${effectiveToken}` } : {}),
          },
        })
        if (!response.ok || !response.body) throw new Error(`update_asset_http_${response.status}`)
        markProgress()
        const length = Number(response.headers.get('content-length') ?? '')
        if (Number.isFinite(length) && length > 0 && length !== meta.bytes) {
          await response.body.cancel()
          throw new Error('update_asset_size_mismatch')
        }
        let received = 0
        const startedAt = performance.now()
        const hash = createHash('sha256')
        const sizeGuard = new Transform({
          transform(chunk, _encoding, callback) {
            received += chunk.length
            if (received > meta.bytes) {
              callback(new Error('update_asset_size_mismatch'))
              return
            }
            if (chunk.length) markProgress()
            hash.update(chunk)
            progress.progress = received
            progress.speed = received * 1000 / Math.max(1, performance.now() - startedAt)
            callback(null, chunk)
          },
        })
        await pipeline(
          Readable.fromWeb(response.body as unknown as import('node:stream/web').ReadableStream),
          sizeGuard,
          createWriteStream(temporary, { mode: 0o600, flags: 'wx' }),
          { signal },
        )
        signal.throwIfAborted()
        if (statSync(temporary).size !== meta.bytes || hash.digest('hex') !== meta.sha256) {
          throw new Error('update_asset_verify_failed')
        }
        signal.throwIfAborted()
        renameSync(temporary, target)
        progress.speed = 0
        const record = { path: target, name: meta.name, bytes: meta.bytes, sha256: meta.sha256, version: payload.version }
        ;(this.downloaded ??= new Map()).set(meta.name, manifest)
        this.persistDownloaded(meta.name, manifest)
        return record
      } catch (error) {
        progress.speed = 0
        try { rmSync(temporary, { force: true }) } catch { /* Preserve the original error. */ }
        throw signal.aborted ? signal.reason : error
      } finally {
        clearTimeout(deadline)
      }
    })())
  }

  private downloadedRecordPath() {
    return this.getAppDataPath('frees-update-download.json')
  }

  // A cache is only a hint. Never accept a path or a digest supplied by
  // local metadata. Legacy unsigned records require a new download.
  private readDownloadedRecords(): Map<string, SignedUpdateManifest> {
    try {
      const path = this.downloadedRecordPath()
      const stat = lstatSync(path)
      if (!stat.isFile() || stat.size > maxManifestBytes * 8) return new Map()
      const raw = JSON.parse(readFileSync(path, 'utf8'))
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return new Map()
      return new Map(Object.entries<SignedUpdateManifest>(raw).slice(-4))
    } catch {
      return new Map()
    }
  }

  private persistDownloaded(name: string, manifest: SignedUpdateManifest) {
    let temp: string | undefined
    try {
      const records = this.readDownloadedRecords()
      records.delete(name)
      records.set(name, manifest)
      const destination = this.downloadedRecordPath()
      temp = destination + '.' + randomBytes(6).toString('hex') + '.tmp'
      const recent = Object.fromEntries([...records].slice(-4))
      writeFileSync(temp, JSON.stringify(recent), { mode: 0o600, flag: 'wx' })
      renameSync(temp, destination)
    } catch {
      // An unavailable cache must not invalidate the in-memory download.
      if (temp) {
        try { rmSync(temp, { force: true }) } catch {}
      }
    }
  }

  async getDownloadedUpdate(assetName?: string): Promise<FreesUpdateDownloadResult | null> {
    const records = this.readDownloadedRecords()
    for (const [key, manifest] of this.downloaded ?? []) records.set(key, manifest)
    const target = await this.getUpdateTarget()
    const candidates: FreesUpdateDownloadResult[] = []
    for (const [name, manifest] of records) {
      if (assetName && name !== assetName) continue
      try {
        const { version, assets } = verifyUpdateManifest(manifest)
        if (compareVersions(version, freesSoftwareVersion(this.app.version)) <= 0) continue
        const asset = assets.find(a => a.name === name)
        if (!asset || !assetMatchesTarget(name, target.platform, target.arch)) continue
        const path = join(this.app.host.getPath('downloads'), 'Frees Craft Updates', version, name)
        const stat = lstatSync(path)
        if (stat.isFile() && stat.size === asset.bytes) candidates.push({ ...asset, path, version })
      } catch {
        // Ignore stale, unreadable or unsigned entries independently.
      }
    }
    candidates.sort((a, b) => compareVersions(b.version, a.version))
    for (const record of candidates) {
      try {
        if (await sha256File(record.path) === record.sha256) return record
      } catch {
        // A cleaned downloads folder must not interrupt application startup.
      }
    }
    return null
  }

  async getUpdateTarget(): Promise<{ platform: 'win32' | 'darwin' | 'linux'; arch: 'x64' | 'arm64' }> {
    return {
      platform: process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'linux',
      arch: process.arch === 'arm64' ? 'arm64' : 'x64',
    }
  }

  async installDownloadedUpdate(assetName: string): Promise<FreesUpdateInstallResult> {
    if (this.installing) throw new Error('update_install_blocked:软件更新正在安装')
    this.installing = true
    try {
      return await this.installVerifiedDownload(assetName)
    } finally {
      this.installing = false
    }
  }

  private async installVerifiedDownload(assetName: string): Promise<FreesUpdateInstallResult> {
    const record = await this.getDownloadedUpdate(assetName)
    if (!record) throw new Error('update_not_downloaded')
    const target = await this.getUpdateTarget()
    if (!assetMatchesTarget(record.name, target.platform, target.arch)) throw new Error('update_asset_platform_mismatch')

    // Installing quits the app, so refuse while anything is running that must
    // not be interrupted. The check is done after hash verification so no
    // partially verified file can be launched.
    // Loaded lazily: importing the whole FreesCraftService at module scope
    // drags in the full runtime graph (and breaks isolated unit tests).
    const { FreesCraftService } = await import('./FreesCraftService')
    const craft = await this.app.registry.get(FreesCraftService)
    if (!craft) throw new Error('update_safety_check_unavailable')
    const blockers = await craft.beginUpdateInstall()
    if (blockers.length) throw new Error(`update_install_blocked:${blockers.join('；')}`)

    try {
      // Only the NSIS setup is a silent installer. A portable exe is never
      // executed as an installer; it is revealed for manual replacement.
      if (target.platform === 'win32' && /-setup\.exe$/i.test(record.name)) {
        const child = spawn(record.path, ['/S'], { detached: true, stdio: 'ignore', windowsHide: true })
        // A failed spawn is asynchronous; keep the app alive and unlock it.
        await once(child, 'spawn')
        child.unref()
        setTimeout(() => { void this.app.quit() }, 1200)
        return { status: 'installing', path: record.path, message: '安装程序已启动，应用即将退出。' }
      }
    } catch (error) {
      await craft.cancelUpdateInstall().catch(() => undefined)
      throw error
    }

    await craft.cancelUpdateInstall().catch(() => undefined)
    this.app.shell.showItemInFolder(record.path)
    return {
      status: 'manual',
      path: record.path,
      message: target.platform === 'darwin'
        ? '安装包已校验并在访达中显示。请退出 Frees Craft 后打开安装包完成升级。'
        : '安装包已校验并显示位置。请退出应用后手动完成安装。',
    }
  }

  async setUpdateToken(token: string): Promise<void> {
    const value = token.trim()
    if (value.length < 8 || value.length > 512 || /\s/.test(value)) throw new Error('update_token_invalid')
    await this.app.secretStorage.put(secretService, secretAccount, value)
  }

  async clearUpdateToken(): Promise<void> {
    await this.app.secretStorage.put(secretService, secretAccount, '')
  }

  async hasUpdateToken(): Promise<boolean> {
    const value = await this.app.secretStorage.get(secretService, secretAccount).catch(() => undefined)
    return Boolean(value?.trim())
  }

  private async fetchJson<T>(url: string, token: string): Promise<T> {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(20_000),
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    })
    if (response.status === 404) throw new Error('update_repository_unavailable')
    if (response.status === 403 || response.status === 429) throw new Error('update_rate_limited')
    if (!response.ok) throw new Error(`update_http_${response.status}`)
    return await response.json() as T
  }

  private assetUrl(asset: GithubAsset, token: string) {
    const url = new URL(token ? asset.url : asset.browser_download_url)
    // Only GitHub release endpoints may receive an optional credential.
    if (url.protocol !== 'https:' || url.port || url.username || url.password || (token
      ? url.hostname !== 'api.github.com' || !url.pathname.startsWith(`/repos/${repository}/releases/assets/`)
      : url.hostname !== 'github.com' || !url.pathname.startsWith(`/${repository}/releases/download/`))) {
      throw new Error('update_asset_url_invalid')
    }
    return url.href
  }

  private async downloadAsset(asset: GithubAsset, token: string) {
    if (asset.size > maxManifestBytes) throw new Error('update_manifest_too_large')
    const response = await fetch(this.assetUrl(asset, token), {
      signal: AbortSignal.timeout(30_000),
      headers: {
        accept: 'application/octet-stream',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    })
    if (!response.ok) throw new Error(`update_asset_http_${response.status}`)
    if (!response.body) throw new Error('update_manifest_empty')
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > maxManifestBytes) throw new Error('update_manifest_too_large')
        chunks.push(value)
      }
    } finally {
      await reader.cancel().catch(() => {})
      reader.releaseLock()
    }
    return Buffer.concat(chunks)
  }
}

function describeError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : String(error)
  return message || fallback
}

export function freesSoftwareVersion(hostVersion: string, development = IS_DEV || HAS_DEV_SERVER) {
  return development || hostVersion === '0.0.0' ? developmentVersion : hostVersion
}

function sha256File(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    createReadStream(path)
      .on('error', reject)
      .on('data', chunk => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
  })
}
