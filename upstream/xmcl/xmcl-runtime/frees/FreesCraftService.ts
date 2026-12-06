import {
  FreesCraftService as IFreesCraftService,
  FreesCraftServiceKey,
  FreesCraftState,
  type FreesCraftCreateInviteInput,
  type FreesCraftCreateRoomInput,
  type FreesCraftIdentity,
  type FreesCraftInviteSummary,
  type FreesCraftJoinResult,
  type FreesCraftMember,
  type FreesCraftPackDiff,
  type FreesCraftPackPublishResult,
  type FreesCraftPackSummary,
  type FreesCraftHostStatus,
  type FreesCraftSnapshotCreateResult,
  type FreesCraftSnapshotSummary,
  type FreesCraftRoomDetail,
  type FreesCraftRoomSummary,
  type FreesCraftRules,
  type SharedState,
} from '@xmcl/runtime-api'
import {
  diffPack as diffPackCore,
  packDigest,
  scanPackDirectory,
  verifyPack,
  createWorldSnapshot,
  listSnapshots as listWorldSnapshots,
  restoreWorldSnapshot,
  createHostLease,
  loadHostLease,
  saveHostLease,
  FreesCraftStore,
  type PackLoader,
  type SignedPackManifest,
  type SignedWorldSnapshot,
  type RoomMember,
  type RoomSummary,
  type StoredInvite,
  type StoredRoom,
} from '@xmcl/frees-craft'
import { readdirSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { Inject, LauncherApp, LauncherAppKey } from '~/app'
import { InstanceService } from '~/instance'
import { ExposeServiceKey, ServiceStateManager, StatefulService } from '~/service'

@ExposeServiceKey(FreesCraftServiceKey)
export class FreesCraftService extends StatefulService<FreesCraftState> implements IFreesCraftService {
  private readonly store: FreesCraftStore

  constructor(
    @Inject(LauncherAppKey) app: LauncherApp,
    @Inject(ServiceStateManager) store: ServiceStateManager,
    @Inject(InstanceService) private readonly instances: InstanceService,
  ) {
    super(
      app,
      () => store.registerStatic(new FreesCraftState(), FreesCraftServiceKey),
      async () => {
        this.store.init()
        await this.reload()
      },
    )
    this.store = new FreesCraftStore(this.getAppDataPath())
  }

  async getFreesCraftState(): Promise<SharedState<FreesCraftState>> {
    await this.initialize()
    return this.state
  }

  async refresh(): Promise<void> {
    await this.initialize()
    await this.reload()
  }

  async completeSetup(displayName: string): Promise<FreesCraftIdentity> {
    await this.initialize()
    this.store.completeSetup(displayName)
    await this.reload()
    return mapIdentity(this.store.getPublicIdentity())
  }

  async updateDisplayName(displayName: string): Promise<FreesCraftIdentity> {
    await this.initialize()
    const identity = mapIdentity(this.store.updateDisplayName(displayName))
    this.state.identitySet(identity)
    return identity
  }

  async createRoom(input: FreesCraftCreateRoomInput): Promise<FreesCraftRoomSummary> {
    await this.initialize()
    const room = this.store.createOwnedRoom({
      name: input.name,
      authMode: input.authMode,
      rules: input.rules ? { ...input.rules } : undefined,
      hostPolicy: input.hostPolicy ? { ...input.hostPolicy } : undefined,
    })
    await this.reload()
    return mapSummary(this.store.summarize(room))
  }

  async getRoom(roomId: string): Promise<FreesCraftRoomDetail> {
    await this.initialize()
    const room = this.store.getRoom(roomId)
    return mapDetail(room, room.state.localRole === 'owner', this.store.getPublicIdentity().deviceId)
  }

  async createInvite(roomId: string, input: FreesCraftCreateInviteInput): Promise<FreesCraftInviteSummary> {
    await this.initialize()
    const invite = this.store.createRoomInvite(roomId, {
      role: input.role,
      canHost: input.canHost,
      canBackup: input.canBackup,
      expiresAt: input.expiresAt === null
        ? null
        : input.expiresAt
          ? new Date(input.expiresAt)
          : undefined,
    })
    return mapInvite(invite, true)
  }

  async revokeInvite(roomId: string, inviteId: string): Promise<void> {
    await this.initialize()
    this.store.revokeInvite(roomId, inviteId)
  }

  async updateRules(roomId: string, rules: Partial<FreesCraftRules>): Promise<FreesCraftRoomSummary> {
    await this.initialize()
    const room = this.store.updateRules(roomId, rules)
    await this.reload()
    return mapSummary(this.store.summarize(room))
  }

  async updateHostPolicy(roomId: string, policy: Partial<import('@xmcl/runtime-api').FreesCraftHostPolicy>): Promise<FreesCraftRoomSummary> {
    await this.initialize()
    const room = this.store.updateHostPolicy(roomId, policy)
    await this.reload()
    return mapSummary(this.store.summarize(room))
  }

  async updateRoomName(roomId: string, name: string): Promise<FreesCraftRoomSummary> {
    await this.initialize()
    const room = this.store.updateName(roomId, name)
    await this.reload()
    return mapSummary(this.store.summarize(room))
  }

  async addMember(roomId: string, member: FreesCraftMember): Promise<FreesCraftRoomSummary> {
    await this.initialize()
    const room = this.store.addMember(roomId, mapMemberInput(member))
    await this.reload()
    return mapSummary(this.store.summarize(room))
  }

  async revokeMember(roomId: string, deviceId: string): Promise<FreesCraftRoomSummary> {
    await this.initialize()
    const room = this.store.revokeMember(roomId, deviceId)
    await this.reload()
    return mapSummary(this.store.summarize(room))
  }

  async getPack(roomId: string): Promise<FreesCraftPackSummary | null> {
    await this.initialize()
    const pack = this.store.latestPack(roomId)
    return pack ? mapPack(pack) : null
  }

  async publishPack(
    roomId: string,
    instancePath: string,
    minecraft: string,
    loader: PackLoader,
  ): Promise<FreesCraftPackPublishResult> {
    await this.initialize()
    await this.assertInstance(instancePath)
    if (!/^[0-9A-Za-z._+-]{1,32}$/.test(minecraft)) throw new Error('pack_minecraft_invalid')
    const scan = scanPackDirectory(instancePath)
    const pack = this.store.publishPack(roomId, { minecraft, loader }, scan.files)
    await this.reload()
    return { pack: mapPack(pack), skipped: scan.skipped }
  }

  async diffPack(roomId: string, instancePath: string): Promise<FreesCraftPackDiff> {
    await this.initialize()
    await this.assertInstance(instancePath)
    const pack = this.store.latestPack(roomId)
    if (!pack) throw new Error('pack_not_published')
    verifyPack(pack)
    const diff = diffPackCore(pack, scanPackDirectory(instancePath))
    return {
      ok: diff.ok,
      missing: diff.entries.filter((entry) => entry.action === 'missing').length,
      reuse: diff.entries.filter((entry) => entry.action === 'reuse').length,
      update: diff.entries.filter((entry) => entry.action === 'update').length,
      missingBytes: diff.missingBytes,
      reuseBytes: diff.reuseBytes,
      updateBytes: diff.updateBytes,
      totalBytes: diff.totalBytes,
      extra: diff.extra,
      entries: diff.entries.map((entry) => ({
        path: entry.path,
        action: entry.action,
        reuseFrom: entry.reuseFrom,
        bytes: entry.bytes,
      })),
    }
  }

  async getHostStatus(roomId: string): Promise<FreesCraftHostStatus | null> {
    await this.initialize()
    const room = this.store.getRoom(roomId)
    const lease = loadHostLease(this.getAppDataPath(), roomId)
    if (!lease) return null
    const holder = room.manifest.members.find((member) => member.deviceId === lease.holderDeviceId)
    return {
      term: lease.term,
      holderDeviceId: lease.holderDeviceId,
      holderGameName: holder?.gameName,
      committedSnapshotDigest: lease.committedSnapshotDigest,
      committedSequence: lease.committedSequence,
      updatedAt: lease.updatedAt,
    }
  }

  async claimInitialHost(roomId: string, confirm: boolean): Promise<FreesCraftHostStatus> {
    await this.initialize()
    if (!confirm) throw new Error('host_claim_not_confirmed')
    const room = this.store.getRoom(roomId)
    const summary = this.store.summarize(room)
    if (!summary.canHost) throw new Error('host_not_authorized')
    const existing = loadHostLease(this.getAppDataPath(), roomId)
    if (existing) throw new Error('host_lease_already_exists')
    const identity = this.store.getIdentity()
    const lease = createHostLease(roomId, identity, room.manifest.revision)
    saveHostLease(this.getAppDataPath(), lease)
    return {
      term: lease.term,
      holderDeviceId: lease.holderDeviceId,
      holderGameName: identity.gameName,
      committedSnapshotDigest: lease.committedSnapshotDigest,
      committedSequence: lease.committedSequence,
      updatedAt: lease.updatedAt,
    }
  }

  async listWorlds(instancePath: string): Promise<Array<{ name: string }>> {
    await this.initialize()
    await this.assertInstance(instancePath)
    const saves = resolve(instancePath, 'saves')
    try {
      return readdirSync(saves, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
        .map((entry) => ({ name: entry.name }))
        .sort((a, b) => a.name.localeCompare(b.name))
    } catch {
      return []
    }
  }

  async listSnapshots(roomId: string): Promise<FreesCraftSnapshotSummary[]> {
    await this.initialize()
    this.store.getRoom(roomId)
    return this.mapSnapshots(roomId)
  }

  async createSnapshot(
    roomId: string,
    instancePath: string,
    worldName: string,
    note: string,
    confirmedStopped: boolean,
  ): Promise<FreesCraftSnapshotCreateResult> {
    await this.initialize()
    if (!confirmedStopped) throw new Error('server_must_be_stopped')
    await this.assertInstance(instancePath)
    const room = this.store.getRoom(roomId)
    const summary = this.store.summarize(room)
    if (!summary.canBackup && summary.localRole !== 'owner') throw new Error('backup_not_authorized')
    const worldDir = this.resolveWorldDir(instancePath, worldName)
    const existing = listWorldSnapshots(this.worldStore(roomId))
    const latest = existing[0]
    const created = createWorldSnapshot({
      sourceDir: worldDir,
      storeDir: this.worldStore(roomId),
      roomId,
      sequence: (latest?.sequence ?? 0) + 1,
      parentDigest: latest?.digest ?? null,
      packDigest: room.manifest.packDigest,
      host: this.store.getIdentity(),
      note: note.trim().slice(0, 200) || undefined,
    })
    return { snapshot: this.mapSnapshot(created.snapshot, created.digest) }
  }

  async restoreSnapshot(
    roomId: string,
    snapshotDigest: string,
    instancePath: string,
    worldName: string,
    confirmRestore: boolean,
  ): Promise<{ backup?: string }> {
    await this.initialize()
    if (!confirmRestore) throw new Error('restore_not_confirmed')
    await this.assertInstance(instancePath)
    const room = this.store.getRoom(roomId)
    const summary = this.store.summarize(room)
    if (!summary.canHost && summary.localRole !== 'owner') throw new Error('host_not_authorized')
    const match = listWorldSnapshots(this.worldStore(roomId)).find((snapshot) => snapshot.digest === snapshotDigest)
    if (!match) throw new Error('snapshot_not_found')
    const worldDir = this.resolveWorldDir(instancePath, worldName)
    return restoreWorldSnapshot({
      snapshotFile: match.file,
      storeDir: this.worldStore(roomId),
      targetDir: worldDir,
      keepBackup: true,
    })
  }

  async joinWithInvite(code: string): Promise<FreesCraftJoinResult> {
    await this.initialize()
    const joined = this.store.joinWithInvite(code.trim())
    await this.reload()
    return {
      room: mapSummary(this.store.summarize(joined.room)),
      member: mapMember(joined.member),
      provisional: joined.provisional,
    }
  }

  async leaveRoom(roomId: string): Promise<void> {
    await this.initialize()
    this.store.leaveRoom(roomId)
    await this.reload()
  }

  private worldStore(roomId: string) {
    return this.getAppDataPath('worlds', roomId)
  }

  private mapSnapshots(roomId: string): FreesCraftSnapshotSummary[] {
    return listWorldSnapshots(this.worldStore(roomId)).map((snapshot) => ({
      digest: snapshot.digest,
      sequence: snapshot.sequence,
      parentDigest: snapshot.parentDigest,
      files: snapshot.files,
      bytes: snapshot.bytes,
      createdAt: snapshot.createdAt,
      note: snapshot.note,
    }))
  }

  private mapSnapshot(snapshot: SignedWorldSnapshot, digest: string): FreesCraftSnapshotSummary {
    return {
      digest,
      sequence: snapshot.sequence,
      parentDigest: snapshot.parentDigest,
      files: snapshot.files.length,
      bytes: snapshot.files.reduce((sum, file) => sum + file.bytes, 0),
      createdAt: snapshot.createdAt,
      note: snapshot.note,
    }
  }

  private resolveWorldDir(instancePath: string, worldName: string) {
    if (!worldName || worldName.length > 128 || /[\u0000\/\\]/.test(worldName) || worldName === '.' || worldName === '..') {
      throw new Error('world_name_invalid')
    }
    const saves = resolve(instancePath, 'saves')
    const world = resolve(saves, worldName)
    if (!world.startsWith(saves + sep)) throw new Error('world_path_escape')
    return world
  }

  private async assertInstance(instancePath: string) {
    const resolved = resolve(instancePath)
    const state = await this.instances.getSharedInstancesState()
    if (!state.instances.some((instance) => resolve(instance.path) === resolved)) {
      throw new Error('instance_not_found')
    }
  }

  private async reload() {
    const identity = mapIdentity(this.store.getPublicIdentity())
    const list = this.store.listRooms()
    this.state.identitySet(identity)
    this.state.roomsSet(list.rooms.map((room) => mapSummary(room)), list.invalid)
    this.state.initializedSet(true)
    this.state.needsSetupSet(this.store.needsSetup())
  }
}

function mapPack(pack: SignedPackManifest): FreesCraftPackSummary {
  return {
    roomId: pack.roomId,
    revision: pack.revision,
    digest: packDigest(pack),
    parentDigest: pack.parentDigest,
    minecraft: pack.minecraft,
    loader: pack.loader,
    files: pack.files.map((file) => ({
      path: file.path,
      sha256: file.sha256,
      bytes: file.bytes,
      side: file.side,
      required: file.required,
      redistribution: file.redistribution,
    })),
    bytes: pack.files.reduce((sum, file) => sum + file.bytes, 0),
    createdAt: pack.createdAt,
  }
}

function mapIdentity(identity: ReturnType<FreesCraftStore['getPublicIdentity']>): FreesCraftIdentity {
  return {
    deviceId: identity.deviceId,
    gameName: identity.gameName,
    displayName: identity.displayName,
    offlineUuid: identity.offlineUuid,
    publicKey: identity.publicKey,
  }
}

function mapSummary(summary: RoomSummary): FreesCraftRoomSummary {
  return {
    roomId: summary.roomId,
    name: summary.name,
    revision: summary.revision,
    authMode: summary.authMode,
    ownerDeviceId: summary.ownerDeviceId,
    memberCount: summary.memberCount,
    role: summary.role,
    canHost: summary.canHost,
    canBackup: summary.canBackup,
    packDigest: summary.packDigest,
    updatedAt: summary.updatedAt,
    localRole: summary.localRole,
    provisional: summary.provisional,
  }
}

function mapMember(member: RoomMember): FreesCraftMember {
  return {
    deviceId: member.deviceId,
    publicKey: member.publicKey,
    gameName: member.gameName,
    offlineUuid: member.offlineUuid,
    displayName: member.displayName,
    role: member.role,
    canHost: member.canHost,
    canBackup: member.canBackup,
    inviteId: member.inviteId,
  }
}

function mapMemberInput(member: FreesCraftMember): RoomMember {
  if (!member || typeof member !== 'object') throw new Error('member_invalid')
  return {
    deviceId: member.deviceId,
    publicKey: member.publicKey,
    gameName: member.gameName,
    offlineUuid: member.offlineUuid,
    displayName: member.displayName,
    role: member.role,
    canHost: member.canHost,
    canBackup: member.canBackup,
    inviteId: member.inviteId,
  }
}

function mapInvite(invite: StoredInvite, includeCode: boolean): FreesCraftInviteSummary {
  return {
    inviteId: invite.inviteId,
    createdAt: invite.createdAt,
    expiresAt: invite.expiresAt,
    revoked: invite.revoked,
    code: includeCode ? invite.code : undefined,
  }
}

function mapDetail(room: StoredRoom, includeCodes: boolean, localDeviceId: string): FreesCraftRoomDetail {
  const local = room.manifest.members.find((member) => member.deviceId === localDeviceId)
  return {
    summary: mapSummary({
      roomId: room.manifest.roomId,
      name: room.manifest.name,
      revision: room.manifest.revision,
      authMode: room.manifest.authMode,
      ownerDeviceId: room.manifest.members.find((member) => member.role === 'owner')?.deviceId ?? '',
      memberCount: room.manifest.members.length,
      role: local?.role ?? 'member',
      canHost: local?.canHost ?? false,
      canBackup: local?.canBackup ?? false,
      packDigest: room.manifest.packDigest,
      updatedAt: room.manifest.updatedAt,
      localRole: room.state.localRole,
      provisional: room.state.provisional ?? false,
    }),
    rules: room.manifest.rules,
    hostPolicy: room.manifest.hostPolicy,
    members: room.manifest.members.map(mapMember),
    invites: room.state.invites.map((invite) => mapInvite(invite, includeCodes)),
    createdAt: room.manifest.createdAt,
    updatedAt: room.manifest.updatedAt,
    ownerPublicKey: room.manifest.ownerPublicKey,
    revokedDeviceIds: room.manifest.revokedDeviceIds,
    revokedInviteIds: room.manifest.revokedInviteIds,
  }
}
