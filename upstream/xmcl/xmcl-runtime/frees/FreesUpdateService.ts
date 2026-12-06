import {
  FreesUpdateService as IFreesUpdateService,
  FreesUpdateServiceKey,
  type FreesUpdateCheckResult,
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
import { createWriteStream, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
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
  html_url: string
  draft: boolean
  prerelease: boolean
  assets: GithubAsset[]
}

@ExposeServiceKey(FreesUpdateServiceKey)
export class FreesUpdateService extends AbstractService implements IFreesUpdateService {
  private lastCheck:
    | { release: GithubRelease; payload: UpdatePayload; token: string }
    | undefined

  constructor(@Inject(LauncherAppKey) app: LauncherApp) {
    super(app)
  }

  async checkUpdate(token?: string): Promise<FreesUpdateCheckResult> {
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
      usedStoredToken: false,
    }
    let releases: GithubRelease[]
    try {
      releases = await this.fetchJson<GithubRelease[]>(
        `https://api.github.com/repos/${repository}/releases?per_page=10`,
        effectiveToken,
      )
    } catch (error) {
      return { ...base, error: describeError(error, 'update_check_failed') }
    }
    if (!Array.isArray(releases)) return { ...base, error: 'update_check_failed' }
    const published = releases.filter((release) => !release.draft && Array.isArray(release.assets))
    if (!published.length) return { ...base, error: 'update_no_release' }
    const latest = published.reduce((best, release) =>
      compareVersions(release.tag_name, best.tag_name) > 0 ? release : best)
    base.latestVersion = latest.tag_name.replace(/^v/, '')
    base.available = compareVersions(base.latestVersion, currentVersion) > 0
    base.releaseUrl = latest.html_url
    const manifestAsset = latest.assets.find((asset) => asset.name === 'update-manifest.json')
    if (!manifestAsset) return { ...base, error: 'update_manifest_missing' }
    try {
      const bytes = await this.downloadAsset(manifestAsset, effectiveToken)
      if (bytes.byteLength > maxManifestBytes) return { ...base, error: 'update_manifest_too_large' }
      const manifest = JSON.parse(new TextDecoder().decode(bytes)) as SignedUpdateManifest
      const payload = verifyUpdateManifest(manifest)
      if (payload.version !== latest.tag_name.replace(/^v/, '')) throw new Error('update_manifest_release_mismatch')
      base.channel = payload.channel
      base.generatedAt = payload.generatedAt
      base.latestVersion = payload.version
      base.available = compareVersions(payload.version, currentVersion) > 0
      base.assets = payload.assets.map((asset) => ({ ...asset }))
      this.lastCheck = { release: latest, payload, token: effectiveToken }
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
    const { release, payload, token: checkedToken } = this.lastCheck
    const meta = payload.assets.find((asset) => asset.name === assetName)
    if (!meta) throw new Error('update_asset_unknown')
    const asset = release.assets.find((candidate) => candidate.name === assetName)
    if (!asset) throw new Error('update_asset_missing')
    const effectiveToken = token?.trim() || checkedToken
    const tasks = await this.app.registry.get(kTasks)
    const task = tasks.create<DownloadUpdateTask>({
      type: 'downloaUpdate',
      key: `frees-update-${payload.version}-${meta.name}`,
      operation: 'manual',
      version: payload.version,
    })
    const signal = task.controller.signal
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
      try {
        const response = await fetch(this.assetUrl(asset, effectiveToken), {
          signal,
          headers: {
            accept: 'application/octet-stream',
            ...(effectiveToken ? { authorization: `Bearer ${effectiveToken}` } : {}),
          },
        })
        if (!response.ok || !response.body) throw new Error(`update_asset_http_${response.status}`)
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
        return { path: target, name: meta.name, bytes: meta.bytes, sha256: meta.sha256, version: payload.version }
      } catch (error) {
        progress.speed = 0
        rmSync(temporary, { force: true })
        throw error
      }
    })())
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
    if (url.protocol !== 'https:' || (token
      ? url.hostname !== 'api.github.com' || !url.pathname.startsWith(`/repos/${repository}/releases/assets/`)
      : url.hostname !== 'github.com' || !url.pathname.startsWith(`/${repository}/releases/download/`))) {
      throw new Error('update_asset_url_invalid')
    }
    return url.href
  }

  private async downloadAsset(asset: GithubAsset, token: string) {
    if (asset.size > maxManifestBytes) throw new Error('update_manifest_too_large')
    const response = await fetch(this.assetUrl(asset, token), {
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
