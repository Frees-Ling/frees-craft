import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { beginUpdateCheck, downloaded, readUpdateCache, updateChannel, updateVersion } from './updateNotice'
import { selectUpdateAsset } from './updateAssets'

const file = { name: 'Frees-0.2.0-arm64.dmg', version: '0.2.0', bytes: 200, sha256: 'abc', path: '/fixture' }
beforeEach(() => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k), setItem: (k: string, v: string) => data.set(k, v) })
  updateChannel.value = 'stable'
  downloaded.value = null
  updateVersion.value = ''
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('update notice state', () => {
  it('does not show download success without an exact, verified service result', () => {
    const req = beginUpdateCheck('0.1.0')
    req.publish(file.version, file.name)
    expect(req.accept(null, file.version, file.name)).toBe(false)
    expect(req.accept({ ...file, name: 'other' }, file.version, file.name)).toBe(false)
    expect(req.accept({ ...file, version: '0.1.9' }, file.version, file.name)).toBe(false)
    expect(downloaded.value).toBeNull()
    expect(req.accept(file, file.version, file.name)).toBe(true)
    req.publish('', '')
    expect(downloaded.value).toBeNull()
  })
  it('rejects stale release checks even after a switch back', () => {
    const req = beginUpdateCheck('0.1.0')
    req.publish(file.version, file.name)
    updateChannel.value = 'beta'
    updateChannel.value = 'stable'
    req.publish('0.3.1', file.name)
    expect(req.accept(file, file.version, file.name)).toBe(false)
    expect(updateVersion.value).toBe('')
    expect(downloaded.value).toBeNull()
  })
  it('does not let an older check overwrite a new result', () => {
    const old = beginUpdateCheck('0.1.0')
    beginUpdateCheck('0.1.0').publish('0.3.2', 'new.dmg')
    old.publish('0.2.0', 'old.dmg')
    expect(updateVersion.value).toBe('0.3.2')
  })
  it('invalidates cache on expiry, clock reversal, channel or installed version changes', () => {
    vi.useFakeTimers()
    vi.setSystemTime(10000)
    beginUpdateCheck('0.1.0').publish(file.version, file.name)
    expect(readUpdateCache('0.1.0', 1000)?.assetName).toBe(file.name)
    expect(readUpdateCache('0.2.0', 1000)).toBeUndefined()
    vi.setSystemTime(11000)
    expect(readUpdateCache('0.1.0', 1000)).toBeUndefined()
    vi.setSystemTime(9000)
    expect(readUpdateCache('0.1.0', 1000)).toBeUndefined()
    vi.setSystemTime(10000)
    updateChannel.value = 'alpha'
    expect(readUpdateCache('0.1.0', 1000)).toBeUndefined()
  })
  it('does not offer Linux/Windows zip files on macOS or infer arch from a prefix', () => {
    expect(selectUpdateAsset([{ name: 'game-win-x64.zip' }, { name: 'game-linux-x64.zip' }], 'darwin', 'x64')).toBeUndefined()
    expect(selectUpdateAsset([{ name: 'game-arm64-build-win-x64-setup.exe' }], 'win32', 'arm64')).toBeUndefined()
  })
})
