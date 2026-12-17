import { createHash } from 'node:crypto'
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs'
import { join, posix, relative, sep } from 'node:path'
import { signWithIdentity, verifyWithPublicKey, type IdentityFile } from './identity'
import { canonicalJson } from './rooms/room'

/**
 * Immutable, owner-signed pack manifest (D3 core).
 *
 * A pack revision records relative paths, SHA-256, byte sizes, side and
 * redistributionability. Scanning never follows symlinks and excludes
 * personal state (saves, options, screenshots, logs, shaders). Diffing reuses
 * files by hash before asking for a download.
 */

export const packManifestVersion = 1
export const packManifestDomain = 'frees-pack-manifest-v1'
export const maxPackFiles = 20_000
export const maxPackFileBytes = 2 * 1024 * 1024 * 1024

export type PackSide = 'client' | 'server' | 'both'
export type PackRedistribution = 'allowed' | 'restricted' | 'unknown'
export type PackLoaderName = 'vanilla' | 'forge' | 'fabric' | 'neoforge'

export interface PackLoader {
  name: PackLoaderName
  version: string
}

export interface PackFile {
  path: string
  sha256: string
  bytes: number
  side: PackSide
  required: boolean
  redistribution: PackRedistribution
  sources: string[]
}

export interface PackManifestPayload {
  schemaVersion: 1
  roomId: string
  ownerPublicKey: string
  revision: number
  parentDigest: string | null
  minecraft: string
  loader: PackLoader
  java?: string
  files: PackFile[]
  createdAt: string
  updatedAt: string
}

export interface SignedPackManifest extends PackManifestPayload {
  signature: string
}

export interface PackFileInput {
  path: string
  sha256: string
  bytes: number
  side?: PackSide
  required?: boolean
  redistribution?: PackRedistribution
  sources?: string[]
}

export interface ScanOptions {
  /** Extra top-level directories to exclude in addition to the defaults. */
  exclude?: string[]
  /** Maximum number of files (default 20k). */
  maxFiles?: number
}

export interface PackScan {
  files: PackFile[]
  skipped: string[]
}

export interface PackDiffEntry {
  path: string
  sha256: string
  bytes: number
  action: 'ok' | 'reuse' | 'update' | 'missing'
  reuseFrom?: string
}

export interface PackDiff {
  entries: PackDiffEntry[]
  /** Local files that are not part of the manifest and must be isolated. */
  extra: string[]
  totalBytes: number
  missingBytes: number
  reuseBytes: number
  updateBytes: number
  ok: number
}

const defaultExcludedTopLevel = new Set([
  // XMCL instances symlink the shared runtime into the instance directory.
  // These are launcher/runtime assets, never pack content.
  'libraries',
  'versions',
  'assets',
  'jre',
  'runtime',
  'natives',
  'saves',
  'logs',
  'crash-reports',
  'screenshots',
  'backups',
  'shaderpacks',
  'options.txt',
  'optionsof.txt',
  'servers.dat',
  'servers.dat_old',
  'usercache.json',
  'usernamecache.json',
  'launcher_profiles.json',
  'launcher_accounts.json',
  'launcher_profiles_microsoft_store.json',
  'realms_persistence.json',
  // XMCL rewrites path/playtime/lastAccessDate on every instance load. It is
  // launcher metadata, not pack content, and embedding it makes a pack
  // permanently "not ready" and overwrites the peer's local path.
  'instance.json',
  '.mixin.out',
  '.frees-craft',
  'downloads',
  '.cache',
  'temp',
])

const defaultExcludedNested = new Set([
  '.git',
  '.svn',
  'node_modules',
  '__pycache__',
])

export function scanPackDirectory(root: string, options: ScanOptions = {}): PackScan {
  const exclude = new Set([...defaultExcludedTopLevel, ...(options.exclude ?? [])].map(name => name.toLowerCase()))
  const maxFiles = options.maxFiles ?? maxPackFiles
  const files: PackFile[] = []
  const skipped: string[] = []
  const rootStat = lstatSync(root)
  if (!rootStat.isDirectory()) throw new Error('pack_root_not_directory')
  if (rootStat.isSymbolicLink()) throw new Error('pack_symlink_unsupported')

  const walk = (dir: string, relativeDir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const absolute = join(dir, entry.name)
      const rel = relativeDir ? `${relativeDir}/${entry.name}` : entry.name
      if (relativeDir === '' && exclude.has(entry.name.toLowerCase())) {
        skipped.push(rel)
        continue
      }
      if (entry.isSymbolicLink()) throw new Error(`pack_symlink_unsupported:${rel}`)
      if (entry.isDirectory()) {
        if (defaultExcludedNested.has(entry.name.toLowerCase())) {
          skipped.push(rel)
          continue
        }
        walk(absolute, rel)
        continue
      }
      if (!entry.isFile()) {
        skipped.push(rel)
        continue
      }
      if (relativeDir === '' && exclude.has(entry.name.toLowerCase())) {
        skipped.push(rel)
        continue
      }
      if (files.length >= maxFiles) throw new Error('pack_too_many_files')
      const stat = lstatSync(absolute)
      if (stat.size > maxPackFileBytes) throw new Error(`pack_file_too_large:${rel}`)
      files.push({
        path: toPosixPath(rel),
        sha256: hashFile(absolute),
        bytes: stat.size,
        side: sideForPath(rel),
        required: true,
        redistribution: 'unknown',
        sources: [],
      })
    }
  }

  walk(root, '')
  files.sort((a, b) => a.path.localeCompare(b.path))
  return { files, skipped }
}

export function sideForPath(path: string): PackSide {
  const normalized = toPosixPath(path)
  if (
    normalized.startsWith('resourcepacks/') ||
    normalized.startsWith('shaderpacks/') ||
    normalized.startsWith('screenshots/')
  ) return 'client'
  return 'both'
}

export function createPackManifest(
  owner: IdentityFile,
  input: {
    roomId: string
    revision: number
    parentDigest?: string | null
    minecraft: string
    loader: PackLoader
    java?: string
    files: PackFileInput[]
    now?: Date
  },
): SignedPackManifest {
  const now = (input.now ?? new Date()).toISOString()
  const payload: PackManifestPayload = {
    schemaVersion: packManifestVersion,
    roomId: input.roomId,
    ownerPublicKey: owner.publicKey,
    revision: input.revision,
    parentDigest: input.parentDigest ?? null,
    minecraft: input.minecraft,
    loader: input.loader,
    java: input.java,
    files: normalizeFiles(input.files),
    createdAt: now,
    updatedAt: now,
  }
  return signPack(payload, owner)
}

export function signPack(payload: PackManifestPayload, owner: IdentityFile): SignedPackManifest {
  const signature = signWithIdentity(owner, packSigningBytes(payload))
  const signed: SignedPackManifest = { ...payload, signature }
  verifyPack(signed)
  return signed
}

export function verifyPack(manifest: SignedPackManifest): void {
  validatePackPayload(manifest)
  if (!verifyWithPublicKey(manifest.ownerPublicKey, packSigningBytes(withoutPackSignature(manifest)), manifest.signature)) {
    throw new Error('pack_signature_invalid')
  }
}

export function packDigest(manifest: PackManifestPayload | SignedPackManifest): string {
  return createHash('sha256')
    .update(packSigningBytes(withoutPackSignature(manifest as SignedPackManifest)))
    .digest('hex')
}

export function packSigningBytes(payload: PackManifestPayload): Buffer {
  return Buffer.from(`${packManifestDomain}\n${canonicalJson(payload)}`, 'utf8')
}

export function diffPack(manifest: SignedPackManifest, local: PackScan): PackDiff {
  verifyPack(manifest)
  const byPath = new Map(local.files.map((file) => [file.path, file]))
  const byHash = new Map<string, string>()
  for (const file of local.files) {
    if (!byHash.has(file.sha256)) byHash.set(file.sha256, file.path)
  }
  // Legacy manifests published before instance.json was excluded still list
  // it. Never require or copy launcher metadata; the local instance owns it.
  const wanted = new Set(manifest.files.map((file) => file.path).filter(path => path.toLowerCase() !== 'instance.json'))
  const entries: PackDiffEntry[] = []
  let totalBytes = 0
  let missingBytes = 0
  let reuseBytes = 0
  let updateBytes = 0
  let ok = 0
  for (const file of manifest.files) {
    if (file.path.toLowerCase() === 'instance.json') continue
    totalBytes += file.bytes
    const existing = byPath.get(file.path)
    if (existing?.sha256 === file.sha256) {
      ok++
      entries.push({ path: file.path, sha256: file.sha256, bytes: file.bytes, action: 'ok' })
      continue
    }
    const reusable = byHash.get(file.sha256)
    if (reusable && reusable !== file.path) {
      reuseBytes += file.bytes
      entries.push({ path: file.path, sha256: file.sha256, bytes: file.bytes, action: 'reuse', reuseFrom: reusable })
      continue
    }
    if (existing) {
      updateBytes += file.bytes
      entries.push({ path: file.path, sha256: file.sha256, bytes: file.bytes, action: 'update' })
    } else {
      missingBytes += file.bytes
      entries.push({ path: file.path, sha256: file.sha256, bytes: file.bytes, action: 'missing' })
    }
  }
  const extra = local.files
    .filter((file) => !wanted.has(file.path) && file.required)
    .map((file) => file.path)
  return { entries, extra, totalBytes, missingBytes, reuseBytes, updateBytes, ok }
}

function normalizeFiles(files: PackFileInput[]): PackFile[] {
  if (!Array.isArray(files)) throw new Error('pack_files_invalid')
  const seen = new Set<string>()
  const normalized = files.map((file) => {
    if (!file || typeof file !== 'object') throw new Error('pack_file_invalid')
    const path = normalizePackPath(file.path)
    if (seen.has(path)) throw new Error(`pack_file_duplicate:${path}`)
    seen.add(path)
    if (typeof file.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(file.sha256)) throw new Error(`pack_file_hash_invalid:${path}`)
    if (!Number.isSafeInteger(file.bytes) || file.bytes < 0 || file.bytes > maxPackFileBytes) throw new Error(`pack_file_size_invalid:${path}`)
    const side = file.side ?? sideForPath(path)
    if (side !== 'client' && side !== 'server' && side !== 'both') throw new Error(`pack_file_side_invalid:${path}`)
    const redistribution = file.redistribution ?? 'unknown'
    if (redistribution !== 'allowed' && redistribution !== 'restricted' && redistribution !== 'unknown') {
      throw new Error(`pack_file_redistribution_invalid:${path}`)
    }
    return {
      path,
      sha256: file.sha256,
      bytes: file.bytes,
      side,
      required: file.required ?? true,
      redistribution,
      sources: Array.isArray(file.sources) ? file.sources.slice(0, 8) : [],
    }
  })
  return normalized.sort((a, b) => a.path.localeCompare(b.path))
}

function validatePackPayload(payload: PackManifestPayload) {
  if (!payload || typeof payload !== 'object') throw new Error('pack_invalid')
  if (payload.schemaVersion !== packManifestVersion) throw new Error('pack_schema_unsupported')
  if (typeof payload.roomId !== 'string' || !/^[a-f0-9]{32}$/.test(payload.roomId)) throw new Error('pack_room_invalid')
  if (typeof payload.ownerPublicKey !== 'string' || payload.ownerPublicKey.length === 0 || payload.ownerPublicKey.length > 512) throw new Error('pack_owner_invalid')
  if (!Number.isSafeInteger(payload.revision) || payload.revision < 1) throw new Error('pack_revision_invalid')
  if (payload.parentDigest !== null && (typeof payload.parentDigest !== 'string' || !/^[a-f0-9]{64}$/.test(payload.parentDigest))) {
    throw new Error('pack_parent_invalid')
  }
  if (typeof payload.minecraft !== 'string' || payload.minecraft.length === 0 || payload.minecraft.length > 32) throw new Error('pack_minecraft_invalid')
  if (!payload.loader || !['vanilla', 'forge', 'fabric', 'neoforge'].includes(payload.loader.name)) throw new Error('pack_loader_invalid')
  if (typeof payload.loader.version !== 'string' || payload.loader.version.length === 0 || payload.loader.version.length > 64) throw new Error('pack_loader_version_invalid')
  if (!Array.isArray(payload.files)) throw new Error('pack_files_invalid')
  if (payload.files.length > maxPackFiles) throw new Error('pack_too_many_files')
  normalizeFiles(payload.files)
  if (typeof payload.createdAt !== 'string' || typeof payload.updatedAt !== 'string') throw new Error('pack_time_invalid')
  if (typeof (payload as SignedPackManifest).signature !== 'string') throw new Error('pack_signature_missing')
}

function toPosixPath(path: string) {
  return sep === '/' ? path : path.split(sep).join('/')
}

export function normalizePackPath(path: string): string {
  if (typeof path !== 'string' || path.length === 0 || path.length > 512) throw new Error('pack_path_invalid')
  if (path.includes('\0') || path.includes('\\') || path.startsWith('/') || /^[A-Za-z]:/.test(path)) throw new Error(`pack_path_escape:${path}`)
  const normalized = posix.normalize(path)
  if (normalized.startsWith('../') || normalized === '..' || normalized.includes('/../')) throw new Error(`pack_path_escape:${path}`)
  if (normalized === '.' || normalized.length === 0) throw new Error(`pack_path_invalid:${path}`)
  return normalized
}

export function withoutPackSignature(manifest: SignedPackManifest): PackManifestPayload {
  const { signature: _signature, ...payload } = manifest
  return payload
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

