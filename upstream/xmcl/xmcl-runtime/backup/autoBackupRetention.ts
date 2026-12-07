export interface AutoBackupCandidate {
  filePath: string
  mtimeMs: number
  size: number
}

export interface AutoBackupRetentionConfig {
  maxBackups: number
  maxAgeDays: number
  maxSizeBytes: number
}

/**
 * Decide which auto-backup files to delete. The newest backup is always kept,
 * even when it alone exceeds the size cap, so rotation can never leave zero
 * restorable backups.
 */
export function selectAutoBackupDeletions(
  entries: AutoBackupCandidate[],
  config: AutoBackupRetentionConfig,
  now = Date.now(),
): string[] {
  const sorted = [...entries].sort((a, b) => b.mtimeMs - a.mtimeMs)
  const remove = new Set(sorted.slice(Math.max(1, config.maxBackups)).map(entry => entry.filePath))

  if (config.maxAgeDays > 0) {
    const cutoff = now - config.maxAgeDays * 86_400_000
    for (const entry of sorted.slice(1)) {
      if (entry.mtimeMs < cutoff) remove.add(entry.filePath)
    }
  }

  if (config.maxSizeBytes > 0) {
    let total = sorted.reduce((sum, entry) => remove.has(entry.filePath) ? sum : sum + entry.size, 0)
    for (let i = sorted.length - 1; i >= 1 && total > config.maxSizeBytes; i--) {
      const entry = sorted[i]
      if (remove.has(entry.filePath)) continue
      remove.add(entry.filePath)
      total -= entry.size
    }
  }

  return [...remove]
}
