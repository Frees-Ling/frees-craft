import type { ProjectVersion } from '@xmcl/modrinth'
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

export type FreesCraftSessionStatus =
  | 'idle'
  | 'offering'
  | 'answering'
  | 'authenticating'
  | 'authorized'
  | 'failed'
  | 'closed'

export interface FreesCraftHostStatus {
  term: number
  holderDeviceId: string
  holderGameName?: string
  committedSnapshotDigest: string | null
  committedSequence: number
  updatedAt: string
}

export interface FreesCraftSnapshotSummary {
  kind?: 'authoritative' | 'backup'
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

export interface FreesCraftTaskSummary {
  id: string
  type: string
  state: string
  progress: number | null
  total: number
  file: string
  error: string
}

export interface FreesCraftIceConfig {
  /** STUN URL(s), comma separated. Empty means no STUN. */
  stun: string
  /** TURN URL(s), comma separated. Empty disables TURN. */
  turnUrls: string
  turnUsername: string
  /** Whether a TURN credential is stored; the credential itself is never returned. */
  hasTurnCredential: boolean
}

export interface FreesCraftSetIceConfigInput {
  stun?: string
  turnUrls?: string
  turnUsername?: string
  /** Provide to replace the stored credential; `null` clears it; omit to keep. */
  turnCredential?: string | null
}

export interface FreesCraftExportModpackOptions {
  /** Pack display name. Defaults to the instance name. */
  name?: string
  author?: string
  version?: string
  description?: string
  /** Directory the archive is written to. Defaults to the system downloads folder. */
  destinationDirectory?: string
  /** `client` keeps every selected category; `server` drops client-only overrides. */
  side?: 'client' | 'server'
  formats?: Array<'modrinth' | 'curseforge' | 'offline' | 'packwiz'>
  include?: {
    mods?: boolean
    config?: boolean
    resourcepacks?: boolean
    shaderpacks?: boolean
    datapacks?: boolean
    scripts?: boolean
    structures?: boolean
  }
}

export interface FreesCraftExportModpackResult {
  /** Primary archive for the first requested format. */
  path?: string
  paths: string[]
  skipped: number
  /** Sidecar description/readme path when a description was provided. */
  descriptionPath?: string
}

export type FreesCraftStorageMode = 'safe' | 'shared' | 'user' | 'authority' | 'review'

export interface FreesCraftStorageCategory {
  id: string
  label: string
  path: string
  bytes: number
  files: number
  /** `safe` may be cleaned; `shared`/`user` are only reported; `authority` is protected. */
  mode: FreesCraftStorageMode
  /** Bytes a cleanup can actually free for this category. */
  cleanableBytes: number
  description: string
}

export interface FreesCraftStorageUsage {
  categories: FreesCraftStorageCategory[]
  totalBytes: number
  cleanableBytes: number
  orphanVersions: string[]
  computedAt: string
}

export interface FreesCraftStorageCleanupResult {
  removedBytes: number
  removedFiles: number
  categories: string[]
  orphanVersions: string[]
  skipped: string[]
}

export interface FreesCraftLauncherPreview {
  instances: Array<{
    name: string
    path: string
    minecraft: string
    loader: string
    /** True when an instance with the same folder name already exists. */
    collides: boolean
  }>
  shared: { assets: boolean, libraries: boolean, versions: boolean, jre: boolean }
}

export interface FreesCraftModHit {
  projectId: string
  slug: string
  title: string
  description: string
  author: string
  downloads: number
  iconUrl?: string
  projectType: string
}

export interface FreesCraftSessionDiagnostics {
  connectionId: string
  role: 'host' | 'guest'
  status: string
  remoteGameName: string
  joinPort: number
  iceServers: number
  /** Candidate pair types only; addresses are deliberately not exposed. */
  selected?: { localType: string; remoteType: string; protocol: string }
}

export interface FreesCraftSessionSummary {
  connectionId: string
  roomId: string
  role: 'host' | 'guest'
  status: FreesCraftSessionStatus
  remoteDeviceId: string
  remoteGameName: string
  remoteOfflineUuid: string
  provisional: boolean
  joinPort: number
  error: string
}

export interface FreesLaunchPreparation {
  id: string
  label: string
  cancelling: boolean
}

export class FreesCraftState {
  launchPreparations: FreesLaunchPreparation[] = []

  launchPreparationsSet(items: FreesLaunchPreparation[]) {
    this.launchPreparations = items
  }

  identity: FreesCraftIdentity | null = null
  rooms: FreesCraftRoomSummary[] = []
  invalidRooms: Array<{ roomId: string; error: string }> = []
  initialized = false
  needsSetup = true
  sessions: FreesCraftSessionSummary[] = []
  selectedConnectionId = ''
  sessionStatus: FreesCraftSessionStatus = 'idle'
  sessionRoomId = ''
  sessionRole: 'host' | 'guest' | '' = ''
  sessionRemoteDeviceId = ''
  sessionRemoteGameName = ''
  sessionRemoteOfflineUuid = ''
  sessionProvisional = false
  sessionError = ''
  sessionUpdatedAt = ''
  sessionJoinPort = 0
  sessionJoinMotd = ''
  serverStatus: 'stopped' | 'starting' | 'running' | 'stopping' | 'failed' = 'stopped'
  serverRoomId = ''
  serverPid = 0
  serverPort = 0
  serverGatewayPort = 0
  serverPlayers: string[] = []
  serverError = ''
  serverLogs: string[] = []
  clientPid = 0
  clientError = ''
  packTransferStatus: 'idle' | 'preparing' | 'transferring' | 'verifying' | 'done' | 'failed' = 'idle'
  packTransferRoomId = ''
  packTransferFile = ''
  packTransferFiles = 0
  packTransferBytes = 0
  packTransferTotalBytes = 0
  packTransferError = ''
  packTransferUpdatedAt = ''

  packTransferReset(roomId = '') {
    this.packTransferStatus = 'idle'
    this.packTransferRoomId = roomId
    this.packTransferFile = ''
    this.packTransferFiles = 0
    this.packTransferBytes = 0
    this.packTransferTotalBytes = 0
    this.packTransferError = ''
    this.packTransferUpdatedAt = new Date().toISOString()
  }

  packTransferSet(update: Partial<Pick<FreesCraftState,
    | 'packTransferStatus'
    | 'packTransferRoomId'
    | 'packTransferFile'
    | 'packTransferFiles'
    | 'packTransferBytes'
    | 'packTransferTotalBytes'
    | 'packTransferError'
  >>) {
    Object.assign(this, update)
    this.packTransferUpdatedAt = new Date().toISOString()
  }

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

  sessionsSet(sessions: FreesCraftSessionSummary[], selectedConnectionId: string) {
    this.sessions = sessions
    this.selectedConnectionId = selectedConnectionId
  }

  sessionRoomSet(roomId: string, role: 'host' | 'guest') {
    this.sessionRoomId = roomId
    this.sessionRole = role
    this.sessionUpdatedAt = new Date().toISOString()
  }

  sessionStatusSet(status: FreesCraftSessionStatus, error = '') {
    this.sessionStatus = status
    this.sessionError = error
    this.sessionUpdatedAt = new Date().toISOString()
  }

  sessionPeerSet(info: {
    roomId: string
    role: 'host' | 'guest'
    remoteDeviceId: string
    remoteGameName: string
    remoteOfflineUuid: string
    provisional: boolean
  }) {
    this.sessionRoomId = info.roomId
    this.sessionRole = info.role
    this.sessionRemoteDeviceId = info.remoteDeviceId
    this.sessionRemoteGameName = info.remoteGameName
    this.sessionRemoteOfflineUuid = info.remoteOfflineUuid
    this.sessionProvisional = info.provisional
    this.sessionUpdatedAt = new Date().toISOString()
  }

  serverStatusSet(status: FreesCraftState['serverStatus'], error = '') {
    this.serverStatus = status
    this.serverError = error
  }

  serverInfoSet(info: { roomId: string; pid: number; port: number; gatewayPort: number }) {
    this.serverRoomId = info.roomId
    this.serverPid = info.pid
    this.serverPort = info.port
    this.serverGatewayPort = info.gatewayPort
  }

  serverPlayersSet(players: string[]) {
    this.serverPlayers = players
  }

  serverLogsSet(lines: string[]) {
    this.serverLogs = lines.slice(-80)
  }

  clientSet(pid: number, error = '') {
    this.clientPid = pid
    this.clientError = error
  }

  serverReset() {
    this.serverStatus = 'stopped'
    this.serverRoomId = ''
    this.serverPid = 0
    this.serverPort = 0
    this.serverGatewayPort = 0
    this.serverPlayers = []
    this.serverError = ''
    this.serverLogs = []
  }

  sessionReset() {
    this.sessionStatus = 'idle'
    this.sessionRoomId = ''
    this.sessionRole = ''
    this.sessionRemoteDeviceId = ''
    this.sessionRemoteGameName = ''
    this.sessionRemoteOfflineUuid = ''
    this.sessionProvisional = false
    this.sessionError = ''
    this.sessionUpdatedAt = new Date().toISOString()
    this.sessionJoinPort = 0
    this.sessionJoinMotd = ''
  }

  sessionJoinSet(port: number, motd = '') {
    this.sessionJoinPort = port
    this.sessionJoinMotd = motd
    this.sessionUpdatedAt = new Date().toISOString()
  }
}

export interface FreesCraftService {
  getFreesCraftState(): Promise<SharedState<FreesCraftState>>
  refresh(): Promise<void>
  completeSetup(displayName: string): Promise<FreesCraftIdentity>
  updateDisplayName(displayName: string): Promise<FreesCraftIdentity>
  createRoom(input: FreesCraftCreateRoomInput): Promise<FreesCraftRoomSummary>
  getRoom(roomId: string): Promise<FreesCraftRoomDetail>
  /** Pull a newer owner-signed room manifest over the current authenticated session. */
  syncRoomManifest(roomId: string): Promise<void>
  /** Instance path remembered as the source of the room's latest pack, if any. */
  getPackSourceInstance(roomId: string): Promise<string | null>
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
  /**
   * Ensure the instance matches the signed room pack before entering. An
   * authenticated guest automatically pulls and commits missing files; the
   * call rejects with `pack_sync_requires_host` when only the host can supply
   * them. Never returns a partially synced environment.
   */
  ensureRoomInstance(roomId: string, instancePath: string): Promise<FreesCraftPackDiff>
  /**
   * Prepare a client instance for the room pack: reuse a compatible instance,
   * or create/install a room-specific one, then sync the signed pack. Returns
   * the instance path the caller should select/launch.
   */
  prepareRoomClient(roomId: string, instancePath?: string): Promise<{ instancePath: string }>
  /** Advertise the signed latest pack and its files to the authenticated peer. */
  preparePackTransfer(roomId: string, instancePath: string): Promise<FreesCraftPackSummary>
  /** Pull missing/outdated pack files from the authenticated host over the peer channel. */
  syncPackFromPeer(roomId: string, instancePath: string): Promise<FreesCraftPackDiff>
  startRoomServer(roomId: string, confirmed: boolean): Promise<void>
  cancelLaunchPreparation(operationId: string): Promise<boolean>

  launchClient(roomId: string, instancePath: string, accountUserId?: string): Promise<number>
  /** Launch a normal single-player / manual multiplayer instance without a room gateway. */
  launchInstance(instancePath: string, accountUserId?: string): Promise<number>
  createVanillaInstance(name: string, minecraft: string): Promise<string>
  createInstance(
    name: string,
    minecraft: string,
    loader: { name: 'vanilla' | 'fabric' | 'forge' | 'neoforge' | 'quilt' | 'optifine'; version?: string },
  ): Promise<string>
  getInstanceLoaderVersions(minecraft: string, loader: 'fabric' | 'forge' | 'neoforge' | 'quilt' | 'optifine'): Promise<string[]>
  /**
   * Change, upgrade or remove a loader on an existing instance. Pass name
   * 'vanilla' to remove the loader. When installed mods belong to a different
   * loader family the call rejects with `loader_change_mods_confirmation_required:<n>`
   * unless `options.confirmMods` is true; mods are never deleted automatically.
   */
  updateInstanceLoader(
    instancePath: string,
    loader: { name: 'vanilla' | 'fabric' | 'forge' | 'neoforge' | 'quilt' | 'optifine'; version?: string },
    options?: { confirmMods?: boolean },
  ): Promise<void>
  searchMods(query: string, instancePath: string, limit?: number): Promise<FreesCraftModHit[]>
  installMod(instancePath: string, projectId: string): Promise<string[]>
  searchMarket(
    projectType: 'mod' | 'resourcepack' | 'shader',
    query: string,
    instancePath: string,
    limit?: number,
  ): Promise<FreesCraftModHit[]>
  getMarketVersions(projectType: 'mod' | 'resourcepack' | 'shader', instancePath: string, projectId: string): Promise<ProjectVersion[]>
  getMarketInstallPlan(projectType: 'mod' | 'resourcepack' | 'shader', instancePath: string, projectId: string, options?: { versionId?: string; filename?: string; optionalProjects?: string[]; replaceProjectId?: string }): Promise<{ files: Array<{ projectId: string; versionId: string; name: string; filename: string; reused: boolean }>; optional: Array<{ projectId: string; versionId: string | null }> }>
  installMarket(
    projectType: 'mod' | 'resourcepack' | 'shader',
    instancePath: string,
    projectId: string,
    options?: { versionId?: string; filename?: string; optionalProjects?: string[] },
  ): Promise<string[]>
  importModpack(filePath: string): Promise<{ instancePath: string }>
  /** Inspect a PCL/HMCL/MultiMC directory without writing anything. */
  previewLauncherDirectory(directoryPath: string): Promise<FreesCraftLauncherPreview>
  importLauncherDirectory(directoryPath: string): Promise<{ instances: number }>
  exportModpack(instancePath: string, options?: FreesCraftExportModpackOptions): Promise<FreesCraftExportModpackResult>
  /** Human-readable reasons an update installer must wait. Empty means safe to install. */
  getUpdateInstallBlockers(): Promise<string[]>
  /**
   * Atomically re-check and enter update maintenance. Returns blockers without
   * entering when anything is active; otherwise blocks new launches/syncs until
   * `cancelUpdateInstall` or app exit.
   */
  beginUpdateInstall(): Promise<string[]>
  cancelUpdateInstall(): Promise<void>
  /** Real on-disk usage grouped by safe/shared/user/authority categories. */
  getStorageUsage(): Promise<FreesCraftStorageUsage>
  /**
   * Clean only `safe` categories. Refuses while a task or game is running and
   * never touches identity keys, room authority, snapshots, saves or user data.
   */
  cleanStorage(categories: string[]): Promise<FreesCraftStorageCleanupResult>
  getActiveTask(): Promise<FreesCraftTaskSummary | null>
  repairInstance(instancePath: string): Promise<{ version: string }>
  stopRoomServer(): Promise<void>
  /** Configured STUN/TURN used for new manual SDP sessions. */
  getIceConfig(): Promise<FreesCraftIceConfig>
  setIceConfig(input: FreesCraftSetIceConfigInput): Promise<FreesCraftIceConfig>
  createOffer(roomId: string): Promise<string>
  acceptOffer(roomId: string, offerToken: string, inviteCode?: string): Promise<string>
  applyAnswer(answerToken: string, connectionId?: string): Promise<void>
  /** Safe connection diagnostics: candidate types and ICE server count, no addresses. */
  getSessionDiagnostics(connectionId?: string): Promise<FreesCraftSessionDiagnostics | null>
  closeSession(connectionId?: string): Promise<void>
  getHostStatus(roomId: string): Promise<FreesCraftHostStatus | null>
  claimInitialHost(roomId: string, confirm: boolean): Promise<FreesCraftHostStatus>
  prepareHandoff(roomId: string, targetDeviceId: string): Promise<{
    token: string
    snapshot: FreesCraftSnapshotSummary
  }>
  /** Target: pull the signed proposal + final snapshot over the authenticated peer and sign acceptance. */
  acceptHandoffFromPeer(roomId: string): Promise<{
    token: string
    roomId: string
    nextTerm: number
    snapshotDigest: string
    snapshotSequence: number
  }>
  /** Old host: pull the signed acceptance over the peer and persist the release. */
  finalizeHandoffFromPeer(roomId: string): Promise<{
    token: string
    roomId: string
    nextTerm: number
  }>
  /** Target: pull the signed release over the peer and activate the new host term. */
  activateHandoffFromPeer(roomId: string): Promise<FreesCraftHostStatus>
  acceptHandoff(token: string): Promise<{
    token: string
    roomId: string
    nextTerm: number
    snapshotDigest: string
    snapshotSequence: number
  }>
  finalizeHandoff(roomId: string, token: string): Promise<{
    token: string
    roomId: string
    nextTerm: number
  }>
  activateHandoff(token: string): Promise<FreesCraftHostStatus>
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
  /** Advertise the newest signed world snapshot over the authenticated peer. */
  shareWorldSnapshot(roomId: string): Promise<FreesCraftSnapshotSummary>
  /** Download and verify the host's advertised world snapshot into the local store. */
  syncWorldSnapshot(roomId: string): Promise<FreesCraftSnapshotSummary>
  /** Snapshot the world owned by this room's real server, which must be stopped. */
  createServerSnapshot(
    roomId: string,
    note: string,
    confirmedStopped: boolean,
  ): Promise<FreesCraftSnapshotCreateResult>
  /** Restore a snapshot into this room's server world, which must be stopped. */
  restoreServerSnapshot(
    roomId: string,
    snapshotDigest: string,
    confirmRestore: boolean,
  ): Promise<{ backup?: string }>
  joinWithInvite(code: string): Promise<FreesCraftJoinResult>
  leaveRoom(roomId: string): Promise<void>
}

export const FreesCraftServiceKey: ServiceKey<FreesCraftService> = 'FreesCraftService'
