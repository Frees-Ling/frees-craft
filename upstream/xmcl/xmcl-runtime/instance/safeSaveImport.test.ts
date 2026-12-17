import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { ZipFile } from 'yazl'
import { writeZipFile } from '../util/zip'
import { importLocalWorld } from './safeSaveImport'
import { writeSaveExportArchive } from './safeSaveExport'

let root: string, instancePath: string, saves: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'frees-world-import-'))
  instancePath = join(root, 'instance')
  saves = join(instancePath, 'saves')
  await mkdir(saves, { recursive: true })
})
afterEach(async () => { await rm(root, { recursive: true, force: true }) })

function load(path: string) {
  return importLocalWorld({ path, instancePath }, join(root, 'shared'), {} as Parameters<typeof importLocalWorld>[2])
}

async function archive(files: string[]) {
  const path = join(root, 'World.zip')
  const zip = new ZipFile()
  for (const file of files) zip.addBuffer(Buffer.from(file), file)
  await writeZipFile(zip, path)
  return path
}

it('round-trips a dotted save name and numbers duplicates without mixing worlds', async () => {
  const dir = join(root, 'My.World')
  await mkdir(dir)
  await writeFile(join(dir, 'level.dat'), 'first')
  expect(await load(dir)).toBe(join(saves, 'My.World'))
  await writeFile(join(dir, 'level.dat'), 'second')
  const path = dir + '.zip'
  await writeSaveExportArchive(dir, path)
  const copy = await load(path)
  expect(copy).toBe(join(saves, 'My.World (1)'))
  expect(await readFile(join(copy, 'level.dat'), 'utf8')).toBe('second')
  expect(await readFile(join(saves, 'My.World', 'level.dat'), 'utf8')).toBe('first')
})

it('selects the exact world directory rather than siblings sharing a prefix', async () => {
  const world = await load(await archive(['Game/level.dat', 'Game/region/world.mca', 'Game-old/notes.txt']))
  expect((await readdir(world)).sort()).toEqual(['level.dat', 'region'])
  expect(await readFile(join(world, 'region', 'world.mca'), 'utf8')).toBe('Game/region/world.mca')
})

it('keeps nested dimensions even if their metadata appears before the world', async () => {
  const world = await load(await archive(['Game/DIM1/level.dat', 'Game/level.dat']))
  expect(await readFile(join(world, 'level.dat'), 'utf8')).toBe('Game/level.dat')
})

it('does not publish an ambiguous multi-world archive or leave staging files', async () => {
  await expect(load(await archive(['One/level.dat', 'Two/level.dat']))).rejects.toThrow('多个世界')
  expect(await readdir(saves)).toEqual([])
})

it('cleans up incomplete imports when the archive has no level metadata', async () => {
  await expect(load(await archive(['Game/notes.txt']))).rejects.toThrow('level.dat')
  expect(await readdir(saves)).toEqual([])
})
