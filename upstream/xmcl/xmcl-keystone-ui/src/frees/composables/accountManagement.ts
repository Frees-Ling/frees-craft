import { AUTHORITY_MICROSOFT, type UserProfile } from '@xmcl/runtime-api'

export function accountStatus(user: UserProfile, now = Date.now()) {
  if (user.authority === 'offline') return '本地游戏资料'
  if (user.invalidated || user.expiredAt <= now) return '需要重新认证'
  return '凭据尚未过期'
}

export function canUploadAccountSkin(user: UserProfile | undefined, now = Date.now()) {
  if (!user || user.authority !== AUTHORITY_MICROSOFT || user.invalidated || user.expiredAt <= now) return false
  return user.profiles[user.selectedProfile]?.uploadable?.includes('skin') === true
}

export function skinImportName(path: string) {
  return path.split(/[\\/]/).pop()?.replace(/\.png$/i, '').trim().slice(0, 64) || '本地皮肤'
}
