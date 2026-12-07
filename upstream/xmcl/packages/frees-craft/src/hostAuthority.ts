import { persistObservedHostAuthority, verifyHostAuthorityProof, type HostAuthorityProof, type SignedHostLease } from './host'
import { type SignedRoomManifest } from './rooms/room'
import { persistSnapshotManifest, snapshotDigest, verifySnapshotManifest, type SignedWorldSnapshot } from './world'

/** Validate a complete consecutive signed chain; gaps must be fetched rather than trusted. */
export function verifyAuthoritativeSnapshot(options: {
  room: SignedRoomManifest
  lease?: SignedHostLease
  proof?: HostAuthorityProof
  snapshot: SignedWorldSnapshot
  previous?: { digest: string; sequence: number }
  history?: SignedWorldSnapshot[]
  minimumTerm?: number
}) {
  const { room, lease, proof, snapshot } = options
  if (!lease || !proof) throw new Error('world_authority_missing')
  verifyHostAuthorityProof(room, lease, proof)
  if (lease.term < (options.minimumTerm ?? 1)) throw new Error('world_lease_stale')
  verifySnapshotManifest(snapshot)
  if (snapshot.roomId !== room.roomId || snapshot.packDigest !== room.packDigest) throw new Error('world_pack_or_room_mismatch')
  const inherited = proof.history.at(-1)
  const inheritedCommit = inherited && snapshotDigest(snapshot) === inherited.certificate.finalSnapshotDigest
    && snapshot.sequence === inherited.certificate.finalSequence && snapshot.hostPublicKey === inherited.certificate.fromPublicKey
    && snapshot.hostTerm === inherited.certificate.previousTerm && snapshot.membershipEpoch === inherited.previousLease.membershipEpoch
  if (!inheritedCommit && (snapshot.hostPublicKey !== lease.holderPublicKey || snapshot.hostTerm !== lease.term
    || snapshot.membershipEpoch !== lease.membershipEpoch)) throw new Error('world_snapshot_authority_mismatch')
  const digest = snapshotDigest(snapshot)
  if (lease.committedSnapshotDigest !== digest || lease.committedSequence !== snapshot.sequence) throw new Error('world_snapshot_not_committed')
  let previous = options.previous
  const history = options.history ?? []
  if (history.length > 10000) throw new Error('world_history_too_large')
  for (const candidate of [...history, snapshot]) {
    verifySnapshotManifest(candidate)
    const candidateDigest = snapshotDigest(candidate)
    if (previous?.digest === candidateDigest && previous.sequence === candidate.sequence) continue
    if (candidate.roomId !== room.roomId || candidate.packDigest !== room.packDigest) throw new Error('world_pack_or_room_mismatch')
    if (previous) {
      if (candidate.sequence < previous.sequence) throw new Error('world_snapshot_rollback')
      if (candidate.sequence === previous.sequence) throw new Error('world_snapshot_fork')
      if (candidate.sequence !== previous.sequence + 1 || candidate.parentDigest !== previous.digest) throw new Error('world_history_missing')
    } else if (candidate.sequence !== 1 || candidate.parentDigest !== null) throw new Error('world_history_missing')
    const end = proof.history.find(entry => entry.certificate.previousTerm === candidate.hostTerm)
    if (end && (candidate.sequence > end.certificate.finalSequence || (candidate.sequence === end.certificate.finalSequence && candidateDigest !== end.certificate.finalSnapshotDigest))) throw new Error('world_snapshot_fork')
    const release = proof.history.find(entry => entry.certificate.nextTerm === candidate.hostTerm)
    const key = candidate.hostTerm === 1 ? proof.initialLease.holderPublicKey : release?.certificate.toPublicKey
    if ((release && candidate.sequence <= release.certificate.finalSequence) || !key || candidate.hostPublicKey !== key || !Number.isSafeInteger(candidate.membershipEpoch)
      || candidate.membershipEpoch! < 1 || candidate.membershipEpoch! > room.revision) throw new Error('world_snapshot_authority_mismatch')
    previous = { digest: candidateDigest, sequence: candidate.sequence }
  }
  return digest
}

/** Persist a verified remote authority without installing its lease as local write permission. */
export function observeHostAuthority(dir: string, options: Parameters<typeof verifyAuthoritativeSnapshot>[0]) {
  const digest = verifyAuthoritativeSnapshot(options)
  persistObservedHostAuthority(dir, { room: options.room, lease: options.lease!, proof: options.proof! })
  return digest
}

/** Save verified manifests, including intermediates whose objects are not needed for the current world. */
export function persistAuthoritativeSnapshotHistory(storeDir: string, options: Parameters<typeof verifyAuthoritativeSnapshot>[0]) {
  const digest = verifyAuthoritativeSnapshot(options)
  for (const snapshot of [...(options.history ?? []), options.snapshot]) persistSnapshotManifest(storeDir, snapshot)
  return digest
}
