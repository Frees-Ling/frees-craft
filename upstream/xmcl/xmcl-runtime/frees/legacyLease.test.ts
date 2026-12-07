/**
 * Tests for legacy host lease migration (pre-membershipEpoch format).
 *
 * Legacy leases were signed WITHOUT the membershipEpoch field. The signing
 * bytes are therefore different from modern leases. These tests verify that:
 *   1. verifyLegacyLeaseSignature accepts a genuine legacy-signed payload.
 *   2. loadHostLease throws host_lease_legacy_recovery_required (not
 *      host_lease_invalid) when a valid legacy signature is present.
 *   3. loadHostLease throws host_lease_invalid when the signature is corrupt.
 *   4. migrateLegacyHostLease re-signs with the holder key and validates.
 *   5. migrateLegacyHostLease rejects the wrong holder.
 *   6. The modern lease after migration passes verifyLease and loadHostLease.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createIdentity,
  hostLeaseDomain,
  loadHostLease,
  migrateLegacyHostLease,
  saveHostLease,
  verifyLease,
  verifyLegacyLeaseSignature,
  createHostLease,
} from '@xmcl/frees-craft'
import { canonicalJson } from '../../packages/frees-craft/src/rooms/room'
import { signWithIdentity } from '../../packages/frees-craft/src/identity'

const dirs: string[] = []
function tmpDir() {
  const d = mkdtempSync(join(tmpdir(), 'frees-legacy-lease-'))
  dirs.push(d)
  return d
}
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })

/** Build a genuine legacy-format signed lease (no membershipEpoch in payload). */
function buildLegacyLease(dir: string, roomId = 'a'.repeat(32)) {
  const holder = createIdentity(dir)
  const payload: Record<string, unknown> = {
    schemaVersion: 1,
    roomId,
    term: 1,
    holderDeviceId: holder.deviceId,
    holderPublicKey: holder.publicKey,
    // No membershipEpoch — this is the legacy format
    committedSnapshotDigest: null,
    committedSequence: 0,
    updatedAt: new Date().toISOString(),
  }
  const signature = signWithIdentity(holder as any, Buffer.from(`${hostLeaseDomain}\n${canonicalJson(payload)}`, 'utf8'))
  return { lease: { ...payload, signature } as any, holder }
}

describe('legacy host lease migration', () => {
  it('verifyLegacyLeaseSignature accepts a genuinely legacy-signed lease', () => {
    const dir = tmpDir()
    const { lease } = buildLegacyLease(dir)
    expect(verifyLegacyLeaseSignature(lease)).toBe(true)
  })

  it('verifyLegacyLeaseSignature rejects a tampered legacy lease', () => {
    const dir = tmpDir()
    const { lease } = buildLegacyLease(dir)
    const tampered = { ...lease, term: 2 }
    expect(verifyLegacyLeaseSignature(tampered)).toBe(false)
  })

  it('verifyLegacyLeaseSignature rejects a modern lease (signature covers epoch)', () => {
    const dir = tmpDir()
    const holder = createIdentity(dir)
    const modern = createHostLease('b'.repeat(32), holder as any, 1)
    // A modern lease passes verifyLease, not verifyLegacyLeaseSignature
    expect(() => verifyLease(modern)).not.toThrow()
    // Legacy verifier must fail because the signing bytes differ (epoch is included)
    expect(verifyLegacyLeaseSignature(modern as any)).toBe(false)
  })

  it('loadHostLease throws legacy_recovery_required for a valid legacy lease', () => {
    const dir = tmpDir()
    const { lease } = buildLegacyLease(dir)
    writeFileSync(join(dir, `host-${'a'.repeat(32)}.json`), JSON.stringify(lease))
    expect(() => loadHostLease(dir, 'a'.repeat(32))).toThrow('host_lease_legacy_recovery_required')
  })

  it('loadHostLease throws host_lease_invalid for a corrupted legacy lease', () => {
    const dir = tmpDir()
    const { lease } = buildLegacyLease(dir)
    const corrupt = { ...lease, term: 999 } // breaks legacy signature
    writeFileSync(join(dir, `host-${'a'.repeat(32)}.json`), JSON.stringify(corrupt))
    expect(() => loadHostLease(dir, 'a'.repeat(32))).toThrow('host_lease_invalid')
  })

  it('migrateLegacyHostLease re-signs with epoch and passes modern verifyLease', () => {
    const dir = tmpDir()
    const { lease, holder } = buildLegacyLease(dir)
    const migrated = migrateLegacyHostLease(lease, holder as any, 1)
    expect(() => verifyLease(migrated)).not.toThrow()
    expect(migrated.membershipEpoch).toBe(1)
  })

  it('migrateLegacyHostLease rejects a different holder', () => {
    const dir = tmpDir()
    const { lease } = buildLegacyLease(dir)
    const other = createIdentity(tmpDir())
    expect(() => migrateLegacyHostLease(lease, other as any, 1)).toThrow('host_not_holder')
  })

  it('migrateLegacyHostLease + saveHostLease allows loadHostLease to succeed', () => {
    const dir = tmpDir()
    const { lease, holder } = buildLegacyLease(dir)
    const migrated = migrateLegacyHostLease(lease, holder as any, 1)
    saveHostLease(dir, migrated)
    // After saving the migrated lease, loadHostLease should return it
    const loaded = loadHostLease(dir, 'a'.repeat(32))
    expect(loaded).toBeDefined()
    expect(loaded!.membershipEpoch).toBe(1)
    expect(loaded!.holderDeviceId).toBe(holder.deviceId)
  })
})
