import { createHash, randomBytes } from 'node:crypto'
import {
  closeSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join, relative, sep } from 'node:path'
import { signWithIdentity, verifyWithPublicKey, type IdentityFile } from './identity'
import { canonicalJson } from './rooms/room'
import { normalizePackPath } from './pack'

/**
 * Content-addressed, signed world snapshots (D4 core).
 *
 * Callers MUST only snapshot a stopped world (or a filesystem-consistent copy).
 * This module never reads a running server's directory on its own. Restore is
 * verify-first and swaps a staged directory into place, keeping the previous
 * directory as a rollback backup.
 */

export const worldSnapshotVersion = 1
export const worldSnapshotDomain = 'frees-world-snapshot-v1'
export const maxWorldFiles = 200_000
export const maxWorldFileBytes = 2 * 1024 * 1024 * 1024

export interface WorldFile {
  path: string
  sha256: string
  bytes: number
}

export interface WorldSnapshotPayload {
  schemaVersion: 1
  roomId: string
  sequence: number
  parentDigest: string | null
  packDigest: string
  hostPublicKey: string
  /** Required for authority; absent legacy snapshots remain ordinary backups. */
  hostTerm?: number
  membershipEpoch?: number
  files: WorldFile[]
  createdAt: string
  note?: string
}

export interface SignedWorldSnapshot extends WorldSnapshotPayload {
  signature: string
}

export interface SnapshotSummary {
  file: string
  digest: string
  roomId: string
  sequence: number
  parentDigest: string | null
  packDigest: string
  files: number
  bytes: number
  createdAt: string
  note?: string
}

export interface CreateSnapshotOptions {
  sourceDir: string
  storeDir: string
  roomId: string
  sequence: number
  packDigest: string
  parentDigest?: string | null
  host: IdentityFile
  hostTerm?: number
  membershipEpoch?: number
  note?: string
  now?: Date
}

export interface RestoreSnapshotOptions {
  snapshotFile: string
  storeDir: string
  targetDir: string
  keepBackup?: boolean
}

export function createWorldSnapshot(options: CreateSnapshotOptions): { file: string; digest: string; snapshot: SignedWorldSnapshot } {
  const sourceStat = lstatSync(options.sourceDir)
  if (!sourceStat.isDirectory()) throw new Error('world_source_not_directory')
  const files = scanWorldFiles(options.sourceDir)
  const store = options.storeDir
  const objects = join(store, 'objects')
  mkdirSync(objects, { recursive: true, mode: 0o700 })

  for (const file of files) {
    const target = objectPath(objects, file.sha256)
    if (existsSync(target)) {
      if (statSync(target).size !== file.bytes) throw new Error(`world_object_size_mismatch:${file.sha256}`)
      continue
    }
    mkdirSync(join(target, '..'), { recursive: true, mode: 0o700 })
    const temporary = `${target}.${randomBytes(6).toString('hex')}.tmp`
    copyFileSync(join(options.sourceDir, fromPosixPath(file.path)), temporary)
    if (hashFile(temporary) !== file.sha256) {
      rmSync(temporary, { force: true })
      throw new Error(`world_object_hash_mismatch:${file.path}`)
    }
    renameSync(temporary, target)
  }

  const payload: WorldSnapshotPayload = {
    schemaVersion: worldSnapshotVersion,
    roomId: options.roomId,
    sequence: options.sequence,
    parentDigest: options.parentDigest ?? null,
    packDigest: options.packDigest,
    hostPublicKey: options.host.publicKey,
    ...(options.hostTerm === undefined ? {} : { hostTerm: options.hostTerm }),
    ...(options.membershipEpoch === undefined ? {} : { membershipEpoch: options.membershipEpoch }),
    files,
    createdAt: (options.now ?? new Date()).toISOString(),
    note: options.note,
  }
  const snapshot = signSnapshot(payload, options.host)
  const digest = snapshotDigest(payload)
  const file = persistSnapshotManifest(store, snapshot)
  return { file, digest, snapshot }
}

export function listSnapshots(storeDir: string): SnapshotSummary[] {
  const snapshotDir = join(storeDir, 'snapshots')
  if (!existsSync(snapshotDir)) return []
  const summaries: SnapshotSummary[] = []
  for (const name of readdirSync(snapshotDir)) {
    if (!name.endsWith('.json')) continue
    const file = join(snapshotDir, name)
    try {
      const snapshot = readSnapshot(file)
      verifySnapshot(storeDir, snapshot, false)
      summaries.push({
        file,
        digest: snapshotDigest(snapshot),
        roomId: snapshot.roomId,
        sequence: snapshot.sequence,
        parentDigest: snapshot.parentDigest,
        packDigest: snapshot.packDigest,
        files: snapshot.files.length,
        bytes: snapshot.files.reduce((sum, entry) => sum + entry.bytes, 0),
        createdAt: snapshot.createdAt,
        note: snapshot.note,
      })
    } catch {
      // Ignore corrupt manifests in listings; verifySnapshot reports details.
    }
  }
  return summaries.sort((a, b) => b.sequence - a.sequence)
}

export function readSnapshot(file: string): SignedWorldSnapshot {
  const content = readFileSync(file, 'utf8')
  if (content.length > 32 * 1024 * 1024) throw new Error('world_snapshot_too_large')
  const snapshot = JSON.parse(content) as SignedWorldSnapshot
  verifySnapshotManifest(snapshot)
  return snapshot
}

/** Verify the signature and that every referenced object exists with the right size. */
export function verifySnapshot(storeDir: string, snapshot: SignedWorldSnapshot, checkObjects = true) {
  verifySnapshotManifest(snapshot)
  if (!checkObjects) return
  const objects = join(storeDir, 'objects')
  for (const file of snapshot.files) {
    const object = objectPath(objects, file.sha256)
    if (!existsSync(object)) throw new Error(`world_object_missing:${file.path}`)
    if (statSync(object).size !== file.bytes) throw new Error(`world_object_size_mismatch:${file.path}`)
  }
}

export function restoreWorldSnapshot(options: RestoreSnapshotOptions): { backup?: string } {
  const snapshot = readSnapshot(options.snapshotFile)
  verifySnapshot(options.storeDir, snapshot, true)
  const target = options.targetDir
  const staging = `${target}.frees-restore-${Date.now()}-${randomBytes(4).toString('hex')}`
  const backup = `${target}.frees-backup-${Date.now()}`
  mkdirSync(staging, { recursive: true, mode: 0o700 })
  try {
    for (const file of snapshot.files) {
      const destination = join(staging, fromPosixPath(file.path))
      const parent = join(destination, '..')
      const relativeParent = relative(staging, parent)
      if (relativeParent.startsWith('..') || relativeParent.includes(`..${sep}`)) throw new Error('world_restore_path_escape')
      mkdirSync(parent, { recursive: true, mode: 0o700 })
      copyFileSync(objectPath(join(options.storeDir, 'objects'), file.sha256), destination)
      if (hashFile(destination) !== file.sha256) throw new Error(`world_restore_hash_mismatch:${file.path}`)
    }
    let createdBackup: string | undefined
    if (existsSync(target)) {
      renameSync(target, backup)
      createdBackup = backup
    }
    try {
      renameSync(staging, target)
    } catch (error) {
      if (createdBackup && existsSync(createdBackup)) renameSync(createdBackup, target)
      throw error
    }
    if (createdBackup && options.keepBackup === false) {
      rmSync(backup, { recursive: true, force: true })
      createdBackup = undefined
    }
    return { backup: createdBackup }
  } catch (error) {
    rmSync(staging, { recursive: true, force: true })
    throw error
  }
}

export function verifySnapshotManifest(snapshot: SignedWorldSnapshot) {
  if (!snapshot || typeof snapshot !== 'object') throw new Error('world_snapshot_invalid')
  if (snapshot.schemaVersion !== worldSnapshotVersion) throw new Error('world_snapshot_schema_unsupported')
  if (typeof snapshot.roomId !== 'string' || !/^[a-f0-9]{32}$/.test(snapshot.roomId)) throw new Error('world_snapshot_room_invalid')
  if (!Number.isSafeInteger(snapshot.sequence) || snapshot.sequence < 1) throw new Error('world_snapshot_sequence_invalid')
  if (snapshot.parentDigest !== null && !/^[a-f0-9]{64}$/.test(snapshot.parentDigest)) throw new Error('world_snapshot_parent_invalid')
  if (!/^[a-f0-9]{64}$/.test(snapshot.packDigest)) throw new Error('world_snapshot_pack_invalid')
  if (typeof snapshot.hostPublicKey !== 'string' || snapshot.hostPublicKey.length === 0) throw new Error('world_snapshot_host_invalid')
  if (!Array.isArray(snapshot.files) || snapshot.files.length > maxWorldFiles) throw new Error('world_snapshot_files_invalid')
  const seen = new Set<string>()
  for (const file of snapshot.files) {
    if (!file || typeof file.path !== 'string') throw new Error('world_snapshot_file_invalid')
    normalizePackPath(file.path)
    if (seen.has(file.path)) throw new Error(`world_snapshot_duplicate:${file.path}`)
    seen.add(file.path)
    if (!/^[a-f0-9]{64}$/.test(file.sha256)) throw new Error(`world_snapshot_file_hash_invalid:${file.path}`)
    if (!Number.isSafeInteger(file.bytes) || file.bytes < 0 || file.bytes > maxWorldFileBytes) throw new Error(`world_snapshot_file_size_invalid:${file.path}`)
  }
  if (!verifyWithPublicKey(snapshot.hostPublicKey, snapshotSigningBytes(withoutSnapshotSignature(snapshot)), snapshot.signature)) {
    throw new Error('world_snapshot_signature_invalid')
  }
}

export function signSnapshot(payload: WorldSnapshotPayload, host: IdentityFile): SignedWorldSnapshot {
  const signature = signWithIdentity(host, snapshotSigningBytes(payload))
  return { ...payload, signature }
}

export function snapshotDigest(payload: WorldSnapshotPayload | SignedWorldSnapshot): string {
  return createHash('sha256').update(snapshotSigningBytes(withoutSnapshotSignature(payload as SignedWorldSnapshot))).digest('hex')
}

export function snapshotSigningBytes(payload: WorldSnapshotPayload): Buffer {
  return Buffer.from(`${worldSnapshotDomain}\n${canonicalJson(payload)}`, 'utf8')
}

export function withoutSnapshotSignature(snapshot: SignedWorldSnapshot): WorldSnapshotPayload {
  const { signature: _signature, ...payload } = snapshot
  return payload
}

function scanWorldFiles(root: string): WorldFile[] {
  const files: WorldFile[] = []
  const walk = (dir: string, relativeDir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const absolute = join(dir, entry.name)
      const rel = relativeDir ? `${relativeDir}/${entry.name}` : entry.name
      if (entry.isSymbolicLink()) throw new Error(`world_symlink_unsupported:${rel}`)
      if (entry.isDirectory()) {
        walk(absolute, rel)
      } else if (entry.isFile()) {
        if (files.length >= maxWorldFiles) throw new Error('world_too_many_files')
        const stat = lstatSync(absolute)
        if (stat.size > maxWorldFileBytes) throw new Error(`world_file_too_large:${rel}`)
        files.push({ path: rel, sha256: hashFile(absolute), bytes: stat.size })
      }
    }
  }
  walk(root, '')
  return files.sort((a, b) => a.path.localeCompare(b.path))
}

function objectPath(objects: string, sha256: string) {
  return join(objects, sha256.slice(0, 2), sha256)
}

function hashFile(path: string): string {
  const hash = createHash('sha256')
  const fd = openSync(path, 'r')
  try {
    const buffer = Buffer.allocUnsafe(1024 * 1024)
    while (true) {
      const read = readSync(fd, buffer, 0, buffer.length, null)
      if (read <= 0) break
      hash.update(buffer.subarray(0, read))
    }
  } finally {
    closeSync(fd)
  }
  return hash.digest('hex')
}

/** Persist a signed manifest independently of object availability (history catch-up). */
export function persistSnapshotManifest(storeDir: string, snapshot: SignedWorldSnapshot) {
  verifySnapshotManifest(snapshot)
  const snapshotDir = join(storeDir, 'snapshots')
  mkdirSync(snapshotDir, { recursive: true, mode: 0o700 })
  const digest = snapshotDigest(snapshot)
  const file = join(snapshotDir, `${String(snapshot.sequence).padStart(8, '0')}-${digest.slice(0, 16)}.json`)
  if (existsSync(file)) {
    if (snapshotDigest(readSnapshot(file)) !== digest) throw new Error('world_snapshot_fork')
    return file
  }
  writeJsonAtomic(file, snapshot)
  return file
}

function writeJsonAtomic(file: string, value: unknown) {
  const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`
  const fd = openSync(temporary, 'wx', 0o600)
  try { writeFileSync(fd, `${JSON.stringify(value, null, 2)}\n`); fsyncSync(fd) } finally { closeSync(fd) }
  renameSync(temporary, file)
  const parent = openSync(join(file, '..'), 'r')
  try { fsyncSync(parent) } finally { closeSync(parent) }
}

function fromPosixPath(path: string) {
  return sep === '/' ? path : path.split('/').join(sep)
}

