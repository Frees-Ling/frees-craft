import { mkdtemp, mkdir, readFile, readdir, realpath, rm, symlink, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { safeSaveExportDestination, safeSaveExportSource, writeSaveExportArchive } from './safeSaveExport'
import { open, readAllEntries } from '@xmcl/unzip'

let root: string, instance: string
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'frees-world-export-')))
  instance = join(root, 'instance')
  await mkdir(join(instance, 'saves', 'World', 'region'), { recursive: true })
  await writeFile(join(instance, 'saves', 'World', 'level.dat'), 'world')
  await writeFile(join(instance, 'saves', 'World', 'region', 'r.0.0.mca'), 'region')
})
afterEach(async () => { await rm(root, { recursive: true, force: true }) })

describe('local save export boundary', () => {
  it('resolves the world below saves rather than the instance root', async () => {
    expect(await safeSaveExportSource(instance, 'World')).toBe(join(instance, 'saves', 'World'))
  })
  it('writes real ZIP entries at the world root and never replaces a raced destination', async () => {
    const source = await safeSaveExportSource(instance, 'World')
    const target = join(root, 'world.zip')
    await writeSaveExportArchive(source, target)
    const zip = await open(target)
    const entries = await readAllEntries(zip)
    expect(entries.map(entry => entry.fileName)).toContain('level.dat')
    expect(entries.map(entry => entry.fileName)).toContain('region/r.0.0.mca')
    const before = await readFile(target)
    await expect(writeSaveExportArchive(source, target)).rejects.toThrow()
    expect(await readFile(target)).toEqual(before)
    expect((await readdir(root)).filter(name => name.startsWith('.frees-world-export-'))).toEqual([])
  })
  it('rejects traversal, absolute paths and alternate stream names', async () => {
    for (const name of ['..', '.', '../World', 'saves/World', 'saves\\World', '/tmp', 'World:secret', 'World\0x']) {
      await expect(safeSaveExportSource(instance, name)).rejects.toThrow()
    }
  })
  it('rejects linked save roots, linked worlds and nested links', async () => {
    const outside = join(root, 'private')
    await mkdir(outside)
    await writeFile(join(outside, 'secret'), 'do not export')
    await symlink(outside, join(instance, 'saves', 'linked'))
    await expect(safeSaveExportSource(instance, 'linked')).rejects.toThrow()
    await symlink(join(outside, 'secret'), join(instance, 'saves', 'World', 'region', 'secret'))
    await expect(safeSaveExportSource(instance, 'World')).rejects.toThrow()
    await mkdir(join(root, 'other-instance'))
    await symlink(join(instance, 'saves'), join(root, 'other-instance', 'saves'))
    await expect(safeSaveExportSource(join(root, 'other-instance'), 'World')).rejects.toThrow()
  })
  it('rejects existing destinations and writing anywhere in managed game data', async () => {
    await writeFile(join(root, 'existing.zip'), 'keep')
    await expect(safeSaveExportDestination(instance, join(root, 'existing.zip'))).rejects.toThrow('already exists')
    await expect(safeSaveExportDestination(instance, join(instance, 'new.zip'))).rejects.toThrow('outside')
    await symlink(instance, join(root, 'linked-instance'))
    await expect(safeSaveExportDestination(instance, join(root, 'linked-instance', 'new.zip'))).rejects.toThrow('outside')
    expect(await safeSaveExportDestination(instance, join(root, 'new.zip'))).toBe(join(root, 'new.zip'))
  })
})
