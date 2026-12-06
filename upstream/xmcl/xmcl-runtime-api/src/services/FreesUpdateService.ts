import { ServiceKey } from './Service'

export interface FreesUpdateAssetInfo {
  name: string
  bytes: number
  sha256: string
}

export interface FreesUpdateCheckResult {
  currentVersion: string
  latestVersion: string
  available: boolean
  channel: 'stable' | 'prerelease' | ''
  generatedAt: string
  releaseUrl: string
  assets: FreesUpdateAssetInfo[]
  usedStoredToken: boolean
  error?: string
}

export interface FreesUpdateDownloadResult {
  path: string
  name: string
  bytes: number
  sha256: string
  version: string
}

export interface FreesUpdateService {
  checkUpdate(token?: string): Promise<FreesUpdateCheckResult>
  /** Download a signed release asset to the user's Downloads folder and verify its SHA-256. */
  downloadUpdate(assetName: string, token?: string): Promise<FreesUpdateDownloadResult>
  setUpdateToken(token: string): Promise<void>
  clearUpdateToken(): Promise<void>
  hasUpdateToken(): Promise<boolean>
}

export const FreesUpdateServiceKey: ServiceKey<FreesUpdateService> = 'FreesUpdateService'
