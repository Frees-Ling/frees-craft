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

export interface FreesUpdateService {
  checkUpdate(token?: string): Promise<FreesUpdateCheckResult>
  setUpdateToken(token: string): Promise<void>
  clearUpdateToken(): Promise<void>
  hasUpdateToken(): Promise<boolean>
}

export const FreesUpdateServiceKey: ServiceKey<FreesUpdateService> = 'FreesUpdateService'
