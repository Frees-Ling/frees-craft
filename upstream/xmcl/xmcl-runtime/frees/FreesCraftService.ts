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
  type FreesCraftRoomDetail,
  type FreesCraftRoomSummary,
  type FreesCraftRules,
  type SharedState,
} from '@xmcl/runtime-api'
import {
  FreesCraftStore,
  type RoomMember,
  type RoomSummary,
  type StoredInvite,
  type StoredRoom,
} from '@xmcl/frees-craft'
import { Inject, LauncherApp, LauncherAppKey } from '~/app'
import { ExposeServiceKey, ServiceStateManager, StatefulService } from '~/service'

@ExposeServiceKey(FreesCraftServiceKey)
export class FreesCraftService extends StatefulService<FreesCraftState> implements IFreesCraftService {
  private readonly store: FreesCraftStore

  constructor(
    @Inject(LauncherAppKey) app: LauncherApp,
    @Inject(ServiceStateManager) store: ServiceStateManager,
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

  private async reload() {
    const identity = mapIdentity(this.store.getPublicIdentity())
    const list = this.store.listRooms()
    this.state.identitySet(identity)
    this.state.roomsSet(list.rooms.map((room) => mapSummary(room)), list.invalid)
    this.state.initializedSet(true)
    this.state.needsSetupSet(this.store.needsSetup())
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
