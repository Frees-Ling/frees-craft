import { InstanceSchema } from '@xmcl/instance'
import { InstanceState } from '@xmcl/runtime-api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('~/app', () => ({ Inject: () => () => {}, LauncherAppKey: Symbol(), kGameDataPath: Symbol(), PathResolver: class {} }))
vi.mock('~/infra', () => ({ ImageStorage: class {}, Tasks: class {}, kTasks: Symbol() }))
const { InstanceService } = await import('./InstanceService')

describe('InstanceService edit naming', () => {
  const roots: string[] = []
  afterEach(async () => { await Promise.all(roots.splice(0).map(path => rm(path, { recursive: true, force: true }))) })
  async function fixture() {
    const root = await mkdtemp(join(tmpdir(), 'frees-instance-edit-'))
    roots.push(root)
    const state = new InstanceState()
    const original = join(root, 'instances', 'Frees1.20.1')
    const duplicate = join(root, 'instances', 'Frees1.20.11')
    state.instanceAdd({ ...InstanceSchema.parse({ name: 'Frees1.20.1' }), path: original })
    state.instanceAdd({ ...InstanceSchema.parse({ name: 'Frees1.20.1' }), path: duplicate })
    const app = { appDataPath: root, minecraftDataPath: root, getLogger: () => ({ log: vi.fn(), warn: vi.fn(), error: vi.fn() }), controller: { broadcast: vi.fn() } } as any
    const service = new InstanceService(app, { registerStatic: () => state } as any, {} as any, (...paths) => join(root, ...paths), {} as any, {} as any)
    vi.spyOn(service, 'initialize').mockResolvedValue(undefined)
    return { service, state, original, duplicate }
  }
  it('preserves the existing display name when a suffixed instance saves unrelated settings', async () => {
    const { service, state, duplicate } = await fixture()
    const edit = { instancePath: duplicate, name: 'Frees1.20.1', minMemory: 512, maxMemory: 1536 }
    await service.editInstance(edit)
    expect(state.all[duplicate]).toMatchObject({ name: 'Frees1.20.1', minMemory: 512, maxMemory: 1536 })
    expect(edit.name).toBe('Frees1.20.1')
  })
  it('rejects a genuine conflicting rename without clearing the name or applying other edits', async () => {
    const { service, state, original, duplicate } = await fixture()
    const before = { ...state.all[original] }
    const edit = { instancePath: original, name: 'Frees1.20.11', maxMemory: 9999 }
    await expect(service.editInstance(edit)).rejects.toMatchObject({ name: 'InstanceNameDuplicatedError' })
    expect(state.all[original]).toEqual(before)
    expect(state.all[duplicate].name).toBe('Frees1.20.1')
    expect(edit.name).toBe('Frees1.20.11')
  })
  it('accepts a genuine rename with no conflicting instance', async () => {
    const { service, state, duplicate } = await fixture()
    await service.editInstance({ instancePath: duplicate, name: 'UniqueGame' })
    expect(state.all[duplicate].name).toBe('UniqueGame')
  })
})
