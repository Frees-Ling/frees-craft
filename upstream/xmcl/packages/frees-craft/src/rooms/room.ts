import { createHash, randomBytes } from 'node:crypto'
import {
  deviceIdFor,
  gameNamePattern,
  signWithIdentity,
  verifyWithPublicKey,
  type IdentityFile,
  type PublicIdentity,
} from '../identity'

/**
 * Owner-signed room manifest and invite capabilities (D2 core).
 *
 * Invariants:
 * - The owner key signs every manifest revision over a domain-separated,
 *   canonical JSON encoding. Revision N+1 commits to the hash of revision N.
 * - A member is authorized only if it appears in the signed manifest, or if
 *   it redeems an owner-signed invite for the same room and is not revoked.
 * - Device ids and game names are unique within a room. Revoked device ids and
 *   invite ids stay in the manifest so old invites cannot resurrect access.
 *
 * This module does not decide who can host; it only produces/verifies the
 * signed authorization data that D2 transport will consume.
 */

export const roomManifestVersion = 1
export const roomManifestDomain = 'frees-room-manifest-v1'
export const roomInviteVersion = 1
export const roomInviteDomain = 'frees-room-invite-v1'
export const roomInvitePrefix = 'FR1'
export const roomIdPattern = /^[a-f0-9]{32}$/
export const hashPattern = /^[a-f0-9]{64}$/

export type AuthMode = 'offline-private' | 'official-online'
export type MemberRole = 'owner' | 'admin' | 'member'
export type Difficulty = 'peaceful' | 'easy' | 'normal' | 'hard'
export type GameMode = 'survival' | 'creative' | 'adventure' | 'spectator'

export interface RoomHostPolicy {
  allowMemberHost: boolean
  allowMemberBackup: boolean
}

export interface RoomRules {
  pvp: boolean
  allowCheats: boolean
  difficulty: Difficulty
  gameMode: GameMode
  maxPlayers: number
  keepInventory: boolean
}

export interface RoomMember {
  deviceId: string
  publicKey: string
  gameName: string
  offlineUuid: string
  displayName?: string
  role: MemberRole
  canHost: boolean
  canBackup: boolean
  /** Invite that admitted this member, so revoking the device can revoke it. */
  inviteId?: string
}

export interface RoomManifestPayload {
  schemaVersion: 1
  roomId: string
  name: string
  revision: number
  previousHash: string | null
  ownerPublicKey: string
  authMode: AuthMode
  packDigest: string
  rules: RoomRules
  hostPolicy: RoomHostPolicy
  members: RoomMember[]
  revokedDeviceIds: string[]
  revokedInviteIds: string[]
  reservedGameNames: string[]
  createdAt: string
  updatedAt: string
}

export interface SignedRoomManifest extends RoomManifestPayload {
  signature: string
}

export interface CreateRoomOptions {
  name?: string
  authMode?: AuthMode
  hostPolicy?: Partial<RoomHostPolicy>
  packDigest?: string
  rules?: Partial<RoomRules>
  now?: Date
}

export interface UpdateRoomOptions {
  name?: string
  authMode?: AuthMode
  hostPolicy?: Partial<RoomHostPolicy>
  packDigest?: string
  rules?: Partial<RoomRules>
  members?: RoomMember[]
  revokedDeviceIds?: string[]
  revokedInviteIds?: string[]
  reservedGameNames?: string[]
  now?: Date
}

export const defaultRules: RoomRules = {
  pvp: false,
  allowCheats: false,
  difficulty: 'normal',
  gameMode: 'survival',
  maxPlayers: 8,
  keepInventory: true,
}

export function createRoom(owner: IdentityFile, options: CreateRoomOptions = {}): SignedRoomManifest {
  const now = (options.now ?? new Date()).toISOString()
  const payload: RoomManifestPayload = {
    schemaVersion: roomManifestVersion,
    roomId: randomBytes(16).toString('hex'),
    name: options.name ?? '我的世界',
    revision: 1,
    previousHash: null,
    ownerPublicKey: owner.publicKey,
    authMode: options.authMode ?? 'offline-private',
    packDigest: options.packDigest ?? '0'.repeat(64),
    rules: normalizeRules(options.rules),
    hostPolicy: normalizeHostPolicy(options.hostPolicy),
    members: [{
      deviceId: owner.deviceId,
      publicKey: owner.publicKey,
      gameName: owner.gameName,
      offlineUuid: owner.offlineUuid,
      displayName: owner.displayName,
      role: 'owner',
      canHost: true,
      canBackup: true,
    }],
    revokedDeviceIds: [],
    revokedInviteIds: [],
    reservedGameNames: [],
    createdAt: now,
    updatedAt: now,
  }
  return signManifest(payload, owner)
}

export function updateRoom(
  previous: SignedRoomManifest,
  owner: IdentityFile,
  options: UpdateRoomOptions = {},
): SignedRoomManifest {
  verifyRoomManifest(previous)
  if (previous.ownerPublicKey !== owner.publicKey) throw new Error('room_owner_mismatch')
  const now = (options.now ?? new Date()).toISOString()
  const nextMembers = options.members ?? previous.members
  const nextDeviceIds = new Set(nextMembers.map((member) => member.deviceId))
  // Dropping a member must never silently restore their access. Treat every
  // removal as a revocation of the device, its admitting invite and its name.
  const removed = previous.members.filter((member) => !nextDeviceIds.has(member.deviceId))
  const payload: RoomManifestPayload = {
    ...withoutSignature(previous),
    name: options.name ?? previous.name,
    revision: previous.revision + 1,
    previousHash: manifestHash(previous),
    authMode: options.authMode ?? previous.authMode,
    packDigest: options.packDigest ?? previous.packDigest,
    rules: normalizeRules({ ...previous.rules, ...options.rules }),
    hostPolicy: normalizeHostPolicy({ ...previous.hostPolicy, ...options.hostPolicy }),
    members: nextMembers,
    // Revocations are append-only. A general update must never be able to
    // un-revoke a device or an invite; new invites are cheap, un-revocation is
    // an authorization bypass. Removing a member implies revoking it.
    revokedDeviceIds: unique([
      ...previous.revokedDeviceIds,
      ...(options.revokedDeviceIds ?? []),
      ...removed.map((member) => member.deviceId),
    ]),
    revokedInviteIds: unique([
      ...previous.revokedInviteIds,
      ...(options.revokedInviteIds ?? []),
      ...removed.map((member) => member.inviteId).filter((id): id is string => typeof id === 'string'),
    ]),
    reservedGameNames: unique([
      ...previous.reservedGameNames,
      ...(options.reservedGameNames ?? []),
      ...removed.map((member) => member.gameName),
    ]),
    updatedAt: now,
  }
  return signManifest(payload, owner)
}

export function signManifest(payload: RoomManifestPayload, owner: IdentityFile): SignedRoomManifest {
  const signature = signWithIdentity(owner, manifestSigningBytes(payload))
  const signed: SignedRoomManifest = { ...payload, signature }
  verifyRoomManifest(signed)
  return signed
}

export function verifyRoomManifest(manifest: SignedRoomManifest): void {
  validatePayloadStructure(manifest)
  const owner = manifest.members.filter((member) => member.role === 'owner')
  if (owner.length !== 1) throw new Error('room_owner_count_invalid')
  if (owner[0].publicKey !== manifest.ownerPublicKey) throw new Error('room_owner_key_mismatch')
  if (manifest.ownerPublicKey !== manifest.members[0].publicKey) throw new Error('room_owner_not_first')
  if (!verifyWithPublicKey(manifest.ownerPublicKey, manifestSigningBytes(withoutSignature(manifest)), manifest.signature)) {
    throw new Error('room_signature_invalid')
  }
}

export function manifestHash(manifest: RoomManifestPayload | SignedRoomManifest): string {
  return createHash('sha256')
    .update(manifestSigningBytes(withoutSignature(manifest as SignedRoomManifest)))
    .digest('hex')
}

export function manifestSigningBytes(payload: RoomManifestPayload): Buffer {
  return Buffer.from(`${roomManifestDomain}\n${canonicalJson(payload)}`, 'utf8')
}

export function withoutSignature(manifest: SignedRoomManifest): RoomManifestPayload {
  const { signature: _signature, ...payload } = manifest
  return payload
}

export interface InviteOptions {
  role?: Exclude<MemberRole, 'owner'>
  canHost?: boolean
  canBackup?: boolean
  expiresAt?: Date | null
  /**
   * Bind the invite to one device. Strongly recommended: an unbound (bearer)
   * invite can be replayed by a fresh key until it is revoked or expires.
   */
  invitee?: { deviceId: string; publicKey: string }
  /** Embed the current signed manifest in the invite (default true for UI joins). */
  includeManifest?: boolean
  now?: Date
}

export interface InvitePayload {
  version: 1
  roomId: string
  ownerPublicKey: string
  inviteId: string
  secret: string
  role: Exclude<MemberRole, 'owner'>
  canHost: boolean
  canBackup: boolean
  inviteeDeviceId?: string
  inviteePublicKey?: string
  /** Snapshot of the signed manifest so the invitee can join without a side channel. */
  roomManifest?: SignedRoomManifest
  createdAt: string
  expiresAt: string | null
}

export interface SignedInvite extends InvitePayload {
  signature: string
}

export function createInvite(
  manifest: SignedRoomManifest,
  owner: IdentityFile,
  options: InviteOptions = {},
): { code: string; invite: SignedInvite } {
  verifyRoomManifest(manifest)
  if (manifest.ownerPublicKey !== owner.publicKey) throw new Error('room_owner_mismatch')
  const now = options.now ?? new Date()
  if (options.invitee) {
    const { deviceId, publicKey } = options.invitee
    if (typeof publicKey !== 'string' || publicKey.length === 0 || publicKey.length > 512) {
      throw new Error('invite_recipient_key_invalid')
    }
    if (deviceId !== deviceIdFor(publicKey)) throw new Error('invite_recipient_device_mismatch')
  }
  const payload: InvitePayload = {
    version: roomInviteVersion,
    roomId: manifest.roomId,
    ownerPublicKey: owner.publicKey,
    inviteId: randomBytes(16).toString('hex'),
    secret: randomBytes(32).toString('base64url'),
    role: options.role ?? 'member',
    canHost: options.canHost ?? manifest.hostPolicy.allowMemberHost,
    canBackup: options.canBackup ?? manifest.hostPolicy.allowMemberBackup,
    ...(options.invitee
      ? { inviteeDeviceId: options.invitee.deviceId, inviteePublicKey: options.invitee.publicKey }
      : {}),
    ...(options.includeManifest === false ? {} : { roomManifest: manifest }),
    createdAt: now.toISOString(),
    expiresAt: options.expiresAt === null ? null : (options.expiresAt ?? new Date(now.getTime() + 24 * 60 * 60 * 1000)).toISOString(),
  }
  const signature = signWithIdentity(owner, inviteSigningBytes(payload))
  const invite: SignedInvite = { ...payload, signature }
  return { code: encodeInvite(invite), invite }
}

export function verifyInvite(
  codeOrInvite: string | SignedInvite,
  manifest: SignedRoomManifest,
  now = new Date(),
): SignedInvite {
  verifyRoomManifest(manifest)
  const invite = typeof codeOrInvite === 'string' ? decodeInvite(codeOrInvite) : codeOrInvite
  validateInviteStructure(invite)
  if (invite.roomId !== manifest.roomId) throw new Error('invite_room_mismatch')
  if (invite.ownerPublicKey !== manifest.ownerPublicKey) throw new Error('invite_owner_mismatch')
  if (invite.roomManifest) {
    verifyRoomManifest(invite.roomManifest)
    if (invite.roomManifest.roomId !== manifest.roomId) throw new Error('invite_manifest_room_mismatch')
    if (invite.roomManifest.ownerPublicKey !== manifest.ownerPublicKey) throw new Error('invite_manifest_owner_mismatch')
  }
  if (!verifyWithPublicKey(invite.ownerPublicKey, inviteSigningBytes(withoutInviteSignature(invite)), invite.signature)) {
    throw new Error('invite_signature_invalid')
  }
  if (manifest.revokedInviteIds.includes(invite.inviteId)) throw new Error('invite_revoked')
  if (invite.expiresAt !== null && Date.parse(invite.expiresAt) <= now.getTime()) {
    throw new Error('invite_expired')
  }
  return invite
}

export interface JoinAuthorization {
  member: RoomMember
  provisional: boolean
}

/**
 * Decide whether a device may join.
 *
 * A member listed in the signed manifest is authorized. Otherwise an
 * owner-signed, unexpired invite may authorize the device provisionally; the
 * owner can fold it into the next manifest revision. Revoked devices always
 * lose, even if they still hold an old invite.
 */
export function authorizeJoin(
  manifest: SignedRoomManifest,
  device: Pick<PublicIdentity, 'deviceId' | 'gameName' | 'offlineUuid' | 'publicKey' | 'displayName'>,
  inviteCode: string | undefined,
  now = new Date(),
): JoinAuthorization {
  verifyRoomManifest(manifest)
  if (manifest.revokedDeviceIds.includes(device.deviceId)) throw new Error('device_revoked')
  const existing = manifest.members.find((member) => member.deviceId === device.deviceId)
  if (existing) {
    if (existing.publicKey !== device.publicKey) throw new Error('member_key_mismatch')
    if (existing.gameName !== device.gameName) throw new Error('member_name_mismatch')
    return { member: existing, provisional: false }
  }
  if (!inviteCode) throw new Error('invite_required')
  const invite = verifyInvite(inviteCode, manifest, now)
  if (manifest.reservedGameNames.some((name) => name.toLowerCase() === device.gameName.toLowerCase())) {
    throw new Error('game_name_reserved')
  }
  const nameTaken = manifest.members.some((member) => member.gameName.toLowerCase() === device.gameName.toLowerCase())
  if (nameTaken) throw new Error('game_name_taken')
  if (invite.inviteeDeviceId && invite.inviteePublicKey) {
    if (invite.inviteeDeviceId !== device.deviceId || invite.inviteePublicKey !== device.publicKey) {
      throw new Error('invite_recipient_mismatch')
    }
  }
  if (manifest.members.some((member) => member.inviteId === invite.inviteId)) {
    throw new Error('invite_already_used')
  }
  const member: RoomMember = {
    deviceId: device.deviceId,
    publicKey: device.publicKey,
    gameName: device.gameName,
    offlineUuid: device.offlineUuid,
    displayName: device.displayName,
    role: invite.role,
    canHost: invite.canHost,
    canBackup: invite.canBackup,
    inviteId: invite.inviteId,
  }
  return { member, provisional: true }
}

export function revokeDevice(
  manifest: SignedRoomManifest,
  owner: IdentityFile,
  deviceId: string,
  now = new Date(),
): SignedRoomManifest {
  if (manifest.members.some((member) => member.deviceId === deviceId && member.role === 'owner')) {
    throw new Error('room_owner_cannot_be_revoked')
  }
  const removed = manifest.members.filter((member) => member.deviceId === deviceId)
  const members = manifest.members.filter((member) => member.deviceId !== deviceId)
  const revokedInviteIds = removed
    .map((member) => member.inviteId)
    .filter((inviteId): inviteId is string => typeof inviteId === 'string')
  return updateRoom(manifest, owner, {
    members,
    revokedDeviceIds: [deviceId],
    revokedInviteIds,
    // Keep the old name reserved: a fresh keypair must not inherit a revoked
    // player's stable offline name/UUID.
    reservedGameNames: removed.map((member) => member.gameName),
    now,
  })
}

function validatePayloadStructure(manifest: RoomManifestPayload) {
  if (!manifest || typeof manifest !== 'object') throw new Error('room_manifest_invalid')
  if (manifest.schemaVersion !== roomManifestVersion) throw new Error('room_schema_unsupported')
  if (typeof manifest.roomId !== 'string' || !roomIdPattern.test(manifest.roomId)) throw new Error('room_id_invalid')
  if (typeof manifest.name !== 'string' || manifest.name.length < 1 || manifest.name.length > 40 || /[\u0000-\u001f]/.test(manifest.name)) {
    throw new Error('room_name_invalid')
  }
  if (!Number.isSafeInteger(manifest.revision) || manifest.revision < 1) throw new Error('room_revision_invalid')
  if (manifest.previousHash !== null && !hashPattern.test(manifest.previousHash)) throw new Error('room_previous_hash_invalid')
  if (typeof manifest.ownerPublicKey !== 'string' || manifest.ownerPublicKey.length === 0) throw new Error('room_owner_key_invalid')
  if (manifest.authMode !== 'offline-private' && manifest.authMode !== 'official-online') throw new Error('room_auth_mode_invalid')
  if (typeof manifest.packDigest !== 'string' || !hashPattern.test(manifest.packDigest)) throw new Error('room_pack_digest_invalid')
  validateRules(manifest.rules)
  validateHostPolicy(manifest.hostPolicy)
  if (!Array.isArray(manifest.members) || manifest.members.length === 0) throw new Error('room_members_invalid')
  const deviceIds = new Set<string>()
  const names = new Set<string>()
  for (const member of manifest.members) {
    validateMember(member)
    if (deviceIds.has(member.deviceId)) throw new Error('room_member_duplicate_device')
    if (names.has(member.gameName.toLowerCase())) throw new Error('room_member_duplicate_name')
    deviceIds.add(member.deviceId)
    names.add(member.gameName.toLowerCase())
  }
  if (!Array.isArray(manifest.revokedDeviceIds) || !manifest.revokedDeviceIds.every((id) => typeof id === 'string')) {
    throw new Error('room_revoked_devices_invalid')
  }
  if (!Array.isArray(manifest.revokedInviteIds) || !manifest.revokedInviteIds.every((id) => typeof id === 'string')) {
    throw new Error('room_revoked_invites_invalid')
  }
  if (!Array.isArray(manifest.reservedGameNames) || !manifest.reservedGameNames.every((name) => typeof name === 'string' && gameNamePattern.test(name))) {
    throw new Error('room_reserved_names_invalid')
  }
  const reserved = new Set(manifest.reservedGameNames.map((name) => name.toLowerCase()))
  if (reserved.size !== manifest.reservedGameNames.length) throw new Error('room_reserved_names_duplicate')
  for (const member of manifest.members) {
    if (reserved.has(member.gameName.toLowerCase())) throw new Error('room_member_name_reserved')
  }
  if (typeof manifest.createdAt !== 'string' || typeof manifest.updatedAt !== 'string') throw new Error('room_time_invalid')
  if (typeof (manifest as SignedRoomManifest).signature !== 'string') throw new Error('room_signature_missing')
}

function validateMember(member: RoomMember) {
  if (!member || typeof member !== 'object') throw new Error('room_member_invalid')
  if (typeof member.deviceId !== 'string' || !/^[a-f0-9]{64}$/.test(member.deviceId)) throw new Error('room_member_device_invalid')
  if (typeof member.publicKey !== 'string' || member.publicKey.length === 0) throw new Error('room_member_key_invalid')
  if (typeof member.gameName !== 'string' || !gameNamePattern.test(member.gameName)) throw new Error('room_member_name_invalid')
  if (typeof member.offlineUuid !== 'string') throw new Error('room_member_uuid_invalid')
  if (member.role !== 'owner' && member.role !== 'admin' && member.role !== 'member') throw new Error('room_member_role_invalid')
  if (typeof member.canHost !== 'boolean' || typeof member.canBackup !== 'boolean') throw new Error('room_member_capability_invalid')
  if (member.inviteId !== undefined && (typeof member.inviteId !== 'string' || !/^[a-f0-9]{32}$/.test(member.inviteId))) {
    throw new Error('room_member_invite_invalid')
  }
}

function validateRules(rules: RoomRules) {
  if (!rules || typeof rules !== 'object') throw new Error('room_rules_invalid')
  if (typeof rules.pvp !== 'boolean' || typeof rules.allowCheats !== 'boolean' || typeof rules.keepInventory !== 'boolean') {
    throw new Error('room_rules_boolean_invalid')
  }
  if (!['peaceful', 'easy', 'normal', 'hard'].includes(rules.difficulty)) throw new Error('room_rules_difficulty_invalid')
  if (!['survival', 'creative', 'adventure', 'spectator'].includes(rules.gameMode)) throw new Error('room_rules_mode_invalid')
  if (!Number.isSafeInteger(rules.maxPlayers) || rules.maxPlayers < 1 || rules.maxPlayers > 64) throw new Error('room_rules_players_invalid')
}

function validateHostPolicy(policy: RoomHostPolicy) {
  if (!policy || typeof policy !== 'object') throw new Error('room_host_policy_invalid')
  if (typeof policy.allowMemberHost !== 'boolean' || typeof policy.allowMemberBackup !== 'boolean') {
    throw new Error('room_host_policy_invalid')
  }
}

function normalizeHostPolicy(policy: Partial<RoomHostPolicy> = {}): RoomHostPolicy {
  const merged = { allowMemberHost: true, allowMemberBackup: true, ...policy }
  validateHostPolicy(merged)
  return merged
}

function normalizeRules(rules: Partial<RoomRules> = {}): RoomRules {
  const merged = { ...defaultRules, ...rules }
  validateRules(merged)
  return merged
}

function validateInviteStructure(invite: InvitePayload) {
  if (!invite || typeof invite !== 'object') throw new Error('invite_invalid')
  if (invite.version !== roomInviteVersion) throw new Error('invite_version_unsupported')
  if (typeof invite.roomId !== 'string' || !roomIdPattern.test(invite.roomId)) throw new Error('invite_room_invalid')
  if (typeof invite.ownerPublicKey !== 'string' || invite.ownerPublicKey.length === 0) throw new Error('invite_owner_invalid')
  if (typeof invite.inviteId !== 'string' || !/^[a-f0-9]{32}$/.test(invite.inviteId)) throw new Error('invite_id_invalid')
  if (typeof invite.secret !== 'string' || invite.secret.length < 32) throw new Error('invite_secret_weak')
  if (invite.role !== 'admin' && invite.role !== 'member') throw new Error('invite_role_invalid')
  if (typeof invite.canHost !== 'boolean' || typeof invite.canBackup !== 'boolean') throw new Error('invite_capability_invalid')
  if (invite.inviteeDeviceId !== undefined || invite.inviteePublicKey !== undefined) {
    if (typeof invite.inviteeDeviceId !== 'string' || !/^[a-f0-9]{64}$/.test(invite.inviteeDeviceId)) {
      throw new Error('invite_recipient_device_invalid')
    }
    if (typeof invite.inviteePublicKey !== 'string' || invite.inviteePublicKey.length === 0 || invite.inviteePublicKey.length > 512) {
      throw new Error('invite_recipient_key_invalid')
    }
    if (invite.inviteeDeviceId !== deviceIdFor(invite.inviteePublicKey)) {
      throw new Error('invite_recipient_device_mismatch')
    }
  }
  if (typeof invite.createdAt !== 'string') throw new Error('invite_time_invalid')
  if (invite.expiresAt !== null && typeof invite.expiresAt !== 'string') throw new Error('invite_expiry_invalid')
  if (typeof (invite as SignedInvite).signature !== 'string') throw new Error('invite_signature_missing')
}

export function encodeInvite(invite: SignedInvite) {
  return `${roomInvitePrefix}.${Buffer.from(JSON.stringify(invite), 'utf8').toString('base64url')}`
}

export function decodeInvite(code: string): SignedInvite {
  const [prefix, payload, extra] = code.trim().split('.')
  if (prefix !== roomInvitePrefix || !payload || extra !== undefined) throw new Error('invite_code_invalid')
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  } catch {
    throw new Error('invite_code_invalid')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invite_code_invalid')
  return parsed as SignedInvite
}

export function inviteSigningBytes(payload: InvitePayload): Buffer {
  return Buffer.from(`${roomInviteDomain}\n${canonicalJson(payload)}`, 'utf8')
}

export function withoutInviteSignature(invite: SignedInvite): InvitePayload {
  const { signature: _signature, ...payload } = invite
  return payload
}

export function canonicalJson(value: unknown): string {
  if (value === null) return 'null'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('canonical_number_invalid')
    return JSON.stringify(value)
  }
  if (typeof value === 'string') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    const keys = Object.keys(record).filter((key) => record[key] !== undefined).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`
  }
  throw new Error(`canonical_type_invalid:${typeof value}`)
}

function unique(values: string[]) {
  return Array.from(new Set(values))
}
