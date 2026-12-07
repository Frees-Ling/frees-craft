import { describe, expect, it } from 'vitest'
import {
  checkPackUpdate,
  checkResourcePackCompatibility,
  compareVersions,
  detectShaderBackend,
  getEnabledPriority,
  getInstalledFileName,
  getPackFormat,
  getShaderCompatibility,
  movePackPriority,
  parseVersionRange,
  removePackFromOptions,
  replacePackInOptions,
  resourcePackId,
  setPackEnabled,
} from './resourcePackManagement'

const pack = (fileName: string, format?: number, versionId?: string) => ({
  path: `/instance/resourcepacks/${fileName}`,
  fileName,
  metadata: {
    resourcepack: format === undefined ? undefined : { pack_format: format },
    modrinth: versionId ? { projectId: 'project1234', versionId } : undefined,
  },
})

describe('resource pack options ordering', () => {
  it('maps file names to the options.txt pack id', () => {
    expect(resourcePackId('foo.zip')).toBe('file/foo.zip')
    expect(resourcePackId('foo')).toBe('file/foo.zip')
  })

  it('reverses the raw options array to get display priority', () => {
    expect(getEnabledPriority(['vanilla', 'file/a.zip', 'file/b.zip'])).toEqual([
      'file/b.zip',
      'file/a.zip',
      'vanilla',
    ])
  })

  it('enables a pack at the top of the priority list and disables it', () => {
    const raw = ['vanilla', 'file/a.zip']
    const enabled = setPackEnabled(raw, 'b.zip', true)
    expect(enabled).toEqual(['vanilla', 'file/a.zip', 'file/b.zip'])
    expect(getEnabledPriority(enabled)).toEqual(['file/b.zip', 'file/a.zip', 'vanilla'])
    const disabled = setPackEnabled(enabled, 'a.zip', false)
    expect(disabled).toEqual(['vanilla', 'file/b.zip'])
    // Enabling an already enabled pack moves it to the top instead of duplicating.
    expect(setPackEnabled(enabled, 'a.zip', true)).toEqual(['vanilla', 'file/b.zip', 'file/a.zip'])
  })

  it('moves a pack across known installed packs but keeps unknown entries in place', () => {
    const raw = ['vanilla', 'file/a.zip', 'file/b.zip', 'file/c.zip']
    const known = new Set(['file/a.zip', 'file/b.zip', 'file/c.zip'])
    // Display priority is c, b, a, vanilla.
    expect(getEnabledPriority(movePackPriority(raw, 'a.zip', -1, known))).toEqual([
      'file/c.zip',
      'file/a.zip',
      'file/b.zip',
      'vanilla',
    ])
    // Moving below the lowest known pack is a no-op.
    expect(movePackPriority(raw, 'a.zip', 1, known)).toEqual(raw)
  })

  it('removes and replaces pack ids without disturbing order', () => {
    expect(removePackFromOptions(['vanilla', 'file/a.zip', 'file/b.zip'], 'a.zip')).toEqual([
      'vanilla',
      'file/b.zip',
    ])
    expect(replacePackInOptions(['vanilla', 'file/a.zip'], 'a.zip', 'a-2.zip')).toEqual([
      'vanilla',
      'file/a-2.zip',
    ])
  })
})

describe('resource pack compatibility', () => {
  it('parses version ranges and compares versions', () => {
    expect(parseVersionRange('[1.20.0,1.20.1]')).toEqual({
      min: '1.20.0',
      max: '1.20.1',
      minInclusive: true,
      maxInclusive: true,
    })
    expect(parseVersionRange('[1.6, 1.9)')).toEqual({
      min: '1.6',
      max: '1.9',
      minInclusive: true,
      maxInclusive: false,
    })
    expect(parseVersionRange('[1.19.3]')).toEqual({
      min: '1.19.3',
      max: '1.19.3',
      minInclusive: true,
      maxInclusive: true,
    })
    expect(compareVersions('1.20.1', '1.20')).toBe(1)
    expect(compareVersions('1.20', '1.20.0')).toBe(0)
  })

  it('reports compatible, incompatible and unknown results without guessing', () => {
    expect(checkResourcePackCompatibility(pack('a.zip', 15), '1.20.1').status).toBe('compatible')
    const incompatible = checkResourcePackCompatibility(pack('a.zip', 15), '1.21')
    expect(incompatible.status).toBe('incompatible')
    expect(incompatible.message).toContain('仅适用于')
    expect(checkResourcePackCompatibility({ metadata: {} }, '1.20.1').status).toBe('unknown')
    expect(checkResourcePackCompatibility(pack('a.zip', 99), '1.20.1').status).toBe('unknown')
    expect(checkResourcePackCompatibility(pack('a.zip', 15), undefined).status).toBe('unknown')
    // Snapshot-style versions cannot be ordered reliably: never claim incompatible.
    expect(checkResourcePackCompatibility(pack('a.zip', 15), '23w45a').status).toBe('unknown')
  })

  it('reads pack_format and reports version updates only when newer', () => {
    expect(getPackFormat(pack('a.zip', 15))).toBe(15)
    expect(getPackFormat({ metadata: { resourcepack: { format: 8 } } })).toBe(8)
    expect(getPackFormat({ metadata: {} })).toBeUndefined()

    const versions = [
      { id: 'old', version_number: '1.0', version_type: 'release', date_published: '2024-01-01T00:00:00Z' },
      { id: 'new', version_number: '2.0', version_type: 'release', date_published: '2024-06-01T00:00:00Z' },
      { id: 'beta', version_number: '3.0', version_type: 'beta', date_published: '2024-09-01T00:00:00Z' },
    ]
    expect(checkPackUpdate('old', versions, true)).toMatchObject({ status: 'update', version: { id: 'new' } })
    expect(checkPackUpdate('new', versions, true)).toMatchObject({ status: 'current' })
    expect(checkPackUpdate('new', versions, false)).toMatchObject({ status: 'update', version: { id: 'beta' } })
    expect(checkPackUpdate(undefined, versions).status).toBe('not-found')
    expect(checkPackUpdate('missing', versions).status).toBe('not-found')
    expect(checkPackUpdate('beta', [{ ...versions[2] }], true).status).toBe('no-release')
  })
})

describe('shader backend detection', () => {
  it('detects OptiFine, Iris, Oculus and the no-backend case', () => {
    expect(detectShaderBackend({ optifine: 'HD_U_I6' }, []).backend).toBe('optifine')
    expect(detectShaderBackend({ fabricLoader: '0.15.0' }, [
      { enabled: true, metadata: { fabric: { id: 'iris' } } },
    ]).backend).toBe('iris')
    expect(detectShaderBackend({ neoForged: '20.4' }, [
      { enabled: true, metadata: { neoforge: { modid: 'oculus' } } },
    ]).backend).toBe('oculus')
    // Disabled shader mods do not count.
    expect(detectShaderBackend({ fabricLoader: '0.15.0' }, [
      { enabled: false, metadata: { fabric: { id: 'iris' } } },
    ]).backend).toBe('none')
  })

  it('never claims shader support when no backend exists', () => {
    const detection = getShaderCompatibility({ minecraft: '1.20.1', fabricLoader: '0.15.0' }, [])
    expect(detection.status).toBe('unknown')
    expect(detection.message).toContain('不会自动切换光影')
    expect(getShaderCompatibility({ optifine: 'HD_U_I6' }, []).status).toBe('compatible')
  })
})

describe('market install plan', () => {
  it('finds only the newly installed file of the requested version', () => {
    const files = [
      { projectId: 'a', versionId: 'old', filename: 'old.zip', reused: false },
      { projectId: 'a', versionId: 'new', filename: 'new.zip', reused: false },
      { projectId: 'b', versionId: 'dep', filename: 'dep.zip', reused: true },
    ]
    expect(getInstalledFileName(files, 'a', 'new')).toBe('new.zip')
    expect(getInstalledFileName(files, 'a', 'missing')).toBeUndefined()
  })
})
