import { describe, expect, it } from 'vitest'
import { buildLocalModUpdateManifest } from './localModUpdates'
const version = (id: string, project = 'root') => ({ id, project_id: project, files: [{ filename: `${id}.jar`, primary: true, size: 100, hashes: { sha1: `${id}-hash` }, url: `https://cdn.modrinth.com/${id}` }] }) as any
const mod = { fileName: 'old.jar.disabled', hash: 'old-hash', size: 100, enabled: false, modrinth: { projectId: 'root', versionId: 'old' } } as any
describe('local mod update manifest', () => {
  it('preserves disabled state and deduplicates required dependencies', () => {
    const result = buildLocalModUpdateManifest([{ mod, version: version('new') }], [version('dep', 'dependency'), version('dep', 'dependency')])
    expect(result.oldFiles[0].path).toBe('mods/old.jar.disabled')
    expect(result.files.map(file => file.path)).toEqual(['mods/new.jar.disabled', 'mods/dep.jar'])
  })
  it('rejects conflicting versions instead of partially updating', () => {
    expect(() => buildLocalModUpdateManifest([{ mod, version: version('new') }], [version('other')])).toThrow('依赖版本冲突')
  })
  it('refuses files without a verifier', () => {
    const bad = version('bad'); bad.files[0].hashes = {}
    expect(() => buildLocalModUpdateManifest([{ mod, version: bad }], [])).toThrow('校验')
  })
})
