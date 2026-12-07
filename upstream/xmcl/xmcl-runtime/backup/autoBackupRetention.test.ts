import { describe, expect, it } from 'vitest'
import { selectAutoBackupDeletions, type AutoBackupCandidate } from './autoBackupRetention'

const now = Date.UTC(2026, 0, 10)
const day = 86_400_000

function files(count: number, size = 10): AutoBackupCandidate[] {
  return Array.from({ length: count }, (_, i) => ({
    filePath: `/backups/b${i}.xmclbackup`,
    mtimeMs: now - i * day,
    size,
  }))
}

describe('autoBackupRetention', () => {
  it('keeps only the newest maxBackups files', () => {
    expect(selectAutoBackupDeletions(files(5), { maxBackups: 2, maxAgeDays: 0, maxSizeBytes: 0 }, now).sort())
      .toEqual(['/backups/b2.xmclbackup', '/backups/b3.xmclbackup', '/backups/b4.xmclbackup'])
  })

  it('deletes files older than maxAgeDays but keeps the newest', () => {
    const entries = files(4)
    entries[3].mtimeMs = now - 10 * day
    const removed = selectAutoBackupDeletions(entries, { maxBackups: 10, maxAgeDays: 7, maxSizeBytes: 0 }, now)
    expect(removed).toEqual(['/backups/b3.xmclbackup'])
  })

  it('enforces the size cap by deleting oldest files first', () => {
    // 4 files of 10 bytes each; cap 25 deletes the two oldest so 20 bytes remain.
    const removed = selectAutoBackupDeletions(files(4, 10), { maxBackups: 10, maxAgeDays: 0, maxSizeBytes: 25 }, now)
    expect(removed.sort()).toEqual(['/backups/b2.xmclbackup', '/backups/b3.xmclbackup'])
  })

  it('never deletes the newest backup even when it exceeds the size cap', () => {
    const entries = [{ filePath: '/backups/huge.xmclbackup', mtimeMs: now, size: 100 }]
    expect(selectAutoBackupDeletions(entries, { maxBackups: 1, maxAgeDays: 1, maxSizeBytes: 1 }, now)).toEqual([])
  })

  it('combines count, age and size rules without duplicates', () => {
    const entries = files(6, 10)
    entries[5].mtimeMs = now - 30 * day
    const removed = selectAutoBackupDeletions(entries, { maxBackups: 3, maxAgeDays: 7, maxSizeBytes: 20 }, now)
    expect([...new Set(removed)].length).toBe(removed.length)
    expect(removed).toContain('/backups/b5.xmclbackup')
  })
})
