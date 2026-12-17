import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import MutexManager from '~/app/MutexManager'

vi.mock('~/app', () => ({ Inject: () => () => {}, LauncherAppKey: Symbol('app') }))
vi.mock('~/resource', () => ({ kResourceManager: Symbol('resource') }))
vi.mock('./AbstractInstanceDomainService', () => ({
  AbstractInstanceDomainService: class {
    mutex = new MutexManager({} as any)
  },
}))
vi.mock('fs-extra', async (importOriginal) => {
  const { default: actual } = await importOriginal<{ default: typeof import('fs-extra') }>()
  return { ...actual, default: actual, move: vi.fn(actual.move) }
})
const { move } = await import('fs-extra')
const { InstanceModsService } = await import('./InstanceModsService')
let path: string, mods: string, service: InstanceType<typeof InstanceModsService>
beforeEach(async () => {
  path = await mkdtemp(join(tmpdir(), 'frees-mod-toggle-'))
  mods = join(path, 'mods')
  await mkdir(mods)
  service = new InstanceModsService({} as any, {} as any)
})
afterEach(async () => { await rm(path, { recursive: true, force: true }) })

it('toggles selected mods and dependencies exactly once', async () => {
  const a = join(mods, 'one.jar'), b = join(mods, 'two.jar')
  await writeFile(a, 'one')
  await writeFile(b, 'two')
  await service.disable({ path, files: [a, b, a] })
  expect((await readdir(mods)).sort()).toEqual(['one.jar.disabled', 'two.jar.disabled'])
  await service.enable({ path, files: [a + '.disabled', b + '.disabled'] })
  expect(await readFile(a, 'utf8')).toBe('one')
  expect(await readFile(b, 'utf8')).toBe('two')
})

it('reports a conflict without replacing the existing file or changing earlier mods', async () => {
  const a = join(mods, 'one.jar'), b = join(mods, 'two.jar')
  await writeFile(a, 'one')
  await writeFile(b, 'two')
  await writeFile(b + '.disabled', 'old')
  await expect(service.disable({ path, files: [a, b] })).rejects.toThrow('同名模组')
  expect(await readFile(b + '.disabled', 'utf8')).toBe('old')
  expect(await readFile(a, 'utf8')).toBe('one')
  expect(await readFile(b, 'utf8')).toBe('two')
})

it('restores earlier mods if a later file becomes busy', async () => {
  const a = join(mods, 'one.jar'), b = join(mods, 'two.jar')
  await writeFile(a, 'one')
  await writeFile(b, 'two')
  vi.mocked(move).mockImplementationOnce(vi.mocked(move).getMockImplementation()!).mockRejectedValueOnce(new Error('busy'))
  await expect(service.disable({ path, files: [a, b] })).rejects.toThrow('busy')
  expect((await readdir(mods)).sort()).toEqual(['one.jar', 'two.jar'])
})
