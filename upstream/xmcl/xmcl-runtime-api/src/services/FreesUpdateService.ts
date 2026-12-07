import { ServiceKey } from './Service'

export interface FreesUpdateAssetInfo {
  name: string
  bytes: number
  sha256: string
}

export type FreesUpdateChannel = 'stable' | 'beta' | 'alpha'

export interface FreesUpdateCheckResult {
  currentVersion: string
  latestVersion: string
  available: boolean
  channel: 'stable' | 'prerelease' | ''
  generatedAt: string
  releaseUrl: string
  assets: FreesUpdateAssetInfo[]
  usedStoredToken: boolean
  /** Release notes from the selected GitHub release (plain text, bounded). */
  notes: string
  error?: string
}

export interface FreesUpdateDownloadResult {
  path: string
  name: string
  bytes: number
  sha256: string
  version: string
}

export interface FreesUpdateInstallResult {
  /** `installing` means the installer was launched and the app will quit. */
  status: 'installing' | 'manual'
  path: string
  message: string
}

export interface FreesUpdateService {
  checkUpdate(token?: string, channel?: FreesUpdateChannel): Promise<FreesUpdateCheckResult>
  /** Download a signed release asset to the user's Downloads folder and verify its SHA-256. */
  downloadUpdate(assetName: string, token?: string): Promise<FreesUpdateDownloadResult>
  /** A previously downloaded, still-present update package (survives restarts). */
  getDownloadedUpdate(assetName?: string): Promise<FreesUpdateDownloadResult | null>
  /**
   * Re-verify a downloaded asset, refuse while games/worlds/pack transfers/backup
   * tasks are active, then start a safe install where the platform supports it.
   * On platforms without a trustworthy silent installer this reveals the file
   * for a verified manual install instead of pretending to update.
   */
  installDownloadedUpdate(assetName: string): Promise<FreesUpdateInstallResult>
  /** Authoritative host platform/arch used to pick the right installer asset. */
  getUpdateTarget(): Promise<{ platform: 'win32' | 'darwin' | 'linux'; arch: 'x64' | 'arm64' }>
  setUpdateToken(token: string): Promise<void>
  clearUpdateToken(): Promise<void>
  hasUpdateToken(): Promise<boolean>
}

export const FreesUpdateServiceKey: ServiceKey<FreesUpdateService> = 'FreesUpdateService'
