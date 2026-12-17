import { diffPack, hashFile, packDigest, scanPackDirectory, verifyPack, type SignedPackManifest } from '@xmcl/frees-craft'
import { randomUUID } from 'node:crypto'
import { closeSync, copyFileSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'

const active = new Set<string>()
const privatePaths = new Set(['instance.json', '.frees-craft', 'saves', 'logs', 'crash-reports', 'screenshots', 'backups', 'shaderpacks', 'options.txt', 'optionsof.txt', 'servers.dat', 'servers.dat_old', 'usercache.json', 'usernamecache.json', 'launcher_profiles.json', 'launcher_accounts.json', 'launcher_profiles_microsoft_store.json', 'realms_persistence.json', '.mixin.out', 'downloads', '.cache', 'temp', 'libraries', 'versions', 'assets', 'jre', 'runtime', 'natives'])

interface Operation { path: string; original: boolean; started: boolean }
interface Journal {
  schema: 1
  id: string
  digest: string
  phase: 'staging' | 'committing' | 'rollback' | 'committed'
  operations: Operation[]
}

/** Local transaction journal lives in the scanner's existing excluded private directory. */
function paths(root: string) {
  const base = safePath(root, '.frees-craft/pack-transactions')
  return { base, journal: safePath(root, '.frees-craft/pack-transactions/current.json') }
}
function safePath(root: string, relative: string): string {
  if (!relative || relative.includes('\\') || relative.includes('\0') || relative.includes(':') || relative.startsWith('/') || relative.split('/').some(p => !p || p === '.' || p === '..' || p !== p.trim() || p.endsWith('.'))) throw new Error('pack_path_invalid')
  const result = resolve(root, relative)
  if (!result.startsWith(root + sep)) throw new Error('pack_path_escape')
  let cursor = root
  for (const part of relative.split('/')) {
    cursor = join(cursor, part)
    if (lstatSync(cursor, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('pack_path_escape')
  }
  return result
}
function persist(file: string, value: Journal) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const temporary = `${file}.${randomUUID()}.tmp`
  const fd = openSync(temporary, 'wx', 0o600)
  try {
    try { writeFileSync(fd, JSON.stringify(value)); fsyncSync(fd) } finally { closeSync(fd) }
    renameSync(temporary, file)
  } finally { rmSync(temporary, { force: true }) }
}
function load(root: string): Journal | undefined {
  const { journal } = paths(root)
  if (!existsSync(journal)) return
  const value = JSON.parse(readFileSync(journal, 'utf8')) as Journal
  if (value.schema !== 1 || !/^[a-f0-9-]{36}$/.test(value.id) || !/^[a-f0-9]{64}$/.test(value.digest) || !['staging', 'committing', 'rollback', 'committed'].includes(value.phase) || !Array.isArray(value.operations)) throw new Error('pack_transaction_journal_invalid')
  for (const op of value.operations) {
    safePath(root, op.path)
    if (privatePaths.has(op.path.split('/')[0].toLowerCase())) throw new Error('pack_transaction_journal_invalid')
    if (typeof op.original !== 'boolean' || typeof op.started !== 'boolean') throw new Error('pack_transaction_journal_invalid')
  }
  return value
}
function rollback(root: string, journal: Journal) {
  const paths_ = paths(root)
  journal.phase = 'rollback'
  persist(paths_.journal, journal)
  for (const op of [...journal.operations].reverse()) {
    if (!op.started) continue
    const target = safePath(root, op.path)
    const backup = safePath(root, `.frees-craft/pack-transactions/${journal.id}/previous/${op.path}`)
    if (existsSync(backup)) {
      rmSync(target, { force: true })
      mkdirSync(dirname(target), { recursive: true })
      renameSync(backup, target)
    } else if (!op.original) {
      rmSync(target, { force: true })
    }
    op.started = false
    persist(paths_.journal, journal)
  }
  journal.phase = 'staging'
  journal.operations = []
  persist(paths_.journal, journal)
}

/** Recover an interrupted commit before any game launch; corrupt/failed recovery fails closed. */
export function recoverPackTransaction(instancePath: string): void {
  const root = realpathSync(resolve(instancePath))
  const journal = load(root)
  if (journal?.phase === 'committing' || journal?.phase === 'rollback') rollback(root, journal)
}
export function assertNoPendingPackTransaction(instancePath: string): void {
  const root = realpathSync(resolve(instancePath))
  if (active.has(root)) throw new Error('pack_transaction_busy')
  const journal = load(root)
  if (journal && journal.phase !== 'committed') throw new Error('pack_transaction_pending')
}

/** Download uses the existing peer transfer and writes only the supplied staging file. */
interface InstallPackOptions {
  instancePath: string
  manifest: SignedPackManifest
  assertIdle: () => void | Promise<void>
  download: (path: string, stagingFile: string, bytes: number, sha256: string) => Promise<void>
  onProgress?: (bytes: number, files: number, totalBytes: number, totalFiles: number) => void
}
const preparingLaunch = new Set<string>()
/** Hold from preparation until spawn is registered, so a transaction cannot race a pending launch. */
export async function withPackLaunchGuard<T>(instancePath: string, launch: () => Promise<T>): Promise<T> {
  const root = realpathSync(resolve(instancePath))
  assertNoPendingPackTransaction(root)
  if (preparingLaunch.has(root)) throw new Error('instance_launch_preparing')
  preparingLaunch.add(root)
  try { return await launch() } finally { preparingLaunch.delete(root) }
}

export async function installPackTransaction(options: InstallPackOptions) {
  const root = realpathSync(resolve(options.instancePath))
  if (active.has(root)) throw new Error('pack_transaction_busy')
  if (preparingLaunch.has(root)) throw new Error('instance_launch_preparing')
  active.add(root)
  try { return await install(options) } finally { active.delete(root) }
}
async function install(options: InstallPackOptions) {
  verifyPack(options.manifest)
  const names = new Set(options.manifest.files.map(file => file.path.toLowerCase()))
  if (names.size !== options.manifest.files.length) throw new Error('pack_path_conflict')
  for (const name of names) {
    for (let slash = name.indexOf('/'); slash !== -1; slash = name.indexOf('/', slash + 1)) {
      if (names.has(name.slice(0, slash))) throw new Error('pack_path_conflict')
    }
  }
  for (const file of options.manifest.files) {
    if (file.path.toLowerCase() === 'instance.json') continue // Legacy signed metadata is ignored by diffPack.
    if (privatePaths.has(file.path.split('/')[0].toLowerCase())) throw new Error('pack_private_path_forbidden')
  }
  await options.assertIdle()
  const root = realpathSync(resolve(options.instancePath))
  recoverPackTransaction(root)
  const locations = paths(root)
  const digest = packDigest(options.manifest)
  let journal = load(root)
  if (journal && journal.phase !== 'committed' && journal.digest !== digest) throw new Error('pack_transaction_other_revision_pending')
  if (!journal || journal.phase === 'committed') {
    journal = { schema: 1, id: randomUUID(), digest, phase: 'staging', operations: [] }
    persist(locations.journal, journal)
  }
  const diff = diffPack(options.manifest, scanPackDirectory(root))
  const pending = diff.entries.filter(e => e.action !== 'ok')
  const totalBytes = pending.reduce((sum, entry) => sum + entry.bytes, 0)
  if (totalBytes > 16 * 1024 ** 3) throw new Error('pack_transfer_too_large')
  const pendingPaths = new Set(pending.map(e => e.path))
  let bytes = 0
  let files = 0
  for (const entry of pending) {
    const staged = safePath(root, `.frees-craft/pack-transactions/${journal.id}/staged/${entry.path}`)
    mkdirSync(dirname(staged), { recursive: true, mode: 0o700 })
    const valid = () => existsSync(staged) && lstatSync(staged).isFile() && statSync(staged).size === entry.bytes && hashFile(staged, 'sha256') === entry.sha256
    if (!valid()) {
      rmSync(staged, { force: true })
      if (entry.reuseFrom) copyFileSync(safePath(root, entry.reuseFrom), staged)
      else await options.download(entry.path, staged, entry.bytes, entry.sha256)
      if (!valid()) throw new Error(`pack_file_verify_failed:${entry.path}`)
    }
    bytes += entry.bytes
    files++
    options.onProgress?.(bytes, files, totalBytes, pending.length)
  }
  // Recheck all unchanged and staged files before the first mutation. A changed
  // local file during download must not silently become part of the new pack.
  for (const entry of diff.entries) {
    const file = entry.action === 'ok' ? safePath(root, entry.path) : safePath(root, `.frees-craft/pack-transactions/${journal.id}/staged/${entry.path}`)
    if (!lstatSync(file).isFile() || statSync(file).size !== entry.bytes || hashFile(file, 'sha256') !== entry.sha256) throw new Error(`pack_file_verify_failed:${entry.path}`)
  }
  await options.assertIdle()
  journal.operations = [...new Set([...pending.map(e => e.path), ...diff.extra])].map(path => ({ path, original: existsSync(safePath(root, path)), started: false }))
  journal.phase = 'committing'
  persist(locations.journal, journal)
  try {
    for (const op of journal.operations) {
      const target = safePath(root, op.path)
      const backup = safePath(root, `.frees-craft/pack-transactions/${journal.id}/previous/${op.path}`)
      op.started = true
      persist(locations.journal, journal)
      if (op.original) {
        if (!lstatSync(target).isFile()) throw new Error('pack_target_not_file')
        mkdirSync(dirname(backup), { recursive: true, mode: 0o700 })
        renameSync(target, backup)
      }
      if (pendingPaths.has(op.path)) {
        mkdirSync(dirname(target), { recursive: true, mode: 0o700 })
        const staged = safePath(root, `.frees-craft/pack-transactions/${journal.id}/staged/${op.path}`)
        const temporary = safePath(root, `.frees-craft/pack-transactions/${journal.id}/commit.tmp`)
        copyFileSync(staged, temporary)
        renameSync(temporary, target)
      }
    }
    const finalDiff = diffPack(options.manifest, scanPackDirectory(root))
    if (finalDiff.ok !== finalDiff.entries.length || finalDiff.extra.length) throw new Error('pack_final_verification_failed')
    journal.phase = 'committed'
    persist(locations.journal, journal)
    // Only discard our staged copies after the committed journal is durable.
    // Retain previous/ for recovery; cleanup failures cannot undo a verified pack.
    for (const entry of pending) {
      try {
        const stage = safePath(root, '.frees-craft/pack-transactions/' + journal.id + '/staged/' + entry.path)
        rmSync(stage, { force: true })
      } catch { /* Non-fatal if the staged copy is still open. */ }
    }
    return finalDiff
  } catch (error) {
    rollback(root, journal)
    throw error
  }
}

/** Runtime launch gate: signed room binding, actual runtime and complete disk state. */
export function assertRoomPackReady(options: {
  instancePath: string
  manifest: SignedPackManifest
  roomId: string
  ownerPublicKey: string
  expectedDigest: string
  runtime: { minecraft: string; forge?: string; fabricLoader?: string; neoForged?: string; quiltLoader?: string; optifine?: string }
}) {
  const { manifest, runtime } = options
  verifyPack(manifest)
  if (manifest.roomId !== options.roomId || manifest.ownerPublicKey !== options.ownerPublicKey || packDigest(manifest) !== options.expectedDigest) throw new Error('pack_room_binding_invalid')
  assertNoPendingPackTransaction(options.instancePath)
  if (runtime.minecraft !== manifest.minecraft) throw new Error('pack_minecraft_mismatch')
  const loaders = [runtime.forge && ['forge', runtime.forge], runtime.fabricLoader && ['fabric', runtime.fabricLoader], runtime.neoForged && ['neoforge', runtime.neoForged], runtime.quiltLoader && ['quilt', runtime.quiltLoader], runtime.optifine && ['optifine', runtime.optifine]].filter(Boolean) as string[][]
  if (manifest.loader.name === 'vanilla' ? loaders.length !== 0 : loaders.length !== 1 || loaders[0][0] !== manifest.loader.name || loaders[0][1] !== manifest.loader.version) throw new Error('pack_loader_mismatch')
  const diff = diffPack(manifest, scanPackDirectory(options.instancePath))
  if (diff.ok !== diff.entries.length || diff.extra.length !== 0) throw new Error('pack_not_ready')
  return diff
}
