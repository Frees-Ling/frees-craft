import {
  FreesUpdateService as IFreesUpdateService,
  FreesUpdateServiceKey,
  type FreesUpdateCheckResult,
} from '@xmcl/runtime-api'
import {
  compareVersions,
  hashFile,
  verifyUpdateManifest,
  type SignedUpdateManifest,
  type UpdatePayload,
} from '@xmcl/frees-craft'
import { randomBytes } from 'node:crypto'
import { createWriteStream, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Inject, LauncherApp, LauncherAppKey } from '~/app'
import { AbstractService, ExposeServiceKey } from '~/service'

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
    const storedToken = await this.app.secretStorage.get(secretService, secretAccount).catch(() => undefined)
    const effectiveToken = (token?.trim() || storedToken?.trim() || '')
    const currentVersion = this.app.version === '0.0.0'
      ? (process.env.FREES_CRAFT_VERSION ?? '0.1.0-alpha.5')
      : this.app.version
    const base: FreesUpdateCheckResult = {
      currentVersion,
      latestVersion: '',
      available: false,
      channel: '',
      generatedAt: '',
      releaseUrl: `https://github.com/${repository}/releases`,
      assets: [],
      usedStoredToken: Boolean(!token?.trim() && storedToken?.trim()),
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
    const storedToken = await this.app.secretStorage.get(secretService, secretAccount).catch(() => undefined)
    const effectiveToken = token?.trim() || storedToken?.trim() || checkedToken
    const directory = join(this.app.host.getPath('downloads'), 'Frees Craft Updates', payload.version)
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    if (meta.bytes > 4 * 1024 * 1024 * 1024) throw new Error('update_asset_too_large')
    const target = join(directory, meta.name)
    const temporary = `${target}.${randomBytes(6).toString('hex')}.part`
    try {
      const response = await fetch(asset.url, {
        headers: {
          accept: 'application/octet-stream',
          ...(effectiveToken ? { authorization: `Bearer ${effectiveToken}` } : {}),
        },
      })
      if (!response.ok || !response.body) throw new Error(`update_asset_http_${response.status}`)
      const length = Number(response.headers.get('content-length') ?? '')
      if (Number.isFinite(length) && length > 0 && length !== meta.bytes) {
        throw new Error('update_asset_size_mismatch')
      }
      await pipeline(
        Readable.fromWeb(response.body as unknown as import('node:stream/web').ReadableStream),
        createWriteStream(temporary, { mode: 0o600 }),
      )
      if (statSync(temporary).size !== meta.bytes || hashFile(temporary, 'sha256') !== meta.sha256) {
        throw new Error('update_asset_verify_failed')
      }
      renameSync(temporary, target)
      return { path: target, name: meta.name, bytes: meta.bytes, sha256: meta.sha256, version: payload.version }
    } catch (error) {
      rmSync(temporary, { force: true })
      throw error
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
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    })
    if (response.status === 404 && !token) throw new Error('update_auth_required')
    if (!response.ok) throw new Error(`update_http_${response.status}`)
    return await response.json() as T
  }

  private async downloadAsset(asset: GithubAsset, token: string) {
    const response = await fetch(asset.url, {
      headers: {
        accept: 'application/octet-stream',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    })
    if (!response.ok) throw new Error(`update_asset_http_${response.status}`)
    return new Uint8Array(await response.arrayBuffer())
  }
}

function describeError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : String(error)
  return message || fallback
}
