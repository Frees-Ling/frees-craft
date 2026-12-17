import { describe, expect, it, vi } from 'vitest'
import { getAutoSelectedJava, type JavaRecord } from '@xmcl/runtime-api'
import { findLaunchRuntime, resolveLaunchJava } from './gameLaunchJava'

const java = (majorVersion: number): JavaRecord => ({
  path: '/custom/' + majorVersion, version: String(majorVersion), majorVersion, valid: true,
})
const select = (records: JavaRecord[]) => getAutoSelectedJava(records, '1.20.1', '47.0.0')
const lookup = (all: JavaRecord[] = []) => ({
  getJavaState: vi.fn(async () => ({ all })),
  resolveJava: vi.fn(async (path: string): Promise<JavaRecord | undefined> => all.find(record => record.path === path)),
  refreshLocalJava: vi.fn(async (_force: boolean) => {}),
})
function catalog(supported: number[]) {
  return {
    getSupportedMajorJavaVersions: vi.fn(async () => supported),
    getJavaVendors: vi.fn(async () => [{ uid: 'other', name: 'Other' }, { uid: 'temurin', name: 'Temurin' }]),
    getMajorJavaVersionsFromVendor: vi.fn(async (_vendor: string) =>
      supported.map(major => ({ version: 'java' + major, sha256: 'hash-' + major }))),
    getJavaRuntimes: vi.fn(async (vendor: string, version: string, _hash?: string) => vendor === 'temurin' ? [] : [
      { vendor, version, runtimeUrl: 'https://example.invalid/runtime', name: version, displayVersion: version, path: '/java' },
    ]),
  }
}

describe('Frees Craft launcher runtime selection', () => {
  it('uses a compatible custom path even when the scanner found no Java', async () => {
    const service = lookup()
    service.resolveJava.mockResolvedValue(java(17))
    const install = vi.fn()
    await expect(resolveLaunchJava(service, select, java(17).path, install)).resolves.toEqual(java(17))
    expect(service.refreshLocalJava).not.toHaveBeenCalled()
    expect(install).not.toHaveBeenCalled()
  })

  it('preserves per-runtime switches after probing a manual pin', async () => {
    const service = lookup([{ ...java(17), vmOptions: ['-ea'] }])
    service.resolveJava.mockResolvedValue(java(17))
    const result = await resolveLaunchJava(service, select, java(17).path, vi.fn())
    expect(result.vmOptions).toEqual(['-ea'])
  })

  it('rejects a broken or incompatible pin without overriding it', async () => {
    const service = lookup([java(17)])
    const install = vi.fn()
    for (const pin of [undefined, { ...java(17), valid: false }, java(21)]) {
      service.resolveJava.mockResolvedValue(pin)
      await expect(resolveLaunchJava(service, select, '/pin', install)).rejects.toThrow('java_incompatible:=17')
    }
    expect(install).not.toHaveBeenCalled()
  })

  it('skips a stale preferred path and reuses another compatible Java without downloading', async () => {
    const stale = { ...java(17), path: '/removed/java' }
    const stillValid = { ...java(17), vmOptions: ['-ea'] }
    const service = lookup([stale, stillValid])
    service.resolveJava.mockResolvedValueOnce(undefined)
    const install = vi.fn()
    await expect(resolveLaunchJava(service, records => getAutoSelectedJava(records, '1.20.1', '47.0.0', undefined, stale.path), undefined, install)).resolves.toEqual(stillValid)
    expect(service.resolveJava.mock.calls.map(([path]) => path)).toEqual([stale.path, stillValid.path])
    expect(service.refreshLocalJava).not.toHaveBeenCalled()
    expect(install).not.toHaveBeenCalled()
  })

  it('rechecks the cached binary version and does not accept an unprobeable replacement', async () => {
    const cached = java(17)
    const service = lookup([cached])
    service.resolveJava.mockResolvedValue({ ...java(21), path: cached.path })
    const install = vi.fn(async () => {
      service.resolveJava.mockResolvedValue(undefined)
    })
    await expect(resolveLaunchJava(service, select, undefined, install)).rejects.toThrow('java_incompatible:=17')
    expect(install).toHaveBeenCalledOnce()
    expect(service.resolveJava).toHaveBeenCalledTimes(3)
    expect(service.refreshLocalJava).toHaveBeenCalledTimes(2)
  })

  it('probes live cached Java once, without refreshing a healthy installation', async () => {
    const service = lookup([java(17)])
    const install = vi.fn()
    await expect(resolveLaunchJava(service, select, undefined, install)).resolves.toEqual(java(17))
    expect(service.resolveJava).toHaveBeenCalledOnce()
    expect(service.refreshLocalJava).not.toHaveBeenCalled()
    expect(install).not.toHaveBeenCalled()
  })

  it('rescans before downloading and confirms the installed Java afterwards', async () => {
    const all = [java(21)]
    const service = lookup(all)
    const install = vi.fn(async () => { all.push(java(17)) })
    await expect(resolveLaunchJava(service, select, undefined, install)).resolves.toEqual(java(17))
    expect(install).toHaveBeenCalledOnce()
    expect(service.refreshLocalJava).toHaveBeenCalledTimes(2)
  })

  it('will not download an incompatible higher major for an exact Forge requirement', async () => {
    const installer = catalog([21, 25])
    await expect(findLaunchRuntime(installer, select([]).preference)).rejects.toThrow('java_incompatible:=17')
    expect(installer.getJavaVendors).not.toHaveBeenCalled()
  })

  it('tries a second vendor for the same compatible Java when no platform build exists', async () => {
    const installer = catalog([21, 17])
    await expect(findLaunchRuntime(installer, select([]).preference)).resolves.toMatchObject({
      vendor: 'other', majorVersion: 17, version: 'java17', metadataSha256: 'hash-17',
    })
    expect(installer.getJavaRuntimes.mock.calls.map(call => call[0])).toEqual(['temurin', 'other'])
  })

  it('recovers from an unavailable vendor catalog without masking a total failure', async () => {
    const installer = catalog([17])
    const error = new Error('Java catalog offline')
    installer.getMajorJavaVersionsFromVendor.mockRejectedValueOnce(error)
    await expect(findLaunchRuntime(installer, select([]).preference)).resolves.toMatchObject({ vendor: 'other', majorVersion: 17 })
    installer.getMajorJavaVersionsFromVendor.mockRejectedValue(error)
    await expect(findLaunchRuntime(installer, select([]).preference)).rejects.toBe(error)
  })

  it('does not continue to another vendor on cancellation or checksum errors', async () => {
    const installer = catalog([17])
    const canceled = Object.assign(new Error('stop'), { name: 'AbortError' })
    installer.getMajorJavaVersionsFromVendor.mockRejectedValueOnce(canceled)
    await expect(findLaunchRuntime(installer, select([]).preference)).rejects.toBe(canceled)
    expect(installer.getMajorJavaVersionsFromVendor).toHaveBeenCalledOnce()
    installer.getJavaRuntimes.mockRejectedValueOnce(new Error('metadata checksum mismatch'))
    await expect(findLaunchRuntime(installer, select([]).preference)).rejects.toThrow('checksum mismatch')
    expect(installer.getJavaRuntimes).toHaveBeenCalledOnce()
  })

  it('uses explicit allowed majors without filling gaps in the list', async () => {
    const installer = catalog([18, 19, 21])
    const { preference } = getAutoSelectedJava([], '1.7.10', undefined, { compatibleJavaMajors: [17, 21] })
    await expect(findLaunchRuntime(installer, preference)).resolves.toMatchObject({ version: 'java21' })
    expect(installer.getJavaRuntimes.mock.calls.every(call => call[1] === 'java21')).toBe(true)
  })
})
