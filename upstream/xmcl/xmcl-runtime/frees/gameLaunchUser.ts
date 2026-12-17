import { AUTHORITY_MICROSOFT, type UserProfile } from '@xmcl/runtime-api'

interface DeviceIdentity { deviceId: string; gameName: string; offlineUuid: string }
interface AccountAccess {
  getUser(userId: string): Promise<UserProfile | undefined>
  refresh(userId: string): Promise<UserProfile>
  hasToken(user: UserProfile): Promise<boolean>
}

/** Device room identity and Minecraft authentication are intentionally separate. */
export async function resolveGameLaunchUser(
  identity: DeviceIdentity,
  userId: string | undefined,
  room: { authMode: 'offline-private' | 'official-online'; boundGameName: string } | undefined,
  accounts: AccountAccess,
): Promise<UserProfile> {
  if (room?.authMode === 'offline-private' || (!room && !userId)) {
    return {
      id: identity.deviceId,
      username: identity.gameName,
      invalidated: false,
      authority: '',
      expiredAt: -1,
      profiles: { [identity.offlineUuid]: { id: identity.offlineUuid, name: identity.gameName, textures: { SKIN: { url: '' } } } },
      selectedProfile: identity.offlineUuid,
      avatar: '',
    }
  }
  if (!userId) throw new Error('official_game_account_required')
  const saved = await accounts.getUser(userId)
  if (!saved || saved.authority !== AUTHORITY_MICROSOFT) throw new Error('official_game_account_required')
  const user = await accounts.refresh(userId)
  const profile = user.profiles?.[user.selectedProfile]
  if (user.id !== userId || user.authority !== AUTHORITY_MICROSOFT || user.invalidated ||
    !Number.isFinite(user.expiredAt) || user.expiredAt <= Date.now() || !profile ||
    typeof profile.id !== 'string' || typeof profile.name !== 'string' ||
    !/^(?:[0-9a-f]{32}|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.test(profile.id) ||
    profile.id.replaceAll('-', '').toLowerCase() !== user.selectedProfile.replaceAll('-', '').toLowerCase() ||
    !/^[A-Za-z0-9_]{1,16}$/.test(profile.name)) {
    throw new Error('game_account_invalid_relogin_required')
  }
  if (!await accounts.hasToken(user)) throw new Error('game_account_token_missing')
  // The signed room member must authorize this login name. Never rewrite the
  // permanent offline name or weaken the existing device-bound gateway.
  if (room && profile.name !== room.boundGameName) throw new Error('room_official_account_binding_required')
  return user
}
