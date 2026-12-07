import { mkdtempSync, writeFileSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createIdentity } from '../../../upstream/xmcl/packages/frees-craft/src/identity'
import { completeHandoff, createHostLease, createHandoffCertificate, createHandoffRelease, deleteHostLease, saveHostLease, loadHostAuthority, loadHostLease, updateCommittedSnapshot, verifyHostAuthorityProof, loadObservedHostAuthority } from '../../../upstream/xmcl/packages/frees-craft/src/host'
import { createRoom, signManifest, withoutSignature } from '../../../upstream/xmcl/packages/frees-craft/src/rooms/room'
import { createWorldSnapshot, listSnapshots, verifySnapshot } from '../../../upstream/xmcl/packages/frees-craft/src/world'
import { observeHostAuthority, persistAuthoritativeSnapshotHistory, verifyAuthoritativeSnapshot } from '../../../upstream/xmcl/packages/frees-craft/src/hostAuthority'
const temp = () => mkdtempSync(join(tmpdir(), 'frees-authority-'))
const identity = (name: string) => createIdentity(temp(), { gameName: name })

describe('persistent host authority', () => {
  it('rejects B replay after A → B → C, including after reload and a deleted active lease', () => {
    const a = identity('HostA'); const b = identity('HostB'); const c = identity('HostC')
    const dir = temp(); const leaseA = createHostLease('a'.repeat(32), a, 1)
    const certAB = createHandoffCertificate(leaseA, a, b, 'b'.repeat(64), 1)
    const releaseAB = createHandoffRelease(certAB, leaseA, a)
    const leaseB = completeHandoff(leaseA, certAB, b)
    saveHostLease(dir, leaseB, releaseAB)
    const certBC = createHandoffCertificate(leaseB, b, c, 'c'.repeat(64), 2)
    const releaseBC = createHandoffRelease(certBC, leaseB, b)
    const freshC = temp()
    const leaseC = completeHandoff(leaseB, certBC, c)
    saveHostLease(freshC, leaseC, releaseBC, { initialLease: leaseA, history: [releaseAB] })
    expect(loadHostAuthority(freshC, leaseB.roomId)?.highestActivatedTerm).toBe(3)
    deleteHostLease(dir, leaseB.roomId)
    expect(loadHostLease(dir, leaseB.roomId)).toBeUndefined()
    expect(loadHostAuthority(dir, leaseB.roomId)?.releasedTerm).toBe(2)
    expect(() => saveHostLease(dir, leaseB, releaseAB)).toThrow('host_term_released')
    expect(() => saveHostLease(dir, leaseA)).toThrow('host_term_released')
  })
  it('rejects replay during a crash between authority release and active lease removal', () => {
    const a = identity('HostA'); const dir = temp(); const lease = createHostLease('b'.repeat(32), a, 1)
    saveHostLease(dir, lease); deleteHostLease(dir, lease.roomId)
    writeFileSync(join(dir, `host-${lease.roomId}.json`), JSON.stringify(lease))
    expect(() => loadHostLease(dir, lease.roomId)).toThrow('host_term_released')
  })
  it('finishes a durably journaled commit after the active lease write was interrupted', () => {
    const a = identity('HostA'); const dir = temp(); const initial = createHostLease('d'.repeat(32), a, 1)
    saveHostLease(dir, initial)
    const committed = updateCommittedSnapshot(initial, a, 'd'.repeat(64), 1)
    saveHostLease(dir, committed)
    const file = join(dir, `host-${initial.roomId}.json`)
    // Recreate both boundaries of a crash after journal fsync and before active-file rename.
    writeFileSync(file, JSON.stringify(initial))
    expect(loadHostLease(dir, initial.roomId)).toEqual(committed)
    unlinkSync(file)
    expect(loadHostLease(dir, initial.roomId)).toEqual(committed)
    expect(() => saveHostLease(dir, initial)).toThrow('host_sequence_stale')
  })
  it('rejects snapshot rollback/fork and unsupported legacy high-term migration', () => {
    const a = identity('HostA'); const b = identity('HostB'); const dir = temp()
    const lease = createHostLease('c'.repeat(32), a, 1)
    const committed = updateCommittedSnapshot(lease, a, 'a'.repeat(64), 1)
    saveHostLease(dir, committed)
    expect(() => saveHostLease(dir, lease)).toThrow('host_sequence_stale')
    expect(() => saveHostLease(dir, updateCommittedSnapshot(lease, a, 'b'.repeat(64), 1))).toThrow('host_snapshot_fork')
    const next = completeHandoff(lease, createHandoffCertificate(lease, a, b, 'c'.repeat(64), 1), b)
    expect(() => saveHostLease(temp(), next)).toThrow('host_authority_history_required')
  })
})

describe('authoritative snapshot proof', () => {
  it('requires a committed authority proof and rejects a same-sequence fork', () => {
    const a = identity('HostA'); const room = createRoom(a, { name: 'Private' })
    const dir = temp(); const source = temp(); writeFileSync(join(source, 'level.dat'), 'world')
    const initial = createHostLease(room.roomId, a, room.revision)
    const created = createWorldSnapshot({ sourceDir: source, storeDir: dir, roomId: room.roomId, sequence: 1, packDigest: room.packDigest, host: a, hostTerm: 1, membershipEpoch: room.revision })
    const lease = updateCommittedSnapshot(initial, a, created.digest, 1)
    const options = { room, lease, snapshot: created.snapshot, proof: { initialLease: initial, history: [] } }
    expect(verifyAuthoritativeSnapshot(options)).toBe(created.digest)
    expect(() => verifyAuthoritativeSnapshot({ ...options, lease: undefined })).toThrow('world_authority_missing')
    const forged = createHostLease(room.roomId, identity('Impostor'), room.revision)
    expect(() => verifyHostAuthorityProof(room, forged, { initialLease: forged, history: [] })).toThrow('host_authority_root_invalid')
    expect(() => verifyAuthoritativeSnapshot({ ...options, minimumTerm: 2 })).toThrow('world_lease_stale')
    expect(() => verifyAuthoritativeSnapshot({ ...options, previous: { digest: 'f'.repeat(64), sequence: 1 } })).toThrow('world_snapshot_fork')
  })
  it('observes a fully committed handoff without installing a foreign active lease or allowing old writes', () => {
    const a = identity('HostA'); const b = identity('HostB'); const original = createRoom(a, { name: 'Private' })
    const room = signManifest({ ...withoutSignature(original), members: [...original.members, {
      deviceId: b.deviceId, publicKey: b.publicKey, gameName: b.gameName, offlineUuid: b.offlineUuid,
      role: 'member', canHost: true, canBackup: true,
    }] }, a)
    const source = temp(); writeFileSync(join(source, 'level.dat'), 'world')
    const initial = createHostLease(room.roomId, a, room.revision)
    const first = createWorldSnapshot({ sourceDir: source, storeDir: temp(), roomId: room.roomId, sequence: 1,
      packDigest: room.packDigest, host: a, hostTerm: 1, membershipEpoch: room.revision })
    const committed = updateCommittedSnapshot(initial, a, first.digest, 1)
    const certificate = createHandoffCertificate(committed, a, b, first.digest, 1)
    const release = createHandoffRelease(certificate, committed, a)
    const next = completeHandoff(committed, certificate, b)
    const dir = temp()
    const options = { room, lease: next, snapshot: first.snapshot, proof: { initialLease: initial, history: [release] } }
    observeHostAuthority(dir, options)
    expect(loadObservedHostAuthority(dir, room.roomId)?.highestObservedTerm).toBe(2)
    expect(loadHostLease(dir, room.roomId)).toBeUndefined()
    expect(() => saveHostLease(dir, committed)).toThrow('host_term_stale')
    expect(() => observeHostAuthority(dir, { ...options, lease: committed, proof: { initialLease: initial, history: [] } })).toThrow('world_lease_stale')
    expect(() => createHandoffCertificate(committed, a, b, 'f'.repeat(64), 1)).toThrow('host_sequence_stale')
  })
  it('supports signed consecutive catch-up and rejects a skipped parent', () => {
    const a = identity('HostA'); const room = createRoom(a, { name: 'Private' }); const source = temp(); const store = temp()
    writeFileSync(join(source, 'level.dat'), 'world')
    const initial = createHostLease(room.roomId, a, room.revision)
    const first = createWorldSnapshot({ sourceDir: source, storeDir: store, roomId: room.roomId, sequence: 1, packDigest: room.packDigest, host: a, hostTerm: 1, membershipEpoch: room.revision })
    const second = createWorldSnapshot({ sourceDir: source, storeDir: store, roomId: room.roomId, sequence: 2, parentDigest: first.digest, packDigest: room.packDigest, host: a, hostTerm: 1, membershipEpoch: room.revision })
    const lease = updateCommittedSnapshot(initial, a, second.digest, 2)
    const options = { room, lease, snapshot: second.snapshot, proof: { initialLease: initial, history: [] } }
    expect(() => verifyAuthoritativeSnapshot(options)).toThrow('world_history_missing')
    expect(verifyAuthoritativeSnapshot({ ...options, history: [first.snapshot] })).toBe(second.digest)
    const received = temp()
    persistAuthoritativeSnapshotHistory(received, { ...options, history: [first.snapshot] })
    expect(listSnapshots(received).map(entry => entry.sequence)).toEqual([2, 1])
    expect(() => verifySnapshot(received, first.snapshot, true)).toThrow('world_object_missing')
  })
})
