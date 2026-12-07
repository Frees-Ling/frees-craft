import { lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'

export interface VersionLike {
  id: string
  path: string
  inheritances?: string[]
}

export interface FolderUsage {
  bytes: number
  files: number
}

/**
 * Recursively sum a directory without following symlinks. Missing paths and
 * unreadable entries count as zero so a partially locked cache cannot break
 * the whole usage report.
 */
export async function directoryUsage(path: string): Promise<FolderUsage> {
  const usage: FolderUsage = { bytes: 0, files: 0 }
  const stack = [path]
  while (stack.length) {
    const current = stack.pop()!
    let entries
    try {
      entries = await readdir(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = join(current, entry.name)
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        stack.push(full)
        continue
      }
      if (!entry.isFile()) continue
      try {
        const info = await lstat(full)
        usage.bytes += info.size
        usage.files += 1
      } catch {
        // A file removed mid-scan is not part of the current usage.
      }
    }
  }
  return usage
}

/**
 * Versions no instance can reach, and that are not the parent of any other
 * retained version. Parents are kept so a remaining version can never be
 * broken by pruning its inheritance chain.
 */
export function computeOrphanVersions(local: VersionLike[], usedVersionIds: Iterable<string>): VersionLike[] {
  const byId = new Map(local.map(version => [version.id, version]))
  const used = new Set(usedVersionIds)
  const stack = [...used]
  while (stack.length) {
    const id = stack.pop()!
    for (const parent of byId.get(id)?.inheritances ?? []) {
      if (!used.has(parent)) {
        used.add(parent)
        stack.push(parent)
      }
    }
  }
  const candidates = local.filter(version => !used.has(version.id))
  const protectedParents = new Set<string>()
  for (const version of candidates) {
    for (const parent of version.inheritances ?? []) protectedParents.add(parent)
  }
  return candidates.filter(version => !protectedParents.has(version.id))
}
