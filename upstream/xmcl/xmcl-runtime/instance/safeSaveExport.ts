import { constants } from 'fs'
import { copyFile, lstat, mkdtemp, readdir, realpath, rm } from 'fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'path'
import { ZipFile } from 'yazl'
import { includeAs, writeZipFile } from '../util/zip'

/** Exports are deliberately restricted to ordinary, local single-player saves. */
export async function safeSaveExportSource(instancePath: string, saveName: string): Promise<string> {
  if (!saveName || saveName === '.' || saveName === '..' || /[/\\:\0]/.test(saveName) || isAbsolute(saveName)) {
    throw new Error('Invalid save folder name')
  }
  const instance = await realpath(instancePath)
  const saves = join(instance, 'saves')
  if ((await lstat(saves)).isSymbolicLink()) throw new Error('Linked saves cannot be exported as local worlds')
  const source = join(saves, saveName)
  const info = await lstat(source)
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Save is not an ordinary local world directory')
  if (!(await lstat(join(source, 'level.dat'))).isFile()) throw new Error('Save has no level.dat file')
  // includeAs follows symlinks: reject them throughout the tree before using it.
  const pending = [source]
  while (pending.length) {
    const current = pending.pop()!
    const currentInfo = await lstat(current)
    if (currentInfo.isSymbolicLink()) throw new Error('Save contains a symbolic link')
    if (currentInfo.isDirectory()) {
      for (const name of await readdir(current)) pending.push(join(current, name))
    } else if (!currentInfo.isFile()) throw new Error('Save contains a non-regular file')
  }
  return source
}

/** Never export into managed game data or replace an existing destination. */
export async function safeSaveExportDestination(instancePath: string, destination: string): Promise<string> {
  const requested = resolve(destination)
  const parent = await realpath(resolve(requested, '..'))
  const target = join(parent, relative(resolve(requested, '..'), requested))
  const instance = await realpath(instancePath)
  const within = relative(instance, target)
  if (!within || (!within.startsWith(`..${sep}`) && within !== '..' && !isAbsolute(within))) {
    throw new Error('Export destination must be outside the instance')
  }
  const exists = await lstat(target).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return false
    throw error
  })
  if (exists) throw new Error('Export destination already exists; choose a new file or directory')
  return target
}

/** Write with existing ZIP machinery, then publish exclusively without truncating user files. */
export async function writeSaveExportArchive(source: string, destination: string): Promise<void> {
  const staging = await mkdtemp(join(dirname(destination), '.frees-world-export-'))
  try {
    const archive = join(staging, 'world.zip')
    const zipFile = new ZipFile()
    await Promise.all((await readdir(source)).map(name => includeAs(zipFile, join(source, name), name)))
    await writeZipFile(zipFile, archive)
    await copyFile(archive, destination, constants.COPYFILE_EXCL)
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}
