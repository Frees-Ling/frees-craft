import type { SharedState } from '../util/SharedState'
import { ServiceKey } from './Service'

/**
 * Renderer-facing contract for Frees Craft.
 *
 * Everything here is serializable and secret-free: no private keys, invite
 * secrets beyond the owner's own stored code, or filesystem paths.
 */

export type FreesCraftAuthMode = 'offline-private' | 'official-online'
export type FreesCraftRole = 'owner' | 'admin' | 'member'
export type FreesCraftDifficulty = 'peaceful' | 'easy' | 'normal' | 'hard'
export type FreesCraftGameMode = 'survival' | 'creative' | 'adventure' | 'spectator'

export interface FreesCraftIdentity {
  deviceId: string
  gameName: string
  displayName: string
  offlineUuid: string
  publicKey: string
}

export interface FreesCraftHostPolicy {
  allowMemberHost: boolean
  allowMemberBackup: boolean
}

export interface FreesCraftRules {
  pvp: boolean
  allowCheats: boolean
  difficulty: FreesCraftDifficulty
  gameMode: FreesCraftGameMode
  maxPlayers: number
  keepInventory: boolean
}

export interface FreesCraftMember {
  deviceId: string
  publicKey: string
  gameName: string
  offlineUuid: string
  displayName?: string
  role: FreesCraftRole
  canHost: boolean
  canBackup: boolean
  inviteId?: string
}

export interface FreesCraftRoomSummary {
  roomId: string
  name: string
  revision: number
  authMode: FreesCraftAuthMode
  ownerDeviceId: string
  memberCount: number
  role: FreesCraftRole
  canHost: boolean
  canBackup: boolean
  packDigest: string
  updatedAt: string
  localRole: 'owner' | 'member'
  provisional: boolean
}

export interface FreesCraftRoomDetail {
  summary: FreesCraftRoomSummary
  rules: FreesCraftRules
  hostPolicy: FreesCraftHostPolicy
  members: FreesCraftMember[]
  invites: FreesCraftInviteSummary[]
  createdAt: string
  updatedAt: string
  ownerPublicKey: string
  revokedDeviceIds: string[]
  revokedInviteIds: string[]
}

export interface FreesCraftInviteSummary {
  inviteId: string
  createdAt: string
  expiresAt: string | null
  revoked: boolean
  /** Present only for rooms this device owns. */
  code?: string
}

export interface FreesCraftCreateRoomInput {
  name: string
  authMode: FreesCraftAuthMode
  rules?: Partial<FreesCraftRules>
  hostPolicy?: Partial<FreesCraftHostPolicy>
}

export interface FreesCraftCreateInviteInput {
  role?: Exclude<FreesCraftRole, 'owner'>
  canHost?: boolean
  canBackup?: boolean
  expiresAt?: string | null
}

export interface FreesCraftJoinResult {
  room: FreesCraftRoomSummary
  member: FreesCraftMember
  provisional: boolean
}

export interface FreesCraftPackFile {
  path: string
  sha256: string
  bytes: number
  side: 'client' | 'server' | 'both'
  required: boolean
  redistribution: 'allowed' | 'restricted' | 'unknown'
}

export interface FreesCraftPackSummary {
  roomId: string
  revision: number
  digest: string
  parentDigest: string | null
  minecraft: string
  loader: { name: 'vanilla' | 'forge' | 'fabric' | 'neoforge'; version: string }
  files: FreesCraftPackFile[]
  bytes: number
  createdAt: string
}

export interface FreesCraftPackDiff {
  ok: number
  missing: number
  reuse: number
  update: number
  missingBytes: number
  reuseBytes: number
  updateBytes: number
  totalBytes: number
  extra: string[]
  entries: Array<{ path: string; action: 'ok' | 'reuse' | 'update' | 'missing'; reuseFrom?: string; bytes: number }>
}

export interface FreesCraftPackPublishResult {
  pack: FreesCraftPackSummary
  skipped: string[]
}

export interface FreesCraftHostStatus {
  term: number
  holderDeviceId: string
  holderGameName?: string
  committedSnapshotDigest: string | null
  committedSequence: number
  updatedAt: string
}

export interface FreesCraftSnapshotSummary {
  digest: string
  sequence: number
  parentDigest: string | null
  files: number
  bytes: number
  createdAt: string
  note?: string
}

export interface FreesCraftSnapshotCreateResult {
  snapshot: FreesCraftSnapshotSummary
  backup?: string
}

export class FreesCraftState {
  identity: FreesCraftIdentity | null = null
  rooms: FreesCraftRoomSummary[] = []
  invalidRooms: Array<{ roomId: string; error: string }> = []
  initialized = false
  needsSetup = true

  identitySet(identity: FreesCraftIdentity | null) {
    this.identity = identity
  }

  roomsSet(rooms: FreesCraftRoomSummary[], invalidRooms: Array<{ roomId: string; error: string }>) {
    this.rooms = rooms
    this.invalidRooms = invalidRooms
  }

  initializedSet(initialized: boolean) {
    this.initialized = initialized
  }

  needsSetupSet(needsSetup: boolean) {
    this.needsSetup = needsSetup
  }
}

export interface FreesCraftService {
  getFreesCraftState(): Promise<SharedState<FreesCraftState>>
  refresh(): Promise<void>
  completeSetup(displayName: string): Promise<FreesCraftIdentity>
  updateDisplayName(displayName: string): Promise<FreesCraftIdentity>
  createRoom(input: FreesCraftCreateRoomInput): Promise<FreesCraftRoomSummary>
  getRoom(roomId: string): Promise<FreesCraftRoomDetail>
  createInvite(roomId: string, input: FreesCraftCreateInviteInput): Promise<FreesCraftInviteSummary>
  revokeInvite(roomId: string, inviteId: string): Promise<void>
  updateRules(roomId: string, rules: Partial<FreesCraftRules>): Promise<FreesCraftRoomSummary>
  updateHostPolicy(roomId: string, policy: Partial<FreesCraftHostPolicy>): Promise<FreesCraftRoomSummary>
  updateRoomName(roomId: string, name: string): Promise<FreesCraftRoomSummary>
  addMember(roomId: string, member: FreesCraftMember): Promise<FreesCraftRoomSummary>
  revokeMember(roomId: string, deviceId: string): Promise<FreesCraftRoomSummary>
  getPack(roomId: string): Promise<FreesCraftPackSummary | null>
  publishPack(
    roomId: string,
    instancePath: string,
    minecraft: string,
    loader: FreesCraftPackSummary['loader'],
  ): Promise<FreesCraftPackPublishResult>
  diffPack(roomId: string, instancePath: string): Promise<FreesCraftPackDiff>
  getHostStatus(roomId: string): Promise<FreesCraftHostStatus | null>
  claimInitialHost(roomId: string, confirm: boolean): Promise<FreesCraftHostStatus>
  listWorlds(instancePath: string): Promise<Array<{ name: string }>>
  listSnapshots(roomId: string): Promise<FreesCraftSnapshotSummary[]>
  createSnapshot(
    roomId: string,
    instancePath: string,
    worldName: string,
    note: string,
    confirmedStopped: boolean,
  ): Promise<FreesCraftSnapshotCreateResult>
  restoreSnapshot(
    roomId: string,
    snapshotDigest: string,
    instancePath: string,
    worldName: string,
    confirmRestore: boolean,
  ): Promise<{ backup?: string }>
  joinWithInvite(code: string): Promise<FreesCraftJoinResult>
  leaveRoom(roomId: string): Promise<void>
}

export const FreesCraftServiceKey: ServiceKey<FreesCraftService> = 'FreesCraftService'
