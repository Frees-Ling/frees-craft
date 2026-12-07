import { describe, expect, it, vi } from 'vitest'
import type { ProjectVersion } from '@xmcl/modrinth'
import { resolveMarketPlan } from './marketPlan'
const version = (id: string, project: string, dependencies: ProjectVersion['dependencies'] = []): ProjectVersion => ({ id, project_id: project, name: id, game_versions: ['1.20.1'], loaders: ['fabric'], version_type: 'release', dependencies, files: [{ filename: 'secondary.jar', primary: false, size: 1, hashes: {}, url: '' }, { filename: `${id}.jar`, primary: true, size: 1, hashes: {}, url: '' }] } as ProjectVersion)
const dep = (project_id: string, version_id: string | null = null, dependency_type: 'required' | 'optional' | 'incompatible' = 'required') => ({ project_id, version_id, dependency_type })
describe('market install plan', () => {
  it('recurses required dependencies, handles cycles and reuses exact installed versions', async () => {
    const a = version('a', 'A', [dep('B')]), b = version('b', 'B', [dep('A', 'a')])
    const client = { getProjectVersion: vi.fn(async (id: string) => id === 'a' ? a : b), getProjectVersions: vi.fn(async () => [b]) }
    const plan = await resolveMarketPlan(client, a, '1.20.1', ['fabric'], [{ projectId: 'B', versionId: 'b' }])
    expect(plan.files.map(file => [file.filename, file.reused])).toEqual([['a.jar', false], ['b.jar', true]])
  })
  it('does not silently skip unavailable required dependencies', async () => {
    const client = { getProjectVersion: vi.fn(), getProjectVersions: vi.fn(async () => []) }
    await expect(resolveMarketPlan(client, version('a', 'A', [dep('missing')]), '1.20.1', ['fabric'], [])).rejects.toThrow('market_dependency_unavailable')
  })
  it('allows an explicit file and optional dependency only when selected', async () => {
    const client = { getProjectVersion: vi.fn(), getProjectVersions: vi.fn(async () => [version('b', 'B')]) }
    const root = version('a', 'A', [dep('B', null, 'optional')])
    expect((await resolveMarketPlan(client, root, '1.20.1', ['fabric'], [], 'secondary.jar')).files).toHaveLength(1)
    expect((await resolveMarketPlan(client, root, '1.20.1', ['fabric'], [], 'secondary.jar', ['B'])).files).toHaveLength(2)
  })
  it('rejects conflicting dependency pins, incompatible installed projects and invalid explicit files', async () => {
    const client = { getProjectVersion: vi.fn(async (id: string) => version(id, 'B')), getProjectVersions: vi.fn() }
    await expect(resolveMarketPlan(client, version('a', 'A', [dep('B', 'b1'), dep('B', 'b2')]), '1.20.1', ['fabric'], [])).rejects.toThrow('market_dependency_conflict')
    await expect(resolveMarketPlan(client, version('a', 'A', [dep('B', null, 'incompatible')]), '1.20.1', ['fabric'], [{ projectId: 'B', versionId: 'b' }])).rejects.toThrow('market_incompatible_dependency')
    await expect(resolveMarketPlan(client, version('a', 'A'), '1.20.1', ['forge'], [])).rejects.toThrow('market_loader_incompatible')
    await expect(resolveMarketPlan(client, version('a', 'A'), '1.20.1', ['fabric'], [], 'missing.jar')).rejects.toThrow('market_file_unavailable')
  })
})
