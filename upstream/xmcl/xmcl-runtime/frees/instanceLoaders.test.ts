import { describe, expect, it, vi } from 'vitest'
import { getInstanceLoaderVersions } from './instanceLoaders'

function catalog() {
  return {
    getFabricVersions: vi.fn(async () => ({ gameVersions: ['1.20.1'], loaderVersions: [{ version: '0.16.14', maven: '' }] })),
    getQuiltVersions: vi.fn(async () => ({ gameVersions: ['1.20.1'], loaderVersions: [{ version: '0.29.2', maven: '' }] })),
    getForgeVersions: vi.fn(async () => []),
    getNeoForgedVersions: vi.fn(async () => []),
    getOptifineVersions: vi.fn(async () => [
      { mcversion: '1.20.1', type: 'HD_U', patch: 'I6' },
      { mcversion: '1.19.4', type: 'HD_U', patch: 'I4' },
    ]),
  }
}

describe('instance loader catalog', () => {
  it('does not offer Fabric or Quilt just because loader builds exist', async () => {
    const metadata = catalog()
    expect(await getInstanceLoaderVersions(metadata, '1.12.2', 'fabric')).toEqual([])
    expect(await getInstanceLoaderVersions(metadata, '1.12.2', 'quilt')).toEqual([])
    expect(await getInstanceLoaderVersions(metadata, '1.20.1', 'quilt')).toEqual(['0.29.2'])
  })
  it('respects per-build game constraints and removes duplicate metadata entries', async () => {
    const metadata = catalog()
    metadata.getQuiltVersions.mockResolvedValue({ gameVersions: ['1.20.1'], loaderVersions: [
      { version: '0.29.2', maven: '' },
      { version: '0.29.2', maven: '' },
      { version: '0.29.3', maven: '', gameVersion: '1.21' },
    ] } as Awaited<ReturnType<import('@xmcl/runtime-api').VersionMetadataService['getQuiltVersions']>>)
    expect(await getInstanceLoaderVersions(metadata, '1.20.1', 'quilt')).toEqual(['0.29.2'])
  })
  it('maps only matching OptiFine builds into the upstream runtime format', async () => {
    expect(await getInstanceLoaderVersions(catalog(), '1.20.1', 'optifine')).toEqual(['HD_U_I6'])
    expect(await getInstanceLoaderVersions(catalog(), '1.21', 'optifine')).toEqual([])
  })
  it('preserves metadata failures instead of offering guessed versions', async () => {
    const metadata = catalog()
    metadata.getQuiltVersions.mockRejectedValue(new Error('network unavailable'))
    await expect(getInstanceLoaderVersions(metadata, '1.20.1', 'quilt')).rejects.toThrow('network unavailable')
  })
})
