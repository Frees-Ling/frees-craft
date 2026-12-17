import { InstanceSchema } from '@xmcl/instance'
import { InstanceState } from '@xmcl/runtime-api'
import { ensureDir, mkdtemp, pathExists, readFile, rename, rm, writeFile } from 'fs-extra'
import { rm as cleanup } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import MutexManager from '~/app/MutexManager'

vi.mock('~/app', () => ({
  Inject: () => () => {},
  LauncherAppKey: Symbol('LauncherAppKey'),
  kGameDataPath: Symbol('kGameDataPath'),
  PathResolver: class {},
}))
vi.mock('~/infra', () => ({
  ImageStorage: class {},
  Tasks: class {},
  kTasks: Symbol('kTasks'),
}))
vi.mock('fs-extra', async (importOriginal) => {
  const { default: actual } = await importOriginal<{ default: typeof import('fs-extra') }>()
  return { ...actual, default: actual, rm: vi.fn(actual.rm), rename: vi.fn(actual.rename) }
})

const { InstanceService } = await import('./InstanceService')

describe('InstanceService deletion', () => {
  const roots: string[] = []
  afterEach(async () => {
    vi.restoreAllMocks()
    await Promise.all(roots.splice(0).map(path => cleanup(path, { recursive: true, force: true })))
  })

  async function fixture() {
    const root = await mkdtemp(join(tmpdir(), 'xmcl-delete-instance-'))
    roots.push(root)
    const path = join(root, 'instances', 'test')
    await ensureDir(path)
    await writeFile(join(path, 'instance.json'), '{}')
    const state = new InstanceState()
    state.instanceAdd({ ...InstanceSchema.parse({ name: 'Test' }), path })
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }
    const app = {
      appDataPath: root,
      minecraftDataPath: root,
      getLogger: () => logger,
      controller: { broadcast: vi.fn() },
    } as any
    app.mutex = new MutexManager(app)
    const service = new InstanceService(
      app, { registerStatic: () => state } as any, {} as any,
      (...paths) => join(root, ...paths), {} as any, {} as any,
    )
    vi.spyOn(service, 'initialize').mockResolvedValue(undefined)
    return { root, path, state, service, logger }
  }

  it.each(['EBUSY', 'EACCES', 'EIO', 'EPERM'])('propagates %s and preserves the instance for retry', async (code) => {
    const f = await fixture()
    const error = Object.assign(new Error('cannot remove files'), { code, errno: -1 })
    vi.mocked(rm).mockRejectedValueOnce(error)
    await expect(f.service.deleteInstance(f.path)).rejects.toBe(error)
    expect(error.name).toBe('InstanceDeleteError')
    expect(f.state.all[f.path]).toBeDefined()
    expect(await pathExists(f.path)).toBe(true)

    await f.service.deleteInstance(f.path)
    expect(f.state.all[f.path]).toBeUndefined()
    expect(await pathExists(f.path)).toBe(false)
  })

  it.each(['ENOENT'])('preserves the existing tolerated %s behavior with a warning', async (code) => {
    const f = await fixture()
    vi.mocked(rm).mockRejectedValueOnce(Object.assign(new Error('remove failed'), { code, errno: -1 }))
    await f.service.deleteInstance(f.path)
    expect(f.state.all[f.path]).toBeUndefined()
    expect(f.logger.warn).toHaveBeenCalledWith(expect.stringContaining('Fail to remove instance'))
  })

  it('keeps both copies of identically named shared and local worlds including hidden saves', async () => {
    const f = await fixture()
    for (const [base, name, data] of [[f.root, 'World', 'old'], [f.path, 'World', 'new'], [f.path, '.hidden', 'hidden']]) {
      await ensureDir(join(base, 'saves', name))
      await writeFile(join(base, 'saves', name, 'level.dat'), data)
    }
    await f.service.deleteInstance(f.path)
    for (const [name, data] of [['World', 'old'], ['World (1)', 'new'], ['.hidden', 'hidden']]) {
      expect(await readFile(join(f.root, 'saves', name, 'level.dat'), 'utf8')).toBe(data)
    }
  })

  it('rolls back a partial save relocation before retrying deletion', async () => {
    const f = await fixture()
    for (const name of ['First', 'Second']) {
      await ensureDir(join(f.path, 'saves', name))
      await writeFile(join(f.path, 'saves', name, 'level.dat'), name)
    }
    const failure = Object.assign(new Error('disk busy'), { code: 'EBUSY' })
    vi.mocked(rename).mockImplementationOnce(vi.mocked(rename).getMockImplementation()!).mockRejectedValueOnce(failure)
    await expect(f.service.deleteInstance(f.path)).rejects.toBe(failure)
    expect(f.state.all[f.path]).toBeDefined()
    for (const name of ['First', 'Second']) {
      expect(await readFile(join(f.path, 'saves', name, 'level.dat'), 'utf8')).toBe(name)
    }
    await f.service.deleteInstance(f.path)
    expect(await pathExists(f.path)).toBe(false)
  })

  it('recognises only immediate children of the managed instance directory', async () => {
    const f = await fixture()
    expect(f.service.isUnderManaged(f.path)).toBe(true)
    expect(f.service.isUnderManaged(join(f.root, 'instances'))).toBe(false)
    expect(f.service.isUnderManaged(join(f.root, 'instances-old', 'test'))).toBe(false)
    expect(f.service.isUnderManaged(join(f.path, 'saves'))).toBe(false)
  })

  it('preserves registration when a hidden instance already exists', async () => {
    const f = await fixture()
    await ensureDir(join(f.root, 'instances', '.test'))
    await expect(f.service.deleteInstance(f.path, false)).rejects.toThrow('同名隐藏实例')
    expect(f.state.all[f.path]).toBeDefined()
    expect(await pathExists(f.path)).toBe(true)
  })

  it('waits for removal handlers before deleting files and state', async () => {
    const f = await fixture()
    const writer = Promise.withResolvers<void>()
    const entered = Promise.withResolvers<void>()
    f.service.registerRemoveHandler(f.path, () => {
      entered.resolve()
      return writer.promise
    })
    const deleting = f.service.deleteInstance(f.path)
    try {
      await entered.promise
      expect(await pathExists(f.path)).toBe(true)
      expect(f.state.all[f.path]).toBeDefined()
    } finally {
      writer.resolve()
      await deleting
    }
    expect(await pathExists(f.path)).toBe(false)
    expect(f.state.all[f.path]).toBeUndefined()
  })
})
