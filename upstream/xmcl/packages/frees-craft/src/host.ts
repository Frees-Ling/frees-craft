import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { signWithIdentity, verifyWithPublicKey, type IdentityFile } from './identity'
import { canonicalJson } from './rooms/room'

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
  if (!Number.isSafeInteger(finalSequence) || finalSequence <= lease.committedSequence) throw new Error('host_sequence_stale')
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
  if (!Number.isSafeInteger(finalSequence) || finalSequence <= lease.committedSequence) throw new Error('host_sequence_stale')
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
  if (release.previousLease.holderDeviceId !== certificate.fromDeviceId) throw new Error('host_release_invalid')
  if (release.previousLease.term !== certificate.previousTerm) throw new Error('host_release_invalid')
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
  if (!existsSync(file)) return undefined
  const lease = JSON.parse(readFileSync(file, 'utf8')) as SignedHostLease
  verifyLease(lease)
  return lease
}

export function saveHostLease(dir: string, lease: SignedHostLease) {
  verifyLease(lease)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const file = hostLeaseFile(dir, lease.roomId)
  const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`
  writeFileSync(temporary, `${JSON.stringify(lease, null, 2)}\n`, { mode: 0o600 })
  renameSync(temporary, file)
}

export function leaseSigningBytes(payload: HostLeasePayload): Buffer {
  return Buffer.from(`${hostLeaseDomain}\n${canonicalJson(payload)}`, 'utf8')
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
  if (certificate.fromDeviceId !== lease.holderDeviceId) throw new Error('host_handoff_from_mismatch')
  if (certificate.previousTerm !== lease.term) throw new Error('host_handoff_term_stale')
  if (certificate.nextTerm !== lease.term + 1) throw new Error('host_handoff_term_invalid')
  if (certificate.finalSequence <= lease.committedSequence) throw new Error('host_handoff_sequence_stale')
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
