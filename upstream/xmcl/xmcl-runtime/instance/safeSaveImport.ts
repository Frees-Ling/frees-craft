import type { ImportSaveOptions } from '@xmcl/runtime-api'
import { open, openEntryReadStream } from '@xmcl/unzip'
import filenamify from 'filenamify'
import { createWriteStream } from 'fs'
import { cp, lstat, mkdir, mkdtemp, realpath, rename, rm, writeFile } from 'fs/promises'
import { basename, dirname, join, resolve } from 'path'
import { pipeline } from 'stream/promises'
import { backupByteLimiter, readBoundedBackupEntries, validateBackupEntries } from '../backup/archiveValidation'
import { linkDirectory } from '../util/fs'

async function unpackWorld(path: string, stage: string) {
  const zip = await open(path)
  try {
    const entries = await readBoundedBackupEntries(zip)
    validateBackupEntries(entries)
    const worlds = entries.filter(e => e.fileName === 'level.dat' || e.fileName.endsWith('/level.dat'))
    if (worlds.length === 0) throw new Error('压缩包中没有找到世界文件 level.dat。')
    const main = worlds.reduce((a, b) => a.fileName.length < b.fileName.length ? a : b)
    const prefix = main.fileName.slice(0, -'level.dat'.length)
    if (worlds.some(e => !e.fileName.startsWith(prefix))) throw new Error('压缩包中有多个世界，请分别导入。')
    const budget = { bytes: 0 }
    for (const entry of entries) {
      if (!entry.fileName.startsWith(prefix) || entry.fileName.endsWith('/')) continue
      const target = join(stage, entry.fileName.slice(prefix.length))
      await mkdir(dirname(target), { recursive: true })
      await pipeline(await openEntryReadStream(zip, entry), backupByteLimiter(entry, budget), createWriteStream(target, { flags: 'wx' }))
    }
  } finally {
    zip.close()
  }
}

async function present(path: string) {
  return lstat(path).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return false
    throw error
  })
}

/** Publish only complete worlds; never mix a failed import with an existing save. */
export async function importLocalWorld(options: ImportSaveOptions, shared: string, logger: Parameters<typeof linkDirectory>[2]) {
  const { path, instancePath, curseforge } = options
  const source = await lstat(path)
  const directory = source.isDirectory()
  if (!directory && !source.isFile()) throw new Error('请选择普通世界目录或 ZIP 文件。')
  const requested = options.saveName ?? basename(path)
  const name = filenamify(directory ? requested : requested.replace(/\.zip$/i, ''))
  if (!name || name === '.' || name === '..') throw new Error('请使用有效的世界名称。')
  const saves = join(instancePath, 'saves')
  await mkdir(saves, { recursive: true })
  const staging = await mkdtemp(join(saves, '.frees-world-import-'))
  const stage = join(staging, 'world')
  try {
    if (directory) {
      if (!(await lstat(join(path, 'level.dat'))).isFile()) throw new Error('世界目录缺少 level.dat。')
      if (!curseforge && dirname(resolve(path)) === resolve(shared) && await realpath(saves) !== await realpath(shared)) {
        await linkDirectory(resolve(path), stage, logger)
      } else {
        await cp(path, stage, {
          recursive: true,
          force: false,
          errorOnExist: true,
          filter: async (src) => {
            const entry = await lstat(src)
            if (!entry.isDirectory() && !entry.isFile()) throw new Error('世界中含有链接或特殊文件，未导入。')
            return true
          },
        })
      }
    } else {
      await unpackWorld(path, stage)
    }
    if (curseforge) await writeFile(join(stage, '.curseforge'), JSON.stringify({ projectId: curseforge.projectId, fileId: curseforge.fileId }))
    let dest = join(saves, name)
    let suffix = 1
    while (await present(dest)) dest = join(saves, `${name} (${suffix++})`)
    await rename(stage, dest)
    return dest
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}
