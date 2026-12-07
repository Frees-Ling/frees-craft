import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import {
  loadOrCreateIdentity,
  publicIdentity,
  saveIdentity,
  type IdentityFile,
  type PublicIdentity,
} from './identity'
import {
  authorizeJoin,
  createInvite,
  createRoom,
  decodeInvite,
  revokeDevice,
  roomIdPattern,
  updateRoom,
  verifyInvite,
  verifyRoomManifest,
  type AuthMode,
  type InviteOptions,
  type RoomHostPolicy,
  type JoinAuthorization,
  type RoomMember,
  type RoomRules,
  type SignedInvite,
  type SignedRoomManifest,
} from './rooms/room'
import {
  createPackManifest,
  packDigest,
  verifyPack,
  type PackFileInput,
  type PackLoader,
  type SignedPackManifest,
} from './pack'

/**
 * Local, file-backed room registry for the desktop app.
 *
 * Layout under the app data directory:
 *   identity/identity.json        Ed25519 keypair + fixed game name (0600)
 *   rooms/<roomId>/manifest.json  latest owner-signed manifest
 *   rooms/<roomId>/state.json     local role, invites, join metadata
 *
 * Only this main-process module touches the filesystem. The renderer sees
 * typed summaries through the runtime service and never key material.
 */

export interface StoredInvite {
  code: string
  inviteId: string
  createdAt: string
  expiresAt: string | null
  revoked: boolean
}

export interface StoredRoomState {
  version: 1
  localRole: 'owner' | 'member'
  invites: StoredInvite[]
  joinedAt: string
  updatedAt: string
  provisional?: boolean
  inviteId?: string
  /** Local instance path used as the source for the latest published pack. */
  packSource?: string
}

export interface StoredRoom {
  manifest: SignedRoomManifest
  state: StoredRoomState
}

export interface RoomSummary {
  roomId: string
  name: string
  revision: number
  authMode: AuthMode
  ownerDeviceId: string
  memberCount: number
  role: 'owner' | 'admin' | 'member'
  canHost: boolean
  canBackup: boolean
  packDigest: string
  updatedAt: string
  localRole: 'owner' | 'member'
  provisional: boolean
  invalid?: string
}

export interface InvalidRoom {
  roomId: string
  error: string
}

export interface CreateRoomInput {
  name: string
  authMode: AuthMode
  rules?: Partial<RoomRules>
  hostPolicy?: Partial<RoomHostPolicy>
  packDigest?: string
}

export interface RoomListResult {
  rooms: RoomSummary[]
  invalid: InvalidRoom[]
}

export class FreesCraftStore {
  readonly identityDir: string
  readonly roomsDir: string
  readonly setupFile: string
  private identityValue: IdentityFile | undefined

  constructor(readonly baseDir: string) {
    this.identityDir = join(baseDir, 'identity')
    this.roomsDir = join(baseDir, 'rooms')
    this.setupFile = join(baseDir, 'setup.json')
  }

  init() {
    mkdirSync(this.baseDir, { recursive: true, mode: 0o700 })
    mkdirSync(this.identityDir, { recursive: true, mode: 0o700 })
    mkdirSync(this.roomsDir, { recursive: true, mode: 0o700 })
    chmodBestEffort(this.baseDir, 0o700)
    chmodBestEffort(this.identityDir, 0o700)
    chmodBestEffort(this.roomsDir, 0o700)
  }

  needsSetup(): boolean {
    this.init()
    return !existsSync(this.setupFile)
  }

  completeSetup(displayName?: string) {
    this.init()
    const identity = this.getIdentity()
    if (displayName !== undefined) {
      const name = displayName.trim()
      if (name.length < 1 || name.length > 32 || /[\u0000-\u001f]/.test(name)) throw new Error('display_name_invalid')
      const next = { ...identity, displayName: name }
      saveIdentity(this.identityDir, next)
      this.identityValue = next
    }
    writeJsonAtomic(this.setupFile, { version: 1, completedAt: new Date().toISOString() })
  }

  getIdentity(): IdentityFile {
    if (!this.identityValue) {
      this.init()
      this.identityValue = loadOrCreateIdentity(this.identityDir)
    }
    return this.identityValue
  }

  getPublicIdentity(): PublicIdentity {
    return publicIdentity(this.getIdentity())
  }

  updateDisplayName(displayName: string): PublicIdentity {
    const name = displayName.trim()
    if (name.length < 1 || name.length > 32 || /[\u0000-\u001f]/.test(name)) {
      throw new Error('display_name_invalid')
    }
    const identity = this.getIdentity()
    const next = { ...identity, displayName: name }
    saveIdentity(this.identityDir, next)
    this.identityValue = next
    return publicIdentity(next)
  }

  listRooms(): RoomListResult {
    this.init()
    const rooms: RoomSummary[] = []
    const invalid: InvalidRoom[] = []
    for (const entry of readdirSync(this.roomsDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || !roomIdPattern.test(entry.name)) continue
      try {
        rooms.push(this.summarize(this.loadRoom(entry.name)))
      } catch (error) {
        invalid.push({ roomId: entry.name, error: error instanceof Error ? error.message : String(error) })
      }
    }
    rooms.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return { rooms, invalid }
  }

  getRoom(roomId: string): StoredRoom {
    assertRoomId(roomId)
    return this.loadRoom(roomId)
  }

  createOwnedRoom(input: CreateRoomInput): StoredRoom {
    const identity = this.getIdentity()
    const manifest = createRoom(identity, {
      name: input.name,
      authMode: input.authMode,
      rules: input.rules,
      hostPolicy: input.hostPolicy,
      packDigest: input.packDigest,
    })
    const now = new Date().toISOString()
    const room: StoredRoom = {
      manifest,
      state: {
        version: 1,
        localRole: 'owner',
        invites: [],
        joinedAt: now,
        updatedAt: now,
      },
    }
    this.saveRoom(room)
    return room
  }

  updateRules(roomId: string, rules: Partial<RoomRules>): StoredRoom {
    const room = this.loadRoom(roomId)
    const identity = this.requireOwner(room)
    const manifest = updateRoom(room.manifest, identity, { rules })
    const next: StoredRoom = {
      manifest,
      state: { ...room.state, updatedAt: new Date().toISOString() },
    }
    this.saveRoom(next)
    return next
  }

  updateHostPolicy(roomId: string, policy: Partial<RoomHostPolicy>): StoredRoom {
    const room = this.loadRoom(roomId)
    const identity = this.requireOwner(room)
    const next: StoredRoom = {
      manifest: updateRoom(room.manifest, identity, { hostPolicy: policy }),
      state: { ...room.state, updatedAt: new Date().toISOString() },
    }
    this.saveRoom(next)
    return next
  }

  updateName(roomId: string, name: string): StoredRoom {
    const room = this.loadRoom(roomId)
    const identity = this.requireOwner(room)
    const next: StoredRoom = {
      manifest: updateRoom(room.manifest, identity, { name }),
      state: { ...room.state, updatedAt: new Date().toISOString() },
    }
    this.saveRoom(next)
    return next
  }

  createRoomInvite(roomId: string, options: InviteOptions = {}): StoredInvite {
    const room = this.loadRoom(roomId)
    const identity = this.requireOwner(room)
    const { code, invite } = createInvite(room.manifest, identity, {
      ...options,
      includeManifest: true,
    })
    const stored: StoredInvite = {
      code,
      inviteId: invite.inviteId,
      createdAt: invite.createdAt,
      expiresAt: invite.expiresAt,
      revoked: false,
    }
    const next: StoredRoom = {
      manifest: room.manifest,
      state: {
        ...room.state,
        invites: [...room.state.invites, stored],
        updatedAt: new Date().toISOString(),
      },
    }
    this.saveRoom(next)
    return stored
  }

  revokeInvite(roomId: string, inviteId: string): StoredRoom {
    const room = this.loadRoom(roomId)
    const identity = this.requireOwner(room)
    const manifest = updateRoom(room.manifest, identity, { revokedInviteIds: [inviteId] })
    const next: StoredRoom = {
      manifest,
      state: {
        ...room.state,
        invites: room.state.invites.map((invite) =>
          invite.inviteId === inviteId ? { ...invite, revoked: true } : invite),
        updatedAt: new Date().toISOString(),
      },
    }
    this.saveRoom(next)
    return next
  }

  /** Owner folds a provisional invitee into the signed member list. */
  addMember(roomId: string, member: RoomMember): StoredRoom {
    const room = this.loadRoom(roomId)
    const identity = this.requireOwner(room)
    if (room.manifest.members.some((candidate) => candidate.deviceId === member.deviceId)) {
      throw new Error('member_already_exists')
    }
    const next: StoredRoom = {
      manifest: updateRoom(room.manifest, identity, {
        members: [...room.manifest.members, member],
      }),
      state: {
        ...room.state,
        // The invite is single-use; the signed member record keeps its id so
        // authorizeJoin can reject a replay even without this local flag.
        invites: room.state.invites.map((invite) =>
          invite.inviteId === member.inviteId ? { ...invite, revoked: true } : invite),
        updatedAt: new Date().toISOString(),
      },
    }
    this.saveRoom(next)
    return next
  }

  /**
   * Adopt a newer owner-signed room manifest received over an authenticated
   * peer channel. Higher revisions are trusted only when the owner key matches
   * the locally joined room; downgrades and revocations are rejected.
   */
  adoptRoomManifest(roomId: string, manifest: SignedRoomManifest): StoredRoom {
    const room = this.loadRoom(roomId)
    verifyRoomManifest(manifest)
    if (manifest.roomId !== roomId) throw new Error('room_manifest_mismatch')
    if (manifest.ownerPublicKey !== room.manifest.ownerPublicKey) throw new Error('room_owner_mismatch')
    if (manifest.revision < room.manifest.revision) throw new Error('room_manifest_stale')
    if (manifest.revision === room.manifest.revision) return room
    const identity = this.getIdentity()
    if (manifest.revokedDeviceIds.includes(identity.deviceId)) throw new Error('device_revoked')
    const member = manifest.members.find((candidate) => candidate.deviceId === identity.deviceId)
    const memberInviteIds = new Set(manifest.members.map(candidate => candidate.inviteId).filter(Boolean))
    const next: StoredRoom = {
      manifest,
      state: {
        ...room.state,
        provisional: member ? false : room.state.provisional,
        invites: room.state.invites.map((invite) =>
          memberInviteIds.has(invite.inviteId) ? { ...invite, revoked: true } : invite),
        updatedAt: new Date().toISOString(),
      },
    }
    this.saveRoom(next)
    return next
  }

  revokeMember(roomId: string, deviceId: string): StoredRoom {
    const room = this.loadRoom(roomId)
    const identity = this.requireOwner(room)
    const next: StoredRoom = {
      manifest: revokeDevice(room.manifest, identity, deviceId),
      state: { ...room.state, updatedAt: new Date().toISOString() },
    }
    this.saveRoom(next)
    return next
  }

  listInvites(roomId: string): StoredInvite[] {
    return this.loadRoom(roomId).state.invites
  }

  listPacks(roomId: string): SignedPackManifest[] {
    const dir = join(this.roomDir(roomId), 'packs')
    if (!existsSync(dir)) return []
    return readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => readJson<SignedPackManifest>(join(dir, name)))
      .filter((manifest) => {
        try {
          verifyPack(manifest)
          return manifest.roomId === roomId
        } catch {
          return false
        }
      })
      .sort((a, b) => b.revision - a.revision)
  }

  latestPack(roomId: string): SignedPackManifest | undefined {
    return this.listPacks(roomId)[0]
  }

  publishPack(
    roomId: string,
    input: { minecraft: string; loader: PackLoader },
    files: PackFileInput[],
  ): SignedPackManifest {
    const room = this.loadRoom(roomId)
    const identity = this.requireOwner(room)
    const previous = this.latestPack(roomId)
    const manifest = createPackManifest(identity, {
      roomId,
      revision: (previous?.revision ?? 0) + 1,
      parentDigest: previous ? packDigest(previous) : null,
      minecraft: input.minecraft,
      loader: input.loader,
      files,
    })
    const dir = join(this.roomDir(roomId), 'packs')
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    writeJsonAtomic(join(dir, `${String(manifest.revision).padStart(6, '0')}.json`), manifest)
    const nextRoom: StoredRoom = {
      manifest: updateRoom(room.manifest, identity, { packDigest: packDigest(manifest) }),
      state: { ...room.state, updatedAt: new Date().toISOString() },
    }
    this.saveRoom(nextRoom)
    return manifest
  }

  setPackSource(roomId: string, instancePath: string) {
    const room = this.loadRoom(roomId)
    const next: StoredRoom = {
      manifest: room.manifest,
      state: { ...room.state, packSource: instancePath, updatedAt: new Date().toISOString() },
    }
    this.saveRoom(next)
    return next
  }

  getPackSource(roomId: string): string | undefined {
    return this.loadRoom(roomId).state.packSource
  }

  /**
   * A guest persists the owner-signed pack manifest fetched over an
   * authenticated peer channel. It must be the exact digest bound into the
   * current room manifest; only then can the local pack transaction verify and
   * install files without trusting the transport.
   */
  adoptPackManifest(roomId: string, manifest: SignedPackManifest): SignedPackManifest {
    const room = this.loadRoom(roomId)
    verifyPack(manifest)
    if (manifest.roomId !== roomId) throw new Error('pack_room_mismatch')
    if (manifest.ownerPublicKey !== room.manifest.ownerPublicKey) throw new Error('pack_owner_mismatch')
    if (packDigest(manifest) !== room.manifest.packDigest) throw new Error('pack_digest_mismatch')
    const dir = join(this.roomDir(roomId), 'packs')
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    writeJsonAtomic(join(dir, `${String(manifest.revision).padStart(6, '0')}.json`), manifest)
    return manifest
  }

  joinWithInvite(code: string): { room: StoredRoom; member: RoomMember; provisional: boolean } {
    const identity = this.getIdentity()
    const invite = decodeInvite(code)
    if (!invite.roomManifest) throw new Error('invite_manifest_missing')
    verifyRoomManifest(invite.roomManifest)
    verifyInvite(invite, invite.roomManifest)
    if (invite.roomId === this.findOwnedRoomId(invite.roomId)) throw new Error('room_already_owned')
    if (this.roomExists(invite.roomId)) throw new Error('room_already_joined')
    const authorization: JoinAuthorization = authorizeJoin(
      invite.roomManifest,
      publicIdentity(identity),
      code,
    )
    const now = new Date().toISOString()
    const room: StoredRoom = {
      manifest: invite.roomManifest,
      state: {
        version: 1,
        localRole: 'member',
        invites: [{
          code,
          inviteId: invite.inviteId,
          createdAt: invite.createdAt,
          expiresAt: invite.expiresAt,
          revoked: false,
        }],
        joinedAt: now,
        updatedAt: now,
        provisional: authorization.provisional,
        inviteId: invite.inviteId,
      },
    }
    this.saveRoom(room)
    return { room, member: authorization.member, provisional: authorization.provisional }
  }

  leaveRoom(roomId: string) {
    const room = this.loadRoom(roomId)
    if (room.state.localRole === 'owner') throw new Error('owner_cannot_leave')
    rmSync(this.roomDir(roomId), { recursive: true, force: true })
  }

  summarize(room: StoredRoom): RoomSummary {
    const identity = this.getIdentity()
    const member = room.manifest.members.find((candidate) => candidate.deviceId === identity.deviceId)
    return {
      roomId: room.manifest.roomId,
      name: room.manifest.name,
      revision: room.manifest.revision,
      authMode: room.manifest.authMode,
      ownerDeviceId: room.manifest.members.find((candidate) => candidate.role === 'owner')?.deviceId ?? '',
      memberCount: room.manifest.members.length,
      role: member?.role ?? (room.manifest.ownerPublicKey === identity.publicKey ? 'owner' : 'member'),
      canHost: member?.canHost ?? false,
      canBackup: member?.canBackup ?? false,
      packDigest: room.manifest.packDigest,
      updatedAt: room.manifest.updatedAt,
      localRole: room.state.localRole,
      provisional: room.state.provisional ?? false,
    }
  }

  private requireOwner(room: StoredRoom): IdentityFile {
    const identity = this.getIdentity()
    if (room.manifest.ownerPublicKey !== identity.publicKey) throw new Error('room_owner_required')
    return identity
  }

  private roomExists(roomId: string) {
    return existsSync(this.roomDir(roomId))
  }

  private findOwnedRoomId(roomId: string) {
    try {
      const room = this.loadRoom(roomId)
      return room.state.localRole === 'owner' ? roomId : ''
    } catch {
      return ''
    }
  }

  private roomDir(roomId: string) {
    assertRoomId(roomId)
    return join(this.roomsDir, roomId)
  }

  private loadRoom(roomId: string): StoredRoom {
    assertRoomId(roomId)
    const dir = this.roomDir(roomId)
    const manifest = readJson<SignedRoomManifest>(join(dir, 'manifest.json'))
    verifyRoomManifest(manifest)
    const state = readJson<StoredRoomState>(join(dir, 'state.json'))
    if (state.version !== 1 || (state.localRole !== 'owner' && state.localRole !== 'member')) {
      throw new Error('room_state_invalid')
    }
    if (!Array.isArray(state.invites)) throw new Error('room_state_invalid')
    return { manifest, state }
  }

  private saveRoom(room: StoredRoom) {
    verifyRoomManifest(room.manifest)
    const dir = this.roomDir(room.manifest.roomId)
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    chmodBestEffort(dir, 0o700)
    writeJsonAtomic(join(dir, 'manifest.json'), room.manifest)
    writeJsonAtomic(join(dir, 'state.json'), room.state)
  }
}

function assertRoomId(roomId: string) {
  if (!roomIdPattern.test(roomId)) throw new Error('room_id_invalid')
}

function readJson<T>(file: string): T {
  const content = readFileSync(file, 'utf8')
  if (content.length > 2 * 1024 * 1024) throw new Error('json_too_large')
  try {
    return JSON.parse(content) as T
  } catch {
    throw new Error('json_invalid')
  }
}

function writeJsonAtomic(file: string, value: unknown) {
  const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  renameSync(temporary, file)
  chmodBestEffort(file, 0o600)
}

function chmodBestEffort(path: string, mode: number) {
  try {
    chmodSync(path, mode)
  } catch {
    // Best effort on platforms without POSIX modes.
  }
}

export type { SignedInvite }
