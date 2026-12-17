import { describe, expect, it, vi } from 'vitest'
import { AUTHORITY_MICROSOFT, type UserProfile } from '@xmcl/runtime-api'
import { resolveGameLaunchUser } from './gameLaunchUser'

const identity = { deviceId: 'device-a', gameName: 'FreesDevice', offlineUuid: '00000000-0000-3000-8000-000000000001' }
const official = (): UserProfile => ({ id: 'saved-user', username: 'player', authority: AUTHORITY_MICROSOFT, invalidated: false, expiredAt: Date.now() + 60_000, selectedProfile: '123456781234123412341234567890ab', profiles: { '123456781234123412341234567890ab': { id: '123456781234123412341234567890ab', name: 'OfficialPlayer', textures: { SKIN: { url: '' } } } } })
const access = (user = official()) => ({ getUser: vi.fn(async () => user), refresh: vi.fn(async () => user), hasToken: vi.fn(async () => true) })

describe('game account launch separation', () => {
  it('keeps selected official accounts from renaming an offline room identity', async () => {
    const accounts = access()
    const user = await resolveGameLaunchUser(identity, 'saved-user', { authMode: 'offline-private', boundGameName: identity.gameName }, accounts)
    expect(user.profiles[user.selectedProfile]).toMatchObject({ name: identity.gameName, id: identity.offlineUuid })
    expect(user.authority).toBe('')
    expect(accounts.refresh).not.toHaveBeenCalled()
    expect(accounts.getUser).not.toHaveBeenCalled()
  })
  it('defaults singleplayer to device offline identity unless the user explicitly chooses an account', async () => {
    const accounts = access()
    const user = await resolveGameLaunchUser(identity, undefined, undefined, accounts)
    expect(user.selectedProfile).toBe(identity.offlineUuid)
    expect(accounts.refresh).not.toHaveBeenCalled()
  })
  it('refreshes the actual selected official account and requires secret-store credentials', async () => {
    const accounts = access()
    expect((await resolveGameLaunchUser(identity, 'saved-user', undefined, accounts)).id).toBe('saved-user')
    expect(accounts.refresh).toHaveBeenCalledWith('saved-user')
    expect(accounts.hasToken).toHaveBeenCalledOnce()
    accounts.hasToken.mockResolvedValue(false)
    await expect(resolveGameLaunchUser(identity, 'saved-user', undefined, accounts)).rejects.toThrow('token_missing')
  })
  it('rejects invalid, expired, missing-profile and substituted credentials', async () => {
    for (const user of [
      { ...official(), invalidated: true },
      { ...official(), expiredAt: 0 },
      { ...official(), expiredAt: Number.NaN },
      { ...official(), expiredAt: Number.POSITIVE_INFINITY },
      { ...official(), profiles: { [official().selectedProfile]: { ...official().profiles[official().selectedProfile], id: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } } },
      { ...official(), selectedProfile: 'missing' },
      { ...official(), id: 'other-user' },
    ]) await expect(resolveGameLaunchUser(identity, 'saved-user', undefined, access(user))).rejects.toThrow('invalid_relogin')
  })
  it('requires official credentials and an existing signed room name binding', async () => {
    const room = { authMode: 'official-online' as const, boundGameName: identity.gameName }
    await expect(resolveGameLaunchUser(identity, undefined, room, access())).rejects.toThrow('official_game_account_required')
    await expect(resolveGameLaunchUser(identity, 'saved-user', room, access())).rejects.toThrow('binding_required')
    const accounts = access()
    const user = await resolveGameLaunchUser(identity, 'saved-user', { ...room, boundGameName: 'OfficialPlayer' }, accounts)
    expect(user.authority).toBe(AUTHORITY_MICROSOFT)
    await expect(resolveGameLaunchUser(identity, 'saved-user', undefined, access({ ...official(), authority: 'https://unauthorized.example' }))).rejects.toThrow('official_game_account_required')
  })
})
