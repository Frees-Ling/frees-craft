import { describe, expect, it } from 'vitest'
import { AUTHORITY_MICROSOFT, type UserProfile } from '@xmcl/runtime-api'
import { accountStatus, canUploadAccountSkin, skinImportName } from './accountManagement'

const user: UserProfile = { id: 'account', username: 'player', authority: AUTHORITY_MICROSOFT, expiredAt: 2000, invalidated: false, selectedProfile: 'profile', profiles: { profile: { id: 'profile', name: 'Player', textures: { SKIN: { url: '' } }, uploadable: ['skin'] } } }
describe('account skin capability boundaries', () => {
  it('requires an unexpired official profile explicitly permitting skin upload', () => {
    expect(canUploadAccountSkin(user, 1000)).toBe(true)
    expect(canUploadAccountSkin({ ...user, invalidated: true }, 1000)).toBe(false)
    expect(canUploadAccountSkin(user, 2000)).toBe(false)
    expect(canUploadAccountSkin({ ...user, authority: 'offline' }, 1000)).toBe(false)
    expect(canUploadAccountSkin({ ...user, authority: 'https://unverified.invalid' }, 1000)).toBe(false)
    expect(canUploadAccountSkin({ ...user, selectedProfile: 'missing' }, 1000)).toBe(false)
    expect(canUploadAccountSkin({ ...user, profiles: { profile: { ...user.profiles.profile, uploadable: [] } } }, 1000)).toBe(false)
  })
  it('does not present expired or invalidated credentials as authenticated', () => {
    expect(accountStatus(user, 2000)).toBe('需要重新认证')
    expect(accountStatus({ ...user, invalidated: true }, 1000)).toBe('需要重新认证')
    expect(accountStatus(user, 1000)).toBe('凭据尚未过期')
  })
  it('derives skin names from both supported desktop path formats', () => {
    expect(skinImportName('C:\\Users\\Player\\Alex.PNG')).toBe('Alex')
    expect(skinImportName('/Users/player/Steve.png')).toBe('Steve')
    expect(skinImportName('/tmp/.png')).toBe('本地皮肤')
  })
})
