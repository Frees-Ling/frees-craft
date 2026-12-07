import { createHash, randomUUID } from 'crypto'
import { createReadStream } from 'fs'
import { cp, lstat, mkdir, open, readdir, readFile, realpath, rename, rm } from 'fs/promises'
import { join, resolve } from 'path'
import { RestoreTransaction, syncRestoreDirectory, type RestoreFault } from '../backup/restoreTransaction'

const controls = ['.install', '.install-manifest', '.install-profile', 'unresolved-files.json', 'instance-lock.json', 'mod-groups.json'] as const
export interface ModUpdateSnapshot { id: string; createdAt: number; files: number }
interface SnapshotManifest extends ModUpdateSnapshot { version: 1; instance: string; dev: number; ino: number; tree: Tree }
type Tree = Array<{ path: string; hash?: string; size?: number }>
async function exists(path: string) {
  return lstat(path).then(() => true, (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return false; throw error })
}
async function hash(path: string) {
  const digest = createHash('sha256')
  for await (const chunk of createReadStream(path)) digest.update(chunk)
  return digest.digest('hex')
}
/** Snapshot trees contain only regular files and directories; never follow user links. */
async function tree(root: string, prefix = ''): Promise<Tree> {
  const path = prefix ? join(root, prefix) : root
  const info = await lstat(path)
  if (info.isSymbolicLink()) throw new Error('Linked files cannot be included in a mod update snapshot')
  if (info.isFile()) return [{ path: prefix, size: info.size, hash: await hash(path) }]
  if (!info.isDirectory()) throw new Error('Non-regular file in mod update snapshot')
  const result: Tree = [{ path: prefix }]
  for (const name of (await readdir(path)).sort()) result.push(...await tree(root, prefix ? `${prefix}/${name}` : name))
  return result
}
function validateId(id: string) { if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid mod update snapshot ID') }
async function canonicalInstance(path: string) {
  if ((await lstat(path)).isSymbolicLink()) throw new Error('Linked instances cannot use mod update recovery')
  const instance = await realpath(path), info = await lstat(instance)
  if (!info.isDirectory()) throw new Error('Invalid instance directory')
  return { instance, dev: info.dev, ino: info.ino }
}
async function safeRoot(path: string) {
  await mkdir(path, { recursive: true })
  if ((await lstat(path)).isSymbolicLink()) throw new Error('Linked snapshot storage is not allowed')
  return realpath(path)
}
function same(a: Tree, b: Tree) { return JSON.stringify(a) === JSON.stringify(b) }

/** Own, path-bound recovery copy. Does not depend on display names or mutable ZIP metadata. */
export async function createModUpdateSnapshot(root: string, instancePath: string): Promise<ModUpdateSnapshot> {
  root = await safeRoot(root)
  const owner = await canonicalInstance(instancePath)
  const id = randomUUID(), createdAt = Date.now(), pending = join(root, `.pending-${id}`)
  await mkdir(pending)
  try {
    const content = join(pending, 'content'); await mkdir(content)
    const before: Tree = []
    for (const name of ['mods', ...controls]) {
      const source = join(owner.instance, name)
      if (await exists(source)) {
        const items = (await tree(source)).map(item => ({ ...item, path: item.path ? `${name}/${item.path}` : name }))
        before.push(...items)
        await cp(source, join(content, name), { recursive: true, force: false, errorOnExist: true, verbatimSymlinks: true })
      }
    }
    if (!await exists(join(content, 'mods'))) await mkdir(join(content, 'mods'))
    // A missing mods directory is semantically an empty mod set.
    if (!before.some(item => item.path === 'mods')) before.unshift({ path: 'mods' })
    const copied = (await tree(content)).filter(item => item.path).sort((a, b) => a.path.localeCompare(b.path))
    before.sort((a, b) => a.path.localeCompare(b.path))
    if (!same(before, copied)) throw new Error('Mod files changed while creating the recovery snapshot')
    for (const name of ['mods', ...controls]) {
      const source = join(owner.instance, name)
      const current = await exists(source) ? (await tree(source)).map(item => ({ ...item, path: item.path ? `${name}/${item.path}` : name })) : name === 'mods' ? [{ path: 'mods' }] : []
      if (!same(current, before.filter(item => item.path === name || item.path.startsWith(`${name}/`)))) throw new Error('Instance files changed during recovery snapshot')
    }
    const files = before.filter(item => item.path.startsWith('mods/') && item.hash).length
    const manifest: SnapshotManifest = { version: 1, ...owner, id, createdAt, files, tree: before }
    const file = await open(join(pending, 'snapshot.json'), 'wx', 0o600)
    try { await file.writeFile(JSON.stringify(manifest)); await file.sync() } finally { await file.close() }
    await syncRestoreDirectory(pending)
    await rename(pending, join(root, id)); await syncRestoreDirectory(root)
    return { id, createdAt, files }
  } catch (error) { await rm(pending, { recursive: true, force: true }); throw error }
}
async function readSnapshot(root: string, instancePath: string, id: string) {
  validateId(id)
  root = await safeRoot(root)
  const owner = await canonicalInstance(instancePath), directory = join(root, id)
  if ((await lstat(directory)).isSymbolicLink()) throw new Error('Linked snapshot is not allowed')
  const file = join(directory, 'snapshot.json'), info = await lstat(file)
  if (!info.isFile() || info.isSymbolicLink() || info.size > 16 * 1024 * 1024) throw new Error('Invalid mod update snapshot')
  const manifest = JSON.parse(await readFile(file, 'utf8')) as SnapshotManifest
  if (manifest.version !== 1 || manifest.id !== id || manifest.instance !== owner.instance || manifest.dev !== owner.dev || manifest.ino !== owner.ino || !Array.isArray(manifest.tree)) throw new Error('Recovery snapshot belongs to a different instance')
  const content = join(directory, 'content')
  const actual = (await tree(content)).filter(item => item.path).sort((a, b) => a.path.localeCompare(b.path))
  if (!same(manifest.tree, actual)) throw new Error('Recovery snapshot checksum mismatch')
  // Control records are never trusted as arbitrary transaction target names.
  if (actual.some(item => !['mods', ...controls].some(name => item.path === name || item.path.startsWith(`${name}/`)))) throw new Error('Unexpected recovery snapshot content')
  return { manifest, content, owner }
}
export async function listModUpdateSnapshots(root: string, instancePath: string): Promise<ModUpdateSnapshot[]> {
  root = await safeRoot(root)
  const owner = await canonicalInstance(instancePath), result: ModUpdateSnapshot[] = []
  for (const id of await readdir(root)) {
    if (!/^[a-f0-9-]{36}$/.test(id)) continue
    const directory = join(root, id), file = join(directory, 'snapshot.json')
    if ((await lstat(directory)).isSymbolicLink()) continue
    const info = await lstat(file).catch(() => undefined)
    if (!info?.isFile() || info.isSymbolicLink() || info.size > 16 * 1024 * 1024) continue
    const m = JSON.parse(await readFile(file, 'utf8')) as SnapshotManifest
    if (m.version === 1 && m.id === id && m.instance === owner.instance && m.dev === owner.dev && m.ino === owner.ino) result.push({ id, createdAt: m.createdAt, files: m.files })
  }
  return result.sort((a, b) => b.createdAt - a.createdAt)
}
/** Caller holds the existing app-wide launch/install/restore maintenance lease. */
export async function restoreModUpdateSnapshot(root: string, journalRoot: string, instancePath: string, id: string, fault?: RestoreFault) {
  const { content, owner } = await readSnapshot(root, instancePath, id)
  const inputs = []
  for (const name of ['mods', ...controls]) {
    const source = join(content, name), live = join(owner.instance, name)
    inputs.push(await exists(source)
      ? { live, stage: async (candidate: string) => {
          await cp(source, candidate, { recursive: true, force: false, errorOnExist: true, verbatimSymlinks: true })
          if (!same(await tree(source), await tree(candidate))) throw new Error('Recovery copy checksum mismatch')
        } }
      : { live, remove: true })
  }
  const tx = await RestoreTransaction.prepare(resolve(journalRoot), inputs, fault)
  return tx.commit(async () => {}, async () => {})
}
