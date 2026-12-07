import { createHash, randomBytes } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deviceIdFor, signWithIdentity, verifyWithPublicKey, type IdentityFile } from './identity'
import { canonicalJson, verifyRoomManifest, type SignedRoomManifest } from './rooms/room'

/**
 * Persistent, single-writer host lease (D5 core).
 *
 * Safety rules:
 * - A lease names exactly one holder for one term. Writes require the holder
 *   and term to match; a prepared handoff freezes the old term.
 * - A handoff requires the current holder's signature and the target's
 *   signature over the same final snapshot. Applying it increments the term.
 * - This is deliberately conservative: without a verified handoff certificate
 *   there is no automatic takeover. Crashes leave the old term in place.
 */

export const hostLeaseVersion = 1
export const hostLeaseDomain = 'frees-host-lease-v1'
export const handoffDomain = 'frees-host-handoff-v1'

export interface HostLeasePayload {
  schemaVersion: 1
  roomId: string
  term: number
  holderDeviceId: string
  holderPublicKey: string
  membershipEpoch: number
  committedSnapshotDigest: string | null
  committedSequence: number
  updatedAt: string
}

export interface SignedHostLease extends HostLeasePayload {
  signature: string
}

export interface HandoffPayload {
  schemaVersion: 1
  roomId: string
  fromDeviceId: string
  fromPublicKey: string
  toDeviceId: string
  toPublicKey: string
  previousTerm: number
  nextTerm: number
  finalSnapshotDigest: string
  finalSequence: number
  createdAt: string
}

export interface HandoffCertificate extends HandoffPayload {
  fromSignature: string
  toSignature: string
}

export function createHostLease(
  roomId: string,
  holder: IdentityFile,
  membershipEpoch: number,
  now = new Date(),
): SignedHostLease {
  if (!/^[a-f0-9]{32}$/.test(roomId)) throw new Error('host_room_invalid')
  if (!Number.isSafeInteger(membershipEpoch) || membershipEpoch < 1) throw new Error('host_epoch_invalid')
  const payload: HostLeasePayload = {
    schemaVersion: hostLeaseVersion,
    roomId,
    term: 1,
    holderDeviceId: holder.deviceId,
    holderPublicKey: holder.publicKey,
    membershipEpoch,
    committedSnapshotDigest: null,
    committedSequence: 0,
    updatedAt: now.toISOString(),
  }
  return signLease(payload, holder)
}

export function signLease(payload: HostLeasePayload, holder: IdentityFile): SignedHostLease {
  const signature = signWithIdentity(holder, leaseSigningBytes(payload))
  const lease: SignedHostLease = { ...payload, signature }
  verifyLease(lease)
  return lease
}

export function verifyLease(lease: SignedHostLease) {
  if (!lease || typeof lease !== 'object') throw new Error('host_lease_invalid')
  if (lease.schemaVersion !== hostLeaseVersion) throw new Error('host_lease_schema_unsupported')
  if (!/^[a-f0-9]{32}$/.test(lease.roomId)) throw new Error('host_room_invalid')
  if (!Number.isSafeInteger(lease.term) || lease.term < 1) throw new Error('host_term_invalid')
  if (typeof lease.holderDeviceId !== 'string' || !/^[a-f0-9]{64}$/.test(lease.holderDeviceId)) throw new Error('host_holder_invalid')
  if (typeof lease.holderPublicKey !== 'string' || lease.holderPublicKey.length === 0) throw new Error('host_key_invalid')
  if (deviceIdFor(lease.holderPublicKey) !== lease.holderDeviceId) throw new Error('host_holder_key_mismatch')
  if (!Number.isSafeInteger(lease.membershipEpoch) || lease.membershipEpoch < 1) throw new Error('host_epoch_invalid')
  if (lease.committedSnapshotDigest !== null && !/^[a-f0-9]{64}$/.test(lease.committedSnapshotDigest)) throw new Error('host_snapshot_invalid')
  if (!Number.isSafeInteger(lease.committedSequence) || lease.committedSequence < 0) throw new Error('host_sequence_invalid')
  if (!verifyWithPublicKey(lease.holderPublicKey, leaseSigningBytes(withoutLeaseSignature(lease)), lease.signature)) {
    throw new Error('host_lease_signature_invalid')
  }
}

export function assertWriteAuthority(lease: SignedHostLease, deviceId: string, term: number) {
  verifyLease(lease)
  if (lease.holderDeviceId !== deviceId) throw new Error('host_not_holder')
  if (lease.term !== term) throw new Error('host_term_stale')
}

export function updateCommittedSnapshot(
  lease: SignedHostLease,
  holder: IdentityFile,
  digest: string,
  sequence: number,
  now = new Date(),
): SignedHostLease {
  assertWriteAuthority(lease, holder.deviceId, lease.term)
  if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('host_snapshot_invalid')
  if (!Number.isSafeInteger(sequence) || sequence <= lease.committedSequence) throw new Error('host_sequence_stale')
  return signLease({
    ...withoutLeaseSignature(lease),
    committedSnapshotDigest: digest,
    committedSequence: sequence,
    updatedAt: now.toISOString(),
  }, holder)
}

export function assertHandoffSnapshot(lease: SignedHostLease, digest: string, sequence: number) {
  if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence < lease.committedSequence
    || (sequence === lease.committedSequence && digest !== lease.committedSnapshotDigest)) throw new Error('host_sequence_stale')
}

export function createHandoffCertificate(
  lease: SignedHostLease,
  from: IdentityFile,
  to: IdentityFile,
  finalSnapshotDigest: string,
  finalSequence: number,
  now = new Date(),
): HandoffCertificate {
  verifyLease(lease)
  if (lease.holderDeviceId !== from.deviceId) throw new Error('host_not_holder')
  if (!/^[a-f0-9]{64}$/.test(finalSnapshotDigest)) throw new Error('host_snapshot_invalid')
  assertHandoffSnapshot(lease, finalSnapshotDigest, finalSequence)
  const payload: HandoffPayload = {
    schemaVersion: 1,
    roomId: lease.roomId,
    fromDeviceId: from.deviceId,
    fromPublicKey: from.publicKey,
    toDeviceId: to.deviceId,
    toPublicKey: to.publicKey,
    previousTerm: lease.term,
    nextTerm: lease.term + 1,
    finalSnapshotDigest,
    finalSequence,
    createdAt: now.toISOString(),
  }
  return {
    ...payload,
    fromSignature: signWithIdentity(from, handoffSigningBytes(payload)),
    toSignature: signWithIdentity(to, handoffSigningBytes(payload)),
  }
}

export const handoffProposalDomain = 'frees-host-handoff-proposal-v1'
export const handoffReleaseDomain = 'frees-host-handoff-release-v1'

/** One-side-signed handoff offer, exchanged out of band with the target device. */
export interface HandoffProposal extends HandoffPayload {
  lease: SignedHostLease
  fromSignature: string
}

export interface HandoffRelease {
  schemaVersion: 1
  certificate: HandoffCertificate
  previousLease: SignedHostLease
  releasedAt: string
  signature: string
}

export function createHandoffProposal(
  lease: SignedHostLease,
  from: IdentityFile,
  to: { deviceId: string; publicKey: string },
  finalSnapshotDigest: string,
  finalSequence: number,
  now = new Date(),
): HandoffProposal {
  verifyLease(lease)
  if (lease.holderDeviceId !== from.deviceId) throw new Error('host_not_holder')
  if (!/^[a-f0-9]{64}$/.test(to.deviceId) || !to.publicKey) throw new Error('host_handoff_target_invalid')
  if (!/^[a-f0-9]{64}$/.test(finalSnapshotDigest)) throw new Error('host_snapshot_invalid')
  assertHandoffSnapshot(lease, finalSnapshotDigest, finalSequence)
  const payload: HandoffPayload = {
    schemaVersion: 1,
    roomId: lease.roomId,
    fromDeviceId: from.deviceId,
    fromPublicKey: from.publicKey,
    toDeviceId: to.deviceId,
    toPublicKey: to.publicKey,
    previousTerm: lease.term,
    nextTerm: lease.term + 1,
    finalSnapshotDigest,
    finalSequence,
    createdAt: now.toISOString(),
  }
  return {
    ...payload,
    lease,
    fromSignature: signWithIdentity(from, handoffSigningBytes(payload)),
  }
}

export function payloadOfProposal(proposal: HandoffProposal): HandoffPayload {
  const { lease: _lease, fromSignature: _signature, ...payload } = proposal
  return payload
}

export function verifyHandoffProposal(proposal: HandoffProposal) {
  if (!proposal || typeof proposal !== 'object') throw new Error('host_handoff_invalid')
  const payload = payloadOfProposal(proposal)
  verifyHandoffPayload(payload)
  verifyLease(proposal.lease)
  if (proposal.lease.roomId !== payload.roomId) throw new Error('host_handoff_room_mismatch')
  if (proposal.lease.holderPublicKey !== payload.fromPublicKey) throw new Error('host_handoff_from_mismatch')
  if (proposal.lease.holderDeviceId !== payload.fromDeviceId) throw new Error('host_handoff_from_mismatch')
  if (proposal.lease.term !== payload.previousTerm) throw new Error('host_handoff_term_stale')
  if (!verifyWithPublicKey(payload.fromPublicKey, handoffSigningBytes(payload), proposal.fromSignature)) {
    throw new Error('host_handoff_from_signature_invalid')
  }
}

export function signHandoffProposal(proposal: HandoffProposal, target: IdentityFile): HandoffCertificate {
  verifyHandoffProposal(proposal)
  if (proposal.toDeviceId !== target.deviceId || proposal.toPublicKey !== target.publicKey) {
    throw new Error('host_handoff_target_mismatch')
  }
  const payload = payloadOfProposal(proposal)
  return {
    ...payload,
    fromSignature: proposal.fromSignature,
    toSignature: signWithIdentity(target, handoffSigningBytes(payload)),
  }
}

export function createHandoffRelease(
  certificate: HandoffCertificate,
  previousLease: SignedHostLease,
  from: IdentityFile,
  now = new Date(),
): HandoffRelease {
  verifyHandoff(certificate)
  verifyLease(previousLease)
  if (certificate.fromDeviceId !== from.deviceId || certificate.fromPublicKey !== from.publicKey) {
    throw new Error('host_handoff_from_mismatch')
  }
  if (previousLease.roomId !== certificate.roomId || previousLease.holderDeviceId !== certificate.fromDeviceId) {
    throw new Error('host_handoff_lease_mismatch')
  }
  if (previousLease.term !== certificate.previousTerm) throw new Error('host_handoff_term_stale')
  const releasedAt = now.toISOString()
  return {
    schemaVersion: 1,
    certificate,
    previousLease,
    releasedAt,
    signature: signWithIdentity(from, handoffReleaseBytes(releasePayload(certificate, previousLease, releasedAt))),
  }
}

export function verifyHandoffRelease(release: HandoffRelease) {
  if (!release || typeof release !== 'object' || release.schemaVersion !== 1) throw new Error('host_release_invalid')
  verifyHandoff(release.certificate)
  verifyLease(release.previousLease)
  if (typeof release.releasedAt !== 'string' || Number.isNaN(Date.parse(release.releasedAt))) throw new Error('host_release_invalid')
  const certificate = release.certificate
  if (release.previousLease.roomId !== certificate.roomId) throw new Error('host_release_invalid')
  if (release.previousLease.holderPublicKey !== certificate.fromPublicKey) throw new Error('host_release_invalid')
  if (release.previousLease.holderDeviceId !== certificate.fromDeviceId) throw new Error('host_release_invalid')
  if (release.previousLease.term !== certificate.previousTerm) throw new Error('host_release_invalid')
  assertHandoffSnapshot(release.previousLease, certificate.finalSnapshotDigest, certificate.finalSequence)
  if (!verifyWithPublicKey(
    certificate.fromPublicKey,
    handoffReleaseBytes(releasePayload(certificate, release.previousLease, release.releasedAt)),
    release.signature,
  )) {
    throw new Error('host_release_signature_invalid')
  }
}

function releasePayload(certificate: HandoffCertificate, previousLease: SignedHostLease, releasedAt: string) {
  return {
    roomId: certificate.roomId,
    certificateHash: createHash('sha256')
      .update(canonicalJson(certificate))
      .digest('hex'),
    leaseHash: createHash('sha256')
      .update(canonicalJson(previousLease))
      .digest('hex'),
    previousTerm: certificate.previousTerm,
    nextTerm: certificate.nextTerm,
    finalSnapshotDigest: certificate.finalSnapshotDigest,
    finalSequence: certificate.finalSequence,
    releasedAt,
  }
}

export function handoffReleaseBytes(payload: ReturnType<typeof releasePayload>) {
  return Buffer.from(`${handoffReleaseDomain}\n${canonicalJson(payload)}`, 'utf8')
}

export function deleteHostLease(dir: string, roomId: string) {
  const file = hostLeaseFile(dir, roomId)
  if (existsSync(file)) {
    const lease = loadHostLease(dir, roomId)
    if (!lease) throw new Error('host_authority_missing')
    if (!loadHostAuthority(dir, roomId)) saveHostLease(dir, lease)
    const authority = loadHostAuthority(dir, roomId)!
    persistAuthority(dir, { ...authority, releasedTerm: lease.term })
    const tombstone = `${file}.released.json`
    writeFileSync(tombstone, `${JSON.stringify({ roomId, releasedAt: new Date().toISOString() })}\n`, { mode: 0o600 })
    unlinkSync(file)
  }
}

/**
 * A released lease must never be re-created by an "initial claim". The room
 * has already had an authoritative host; returning requires a fresh handoff
 * certificate (or explicit manual recovery).
 */
export function hasReleasedHostLease(dir: string, roomId: string) {
  return existsSync(`${hostLeaseFile(dir, roomId)}.released.json`)
}

export function encodeHandoffToken(value: HandoffProposal | HandoffCertificate | HandoffRelease) {
  const body = Buffer.from(JSON.stringify(value), 'utf8').toString('base64url')
  return `fh1.${body}`
}

export function decodeHandoffToken<T = HandoffProposal | HandoffCertificate | HandoffRelease>(token: string): T {
  const trimmed = token.trim()
  if (!trimmed.startsWith('fh1.')) throw new Error('host_token_invalid')
  const body = trimmed.slice(4)
  if (body.length > 64 * 1024) throw new Error('host_token_too_large')
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T
  } catch {
    throw new Error('host_token_invalid')
  }
}

export function verifyHandoffPayload(payload: HandoffPayload) {
  if (!payload || typeof payload !== 'object') throw new Error('host_handoff_invalid')
  if (payload.schemaVersion !== 1) throw new Error('host_handoff_schema_unsupported')
  if (!/^[a-f0-9]{32}$/.test(payload.roomId)) throw new Error('host_room_invalid')
  if (typeof payload.fromDeviceId !== 'string' || !/^[a-f0-9]{64}$/.test(payload.fromDeviceId)) throw new Error('host_handoff_from_invalid')
  if (typeof payload.toDeviceId !== 'string' || !/^[a-f0-9]{64}$/.test(payload.toDeviceId)) throw new Error('host_handoff_to_invalid')
  if (!/^[a-f0-9]{64}$/.test(payload.finalSnapshotDigest)) throw new Error('host_snapshot_invalid')
  if (!Number.isSafeInteger(payload.previousTerm) || !Number.isSafeInteger(payload.nextTerm)) throw new Error('host_term_invalid')
  if (payload.nextTerm !== payload.previousTerm + 1) throw new Error('host_handoff_term_invalid')
  if (!Number.isSafeInteger(payload.finalSequence) || payload.finalSequence < 1) throw new Error('host_sequence_invalid')
}

export function verifyHandoff(certificate: HandoffCertificate) {
  if (!certificate || typeof certificate !== 'object') throw new Error('host_handoff_invalid')
  if (certificate.schemaVersion !== 1) throw new Error('host_handoff_schema_unsupported')
  if (!/^[a-f0-9]{32}$/.test(certificate.roomId)) throw new Error('host_room_invalid')
  if (typeof certificate.fromDeviceId !== 'string' || !/^[a-f0-9]{64}$/.test(certificate.fromDeviceId)) throw new Error('host_handoff_from_invalid')
  if (typeof certificate.toDeviceId !== 'string' || !/^[a-f0-9]{64}$/.test(certificate.toDeviceId)) throw new Error('host_handoff_to_invalid')
  if (!/^[a-f0-9]{64}$/.test(certificate.finalSnapshotDigest)) throw new Error('host_snapshot_invalid')
  if (!Number.isSafeInteger(certificate.previousTerm) || !Number.isSafeInteger(certificate.nextTerm)) throw new Error('host_term_invalid')
  if (certificate.nextTerm !== certificate.previousTerm + 1) throw new Error('host_handoff_term_invalid')
  if (!Number.isSafeInteger(certificate.finalSequence) || certificate.finalSequence < 1) throw new Error('host_sequence_invalid')
  if (certificate.previousTerm < 1 || deviceIdFor(certificate.fromPublicKey) !== certificate.fromDeviceId || deviceIdFor(certificate.toPublicKey) !== certificate.toDeviceId) throw new Error('host_handoff_identity_invalid')
  const bytes = handoffSigningBytes(withoutHandoffSignatures(certificate))
  if (!verifyWithPublicKey(certificate.fromPublicKey, bytes, certificate.fromSignature)) throw new Error('host_handoff_from_signature_invalid')
  if (!verifyWithPublicKey(certificate.toPublicKey, bytes, certificate.toSignature)) throw new Error('host_handoff_to_signature_invalid')
}

export function hostLeaseFile(dir: string, roomId: string) {
  if (!/^[a-f0-9]{32}$/.test(roomId)) throw new Error('host_room_invalid')
  return join(dir, `host-${roomId}.json`)
}

export function loadHostLease(dir: string, roomId: string): SignedHostLease | undefined {
  const file = hostLeaseFile(dir, roomId)
  const authority = loadHostAuthority(dir, roomId)
  const observed = loadObservedHostAuthority(dir, roomId)
  let lease = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as SignedHostLease : undefined
  if (lease && typeof lease.membershipEpoch !== 'number') {
    // Legacy pre-epoch lease. The stored signature covers the payload WITHOUT
    // membershipEpoch, so no field may be filled in here: any mutation would
    // invalidate the signature. Distinguish a genuine legacy lease (legacy
    // signature verifies) from corruption, then fail closed. Migration is a
    // separate explicit holder-side operation (migrateLegacyHostLease).
    if (!verifyLegacyLeaseSignature(lease)) throw new Error('host_lease_invalid')
    throw new Error('host_lease_legacy_recovery_required')
  }
  if (lease) verifyLease(lease)
  const pending = authority?.activeLease
  if (pending && pending.term > authority!.releasedTerm && (!observed || pending.term >= observed.lease.term)
    && (!lease || lease.term < pending.term || (lease.term === pending.term && lease.holderDeviceId === pending.holderDeviceId
      && lease.committedSequence < pending.committedSequence))) {
    // Complete only the exact signed commit already durably recorded before the crash.
    writeHostJson(file, pending)
    lease = pending
  }
  if (!lease) return undefined
  if (observed && lease.term < observed.lease.term) throw new Error('host_term_stale')
  if (observed && lease.term === observed.lease.term && (lease.holderDeviceId !== observed.lease.holderDeviceId
    || lease.committedSequence < observed.lease.committedSequence
    || (lease.committedSequence === observed.lease.committedSequence && lease.committedSnapshotDigest !== observed.lease.committedSnapshotDigest))) throw new Error('host_authority_recovery_required')
  if (!authority && (lease.term > 1 || hasReleasedHostLease(dir, roomId))) throw new Error('host_authority_recovery_required')
  if (authority && (lease.term < authority.highestActivatedTerm || lease.term <= authority.releasedTerm)) throw new Error('host_term_released')
  if (authority && (lease.term !== authority.highestActivatedTerm || lease.holderDeviceId !== authority.holderDeviceId
    || lease.committedSequence !== authority.committedSequence || lease.committedSnapshotDigest !== authority.committedSnapshotDigest)) throw new Error('host_authority_recovery_required')
  return lease
}

/** Journal is committed before the active lease: a crash can deny writes, never revive an old term. */
export interface HostAuthorityRecord {
  schemaVersion: 1
  roomId: string
  highestObservedTerm: number
  highestActivatedTerm: number
  holderDeviceId: string
  releasedTerm: number
  committedSnapshotDigest: string | null
  committedSequence: number
  membershipEpoch: number
  consumedHandoffs: string[]
  initialLease: SignedHostLease
  activeLease?: SignedHostLease
  history: HandoffRelease[]
}

export function loadHostAuthority(dir: string, roomId: string): HostAuthorityRecord | undefined {
  const file = `${hostLeaseFile(dir, roomId)}.authority.json`
  if (!existsSync(file)) return undefined
  const value = JSON.parse(readFileSync(file, 'utf8')) as HostAuthorityRecord
  if (value.schemaVersion !== 1 || value.roomId !== roomId || !Number.isSafeInteger(value.highestActivatedTerm)
    || value.highestActivatedTerm < 1 || !Number.isSafeInteger(value.highestObservedTerm) || !Number.isSafeInteger(value.committedSequence)
    || !Number.isSafeInteger(value.membershipEpoch) || value.membershipEpoch < 1 || !Number.isSafeInteger(value.releasedTerm)
    || value.releasedTerm < 0 || !Array.isArray(value.history) || !Array.isArray(value.consumedHandoffs)) throw new Error('host_authority_invalid')
  verifyLease(value.initialLease)
  if (value.initialLease.term !== 1 || value.initialLease.roomId !== roomId) throw new Error('host_authority_invalid')
  let term = 1
  let holder = value.initialLease.holderDeviceId
  let key = value.initialLease.holderPublicKey
  let sequence = value.initialLease.committedSequence
  for (const release of value.history) {
    verifyHandoffRelease(release)
    const cert = release.certificate
    if (cert.roomId !== roomId || cert.previousTerm !== term || cert.fromDeviceId !== holder || cert.fromPublicKey !== key
      || release.previousLease.holderPublicKey !== key || release.previousLease.committedSequence < sequence
      || (cert.finalSequence < release.previousLease.committedSequence || (cert.finalSequence === release.previousLease.committedSequence && cert.finalSnapshotDigest !== release.previousLease.committedSnapshotDigest)) || !value.consumedHandoffs.includes(handoffCertificateDigest(cert))) throw new Error('host_authority_invalid')
    term = cert.nextTerm; holder = cert.toDeviceId; key = cert.toPublicKey; sequence = cert.finalSequence
  }
  if (value.highestActivatedTerm !== term || value.highestObservedTerm < term || value.holderDeviceId !== holder
    || value.releasedTerm > term || value.committedSequence < sequence) throw new Error('host_authority_invalid')
  if (value.activeLease) {
    verifyLease(value.activeLease)
    if (value.activeLease.roomId !== roomId || value.activeLease.term !== term || value.activeLease.holderDeviceId !== holder
      || value.activeLease.holderPublicKey !== key || value.activeLease.committedSequence !== value.committedSequence
      || value.activeLease.committedSnapshotDigest !== value.committedSnapshotDigest) throw new Error('host_authority_invalid')
  }
  return value
}

function writeHostJson(file: string, value: unknown) {
  const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`
  const fd = openSync(temporary, 'wx', 0o600)
  try { writeFileSync(fd, `${JSON.stringify(value, null, 2)}\n`); fsyncSync(fd) } finally { closeSync(fd) }
  renameSync(temporary, file)
  const parent = openSync(join(file, '..'), 'r')
  try { fsyncSync(parent) } finally { closeSync(parent) }
}

function persistAuthority(dir: string, authority: HostAuthorityRecord) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  writeHostJson(`${hostLeaseFile(dir, authority.roomId)}.authority.json`, authority)
}

export function handoffCertificateDigest(certificate: HandoffCertificate) {
  return createHash('sha256').update(canonicalJson(certificate)).digest('hex')
}

export function saveHostLease(dir: string, lease: SignedHostLease, release?: HandoffRelease,
  ancestry?: Pick<HostAuthorityRecord, 'initialLease' | 'history'>) {
  verifyLease(lease)
  const observed = loadObservedHostAuthority(dir, lease.roomId)
  if (observed && lease.term < observed.lease.term) throw new Error('host_term_stale')
  if (observed && lease.term === observed.lease.term && (lease.holderDeviceId !== observed.lease.holderDeviceId
    || lease.committedSequence < observed.lease.committedSequence
    || (lease.committedSequence === observed.lease.committedSequence && lease.committedSnapshotDigest !== observed.lease.committedSnapshotDigest))) throw new Error('host_authority_recovery_required')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  let existing = loadHostAuthority(dir, lease.roomId)
  if (ancestry) {
    const initial = ancestry.initialLease
    verifyLease(initial)
    if (initial.term !== 1 || initial.roomId !== lease.roomId || ancestry.history.length > 10000) throw new Error('host_authority_chain_invalid')
    let term = 1; let holder = initial.holderDeviceId; let key = initial.holderPublicKey; let sequence = initial.committedSequence
    const consumed: string[] = []
    for (const entry of ancestry.history) {
      verifyHandoffRelease(entry)
      const certificate = entry.certificate
      if (certificate.roomId !== lease.roomId || certificate.previousTerm !== term || certificate.fromDeviceId !== holder
        || certificate.fromPublicKey !== key || entry.previousLease.holderPublicKey !== key
        || entry.previousLease.committedSequence < sequence || (certificate.finalSequence < entry.previousLease.committedSequence || (certificate.finalSequence === entry.previousLease.committedSequence && certificate.finalSnapshotDigest !== entry.previousLease.committedSnapshotDigest))) throw new Error('host_authority_chain_invalid')
      term = certificate.nextTerm; holder = certificate.toDeviceId; key = certificate.toPublicKey; sequence = certificate.finalSequence
      consumed.push(handoffCertificateDigest(certificate))
    }
    if (existing && (initial.holderPublicKey !== existing.initialLease.holderPublicKey || term < existing.highestActivatedTerm
      || existing.consumedHandoffs.some((digest, index) => consumed[index] !== digest))) throw new Error('host_authority_chain_invalid')
    if (!existing || term > existing.highestActivatedTerm) {
      existing = { schemaVersion: 1, roomId: lease.roomId, initialLease: initial, history: ancestry.history,
        consumedHandoffs: consumed, highestObservedTerm: term, highestActivatedTerm: term, holderDeviceId: holder,
        releasedTerm: existing?.releasedTerm ?? 0, committedSequence: sequence,
        committedSnapshotDigest: ancestry.history.at(-1)?.certificate.finalSnapshotDigest ?? initial.committedSnapshotDigest,
        membershipEpoch: ancestry.history.at(-1)?.previousLease.membershipEpoch ?? initial.membershipEpoch }
    }
  }
  let authority: HostAuthorityRecord
  if (!existing) {
    // Legacy higher terms and timestamp-only release markers cannot establish lineage.
    if (hasReleasedHostLease(dir, lease.roomId)) throw new Error('host_authority_recovery_required')
    if (lease.term !== 1 && !release) throw new Error('host_authority_history_required')
    const initial = release?.previousLease ?? lease
    if (initial.term !== 1) throw new Error('host_authority_history_required')
    authority = { schemaVersion: 1, roomId: lease.roomId, highestObservedTerm: 1, highestActivatedTerm: 1,
      holderDeviceId: initial.holderDeviceId, releasedTerm: 0, committedSnapshotDigest: initial.committedSnapshotDigest,
      committedSequence: initial.committedSequence, membershipEpoch: initial.membershipEpoch,
      consumedHandoffs: [], initialLease: initial, history: [] }
  } else authority = existing
  if (lease.term < authority.highestActivatedTerm || lease.term <= authority.releasedTerm) throw new Error('host_term_released')
  if (lease.term > authority.highestActivatedTerm) {
    if (!release) throw new Error('host_authority_history_required')
    verifyHandoffRelease(release)
    const certificate = release.certificate
    const digest = handoffCertificateDigest(certificate)
    if (authority.consumedHandoffs.includes(digest)) throw new Error('host_handoff_consumed')
    const previousKey = authority.history.at(-1)?.certificate.toPublicKey ?? authority.initialLease.holderPublicKey
    if (certificate.fromPublicKey !== previousKey || release.previousLease.holderPublicKey !== previousKey
      || release.previousLease.committedSequence < authority.committedSequence || (certificate.finalSequence < authority.committedSequence || (certificate.finalSequence === authority.committedSequence && certificate.finalSnapshotDigest !== authority.committedSnapshotDigest))
      || certificate.roomId !== lease.roomId || certificate.previousTerm !== authority.highestActivatedTerm
      || certificate.fromDeviceId !== authority.holderDeviceId || certificate.nextTerm !== lease.term
      || certificate.toDeviceId !== lease.holderDeviceId || certificate.toPublicKey !== lease.holderPublicKey
      || certificate.finalSequence !== lease.committedSequence || certificate.finalSnapshotDigest !== lease.committedSnapshotDigest
      || lease.membershipEpoch !== release.previousLease.membershipEpoch) throw new Error('host_authority_chain_invalid')
    authority = { ...authority, history: [...authority.history, release], consumedHandoffs: [...authority.consumedHandoffs, digest] }
  } else {
    if (release && authority.consumedHandoffs.includes(handoffCertificateDigest(release.certificate))) throw new Error('host_handoff_consumed')
    if (lease.holderDeviceId !== authority.holderDeviceId) throw new Error('host_authority_holder_conflict')
    if (lease.committedSequence < authority.committedSequence) throw new Error('host_sequence_stale')
    if (lease.committedSequence === authority.committedSequence && lease.committedSnapshotDigest !== authority.committedSnapshotDigest) throw new Error('host_snapshot_fork')
  }
  authority = { ...authority, activeLease: lease, highestObservedTerm: Math.max(authority.highestObservedTerm, lease.term), highestActivatedTerm: lease.term,
    holderDeviceId: lease.holderDeviceId, committedSnapshotDigest: lease.committedSnapshotDigest,
    committedSequence: lease.committedSequence, membershipEpoch: lease.membershipEpoch }
  persistAuthority(dir, authority)
  writeHostJson(hostLeaseFile(dir, lease.roomId), lease)
}

export function leaseSigningBytes(payload: HostLeasePayload): Buffer {
  return Buffer.from(`${hostLeaseDomain}\n${canonicalJson(payload)}`, 'utf8')
}

/** Verify a lease whose payload was signed before membershipEpoch was added. */
export function verifyLegacyLeaseSignature(lease: SignedHostLease & { membershipEpoch?: unknown }): boolean {
  if (typeof lease.holderPublicKey !== 'string' || lease.holderPublicKey.length === 0) return false
  const { signature: _sig, membershipEpoch: _epoch, ...legacyPayload } = lease as any
  try {
    return verifyWithPublicKey(lease.holderPublicKey, Buffer.from(`${hostLeaseDomain}\n${canonicalJson(legacyPayload)}`, 'utf8'), lease.signature)
  } catch {
    return false
  }
}

/**
 * Migrate a legacy pre-epoch lease on the holder device (private key required).
 * Returns the signed current-format lease; the caller must persist it atomically.
 */
export function migrateLegacyHostLease(lease: SignedHostLease & { membershipEpoch?: unknown }, holder: IdentityFile, membershipEpoch: number): SignedHostLease {
  if (typeof (lease as any).membershipEpoch === 'number') return lease as SignedHostLease
  if (!verifyLegacyLeaseSignature(lease as any)) throw new Error('host_lease_invalid')
  if (holder.deviceId !== lease.holderDeviceId) throw new Error('host_not_holder')
  if (!Number.isSafeInteger(membershipEpoch) || membershipEpoch < 1) throw new Error('host_epoch_invalid')
  const { signature: _sig, membershipEpoch: _epoch, ...rest } = lease as any
  return signLease({ ...rest, membershipEpoch }, holder)
}

export function handoffSigningBytes(payload: HandoffPayload): Buffer {
  return Buffer.from(`${handoffDomain}\n${canonicalJson(payload)}`, 'utf8')
}

export function withoutLeaseSignature(lease: SignedHostLease): HostLeasePayload {
  const { signature: _signature, ...payload } = lease
  return payload
}

export function withoutHandoffSignatures(certificate: HandoffCertificate): HandoffPayload {
  const { fromSignature: _from, toSignature: _to, ...payload } = certificate
  return payload
}

/** Complete a handoff after the target signs the new lease. */
export function completeHandoff(
  lease: SignedHostLease,
  certificate: HandoffCertificate,
  target: IdentityFile,
  now = new Date(),
): SignedHostLease {
  verifyLease(lease)
  verifyHandoff(certificate)
  if (certificate.roomId !== lease.roomId) throw new Error('host_handoff_room_mismatch')
  if (certificate.fromDeviceId !== lease.holderDeviceId || certificate.fromPublicKey !== lease.holderPublicKey) throw new Error('host_handoff_from_mismatch')
  if (certificate.previousTerm !== lease.term) throw new Error('host_handoff_term_stale')
  if (certificate.nextTerm !== lease.term + 1) throw new Error('host_handoff_term_invalid')
  assertHandoffSnapshot(lease, certificate.finalSnapshotDigest, certificate.finalSequence)
  if (certificate.toDeviceId !== target.deviceId || certificate.toPublicKey !== target.publicKey) {
    throw new Error('host_handoff_target_mismatch')
  }
  return signLease({
    schemaVersion: 1,
    roomId: lease.roomId,
    term: certificate.nextTerm,
    holderDeviceId: target.deviceId,
    holderPublicKey: target.publicKey,
    membershipEpoch: lease.membershipEpoch,
    committedSnapshotDigest: certificate.finalSnapshotDigest,
    committedSequence: certificate.finalSequence,
    updatedAt: now.toISOString(),
  }, target)
}

export type HostAuthorityProof = Pick<HostAuthorityRecord, 'initialLease' | 'history'>

/** A holder's self-signature is not an authority proof: walk releases from the room owner. */
export function verifyHostAuthorityProof(room: SignedRoomManifest, lease: SignedHostLease, proof: HostAuthorityProof) {
  verifyRoomManifest(room)
  verifyLease(lease)
  if (!proof?.initialLease || !Array.isArray(proof.history) || proof.history.length > 10000) throw new Error('host_authority_history_required')
  let previous = proof.initialLease
  verifyLease(previous)
  if (previous.roomId !== room.roomId || previous.term !== 1 || previous.holderPublicKey !== room.ownerPublicKey) throw new Error('host_authority_root_invalid')
  let holderKey = previous.holderPublicKey
  let holderId = previous.holderDeviceId
  let term = 1
  let sequence = previous.committedSequence
  for (const release of proof.history) {
    verifyHandoffRelease(release)
    const certificate = release.certificate
    if (certificate.roomId !== room.roomId || certificate.previousTerm !== term || certificate.fromDeviceId !== holderId
      || certificate.fromPublicKey !== holderKey || release.previousLease.holderPublicKey !== holderKey
      || release.previousLease.committedSequence < sequence || (certificate.finalSequence < release.previousLease.committedSequence || (certificate.finalSequence === release.previousLease.committedSequence && certificate.finalSnapshotDigest !== release.previousLease.committedSnapshotDigest))) throw new Error('host_authority_chain_invalid')
    term = certificate.nextTerm
    holderId = certificate.toDeviceId
    holderKey = certificate.toPublicKey
    sequence = certificate.finalSequence
  }
  if (lease.roomId !== room.roomId || lease.term !== term || lease.holderDeviceId !== holderId || lease.holderPublicKey !== holderKey
    || lease.committedSequence < sequence) throw new Error('host_authority_chain_invalid')
  if (lease.membershipEpoch > room.revision) throw new Error('host_membership_epoch_invalid')
  const member = room.members.find(member => member.deviceId === holderId && member.publicKey === holderKey)
  if (!member?.canHost || room.revokedDeviceIds.includes(holderId)) throw new Error('world_host_not_authorized')
}


export interface ObservedHostAuthority {
  highestObservedTerm: number
  room: SignedRoomManifest
  lease: SignedHostLease
  proof: HostAuthorityProof
}

export function loadObservedHostAuthority(dir: string, roomId: string): ObservedHostAuthority | undefined {
  const file = `${hostLeaseFile(dir, roomId)}.observed.json`
  if (!existsSync(file)) return undefined
  const observed = JSON.parse(readFileSync(file, 'utf8')) as ObservedHostAuthority
  if (observed.room?.roomId !== roomId) throw new Error('host_authority_invalid')
  verifyHostAuthorityProof(observed.room, observed.lease, observed.proof)
  if (observed.highestObservedTerm !== observed.lease.term) throw new Error('host_authority_invalid')
  return observed
}

/** Called only after the receive gate verifies the snapshot; never creates an active lease. */
export function persistObservedHostAuthority(dir: string, observation: Omit<ObservedHostAuthority, 'highestObservedTerm'>) {
  verifyHostAuthorityProof(observation.room, observation.lease, observation.proof)
  const roomId = observation.room.roomId
  const previous = loadObservedHostAuthority(dir, roomId)
  const local = loadHostAuthority(dir, roomId)
  if (previous && observation.room.revision < previous.room.revision) throw new Error('host_membership_epoch_stale')
  for (const known of [previous && { lease: previous.lease, proof: previous.proof }, local && {
    lease: { term: local.highestActivatedTerm, committedSequence: local.committedSequence, committedSnapshotDigest: local.committedSnapshotDigest },
    proof: { initialLease: local.initialLease, history: local.history },
  }]) {
    if (!known) continue
    if (observation.lease.term < known.lease.term) throw new Error('world_lease_stale')
    if (observation.lease.committedSequence < known.lease.committedSequence) throw new Error('world_snapshot_rollback')
    if (observation.lease.committedSequence === known.lease.committedSequence
      && observation.lease.committedSnapshotDigest !== known.lease.committedSnapshotDigest) throw new Error('world_snapshot_fork')
    if (observation.proof.initialLease.holderPublicKey !== known.proof.initialLease.holderPublicKey
      || known.proof.history.some((release, index) => !observation.proof.history[index]
        || handoffCertificateDigest(release.certificate) !== handoffCertificateDigest(observation.proof.history[index].certificate))) throw new Error('host_authority_chain_invalid')
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  writeHostJson(`${hostLeaseFile(dir, roomId)}.observed.json`, { ...observation, highestObservedTerm: observation.lease.term })
}
