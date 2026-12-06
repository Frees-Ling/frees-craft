import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createIdentity } from '../../../upstream/xmcl/packages/frees-craft/src/identity.ts'
import {
  assertWriteAuthority,
  completeHandoff,
  createHandoffCertificate,
  createHandoffProposal,
  createHandoffRelease,
  createHostLease,
  deleteHostLease,
  hasReleasedHostLease,
  decodeHandoffToken,
  encodeHandoffToken,
  loadHostLease,
  saveHostLease,
  signHandoffProposal,
  updateCommittedSnapshot,
  verifyHandoff,
  verifyHandoffProposal,
  verifyHandoffRelease,
  verifyLease,
  type HandoffCertificate,
  type HandoffProposal,
  type HandoffRelease,
} from '../../../upstream/xmcl/packages/frees-craft/src/host.ts'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'frees-host-'))
}

function ids() {
  return {
    a: createIdentity(tempDir(), { gameName: 'FreesHostA' }),
    b: createIdentity(tempDir(), { gameName: 'FreesHostB' }),
  }
}

describe('single-writer host lease and handoff', () => {
  it('allows only the holder of the current term to write', () => {
    const { a, b } = ids()
    const roomId = 'a'.repeat(32)
    let lease = createHostLease(roomId, a, 2)
    verifyLease(lease)
    assertWriteAuthority(lease, a.deviceId, lease.term)
    expect(() => assertWriteAuthority(lease, b.deviceId, lease.term)).toThrow('host_not_holder')
    expect(() => assertWriteAuthority(lease, a.deviceId, lease.term + 1)).toThrow('host_term_stale')

    lease = updateCommittedSnapshot(lease, a, 'c'.repeat(64), 1)
    expect(lease.committedSequence).toBe(1)
    expect(() => updateCommittedSnapshot(lease, a, 'd'.repeat(64), 1)).toThrow('host_sequence_stale')
  })

  it('hands off only with both signatures and a newer final snapshot', () => {
    const { a, b } = ids()
    const roomId = 'a'.repeat(32)
    let lease = createHostLease(roomId, a, 2)
    lease = updateCommittedSnapshot(lease, a, 'c'.repeat(64), 1)

    const certificate = createHandoffCertificate(lease, a, b, 'd'.repeat(64), 2)
    verifyHandoff(certificate)
    const next = completeHandoff(lease, certificate, b)
    expect(next.term).toBe(2)
    expect(next.holderDeviceId).toBe(b.deviceId)
    expect(next.committedSnapshotDigest).toBe('d'.repeat(64))
    expect(next.committedSequence).toBe(2)
    assertWriteAuthority(next, b.deviceId, next.term)
    expect(() => assertWriteAuthority(next, a.deviceId, next.term)).toThrow('host_not_holder')
    expect(() => completeHandoff(next, certificate, b)).toThrow()

    const tampered = JSON.parse(JSON.stringify(certificate))
    tampered.finalSnapshotDigest = 'e'.repeat(64)
    expect(() => verifyHandoff(tampered)).toThrow('host_handoff_from_signature_invalid')
  })

  it('rejects a handoff to a different device than the cert target', () => {
    const { a, b } = ids()
    const other = createIdentity(tempDir(), { gameName: 'FreesOther' })
    const lease = createHostLease('a'.repeat(32), a, 2)
    const certificate = createHandoffCertificate(lease, a, b, 'd'.repeat(64), 1)
    expect(() => completeHandoff(lease, certificate, other)).toThrow('host_handoff_target_mismatch')
  })

  it('persists and reloads a signed lease', () => {
    const { a } = ids()
    const dir = tempDir()
    const lease = updateCommittedSnapshot(createHostLease('a'.repeat(32), a, 1), a, 'c'.repeat(64), 1)
    saveHostLease(dir, lease)
    const loaded = loadHostLease(dir, lease.roomId)
    expect(loaded?.holderDeviceId).toBe(a.deviceId)
    expect(loaded?.committedSequence).toBe(1)
    expect(join(dir, `host-${lease.roomId}.json`)).toContain(lease.roomId)

    deleteHostLease(dir, lease.roomId)
    expect(loadHostLease(dir, lease.roomId)).toBeUndefined()
    expect(hasReleasedHostLease(dir, lease.roomId)).toBe(true)
  })

  it('exchanges a handoff through out-of-band proposal, certificate and release tokens', () => {
    const { a, b } = ids()
    const roomId = 'b'.repeat(32)
    const lease = updateCommittedSnapshot(createHostLease(roomId, a, 1), a, 'c'.repeat(64), 1)
    const proposal = createHandoffProposal(lease, a, b, 'd'.repeat(64), 2)
    verifyHandoffProposal(proposal)
    const proposalToken = encodeHandoffToken(proposal)
    expect(proposalToken.startsWith('fh1.')).toBe(true)

    const decoded = decodeHandoffToken<HandoffProposal>(proposalToken)
    const certificate = signHandoffProposal(decoded, b)
    verifyHandoff(certificate)
    const certificateToken = encodeHandoffToken(certificate)

    const release = createHandoffRelease(decodeHandoffToken<HandoffCertificate>(certificateToken), lease, a)
    verifyHandoffRelease(release)
    const releaseToken = encodeHandoffToken(release)
    const decodedRelease = decodeHandoffToken<HandoffRelease>(releaseToken)
    const next = completeHandoff(decodedRelease.previousLease, decodedRelease.certificate, b)
    expect(next.term).toBe(2)
    expect(next.holderDeviceId).toBe(b.deviceId)
    expect(next.committedSnapshotDigest).toBe('d'.repeat(64))

    const wrong = JSON.parse(JSON.stringify(decodedRelease)) as HandoffRelease
    wrong.releasedAt = new Date(0).toISOString()
    expect(() => verifyHandoffRelease(wrong)).toThrow('host_release_signature_invalid')
    expect(() => decodeHandoffToken(`fh1.${'A'.repeat(65 * 1024)}`)).toThrow('host_token_too_large')
  })
})
