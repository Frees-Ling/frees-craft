import {
  FreesUpdateService as IFreesUpdateService,
  FreesUpdateServiceKey,
  type FreesUpdateCheckResult,
} from '@xmcl/runtime-api'
import {
  compareVersions,
  verifyUpdateManifest,
  type SignedUpdateManifest,
} from '@xmcl/frees-craft'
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
  constructor(@Inject(LauncherAppKey) app: LauncherApp) {
    super(app)
  }

  async checkUpdate(token?: string): Promise<FreesUpdateCheckResult> {
    const storedToken = await this.app.secretStorage.get(secretService, secretAccount).catch(() => undefined)
    const effectiveToken = (token?.trim() || storedToken?.trim() || '')
    const currentVersion = this.app.version === '0.0.0'
      ? (process.env.FREES_CRAFT_VERSION ?? '0.1.0-alpha.3')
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
      return base
    } catch (error) {
      return { ...base, error: describeError(error, 'update_manifest_invalid') }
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
