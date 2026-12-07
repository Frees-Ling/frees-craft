const controlOrUnsafe = /[\u0000-\u001f\u007f"'<>`\\]/

/**
 * Public STUN endpoints used when the user has not configured their own.
 * These are best-effort public services, not an availability guarantee; an
 * empty user value means "use these", not "disable STUN".
 */
export const DEFAULT_STUN_URLS = 'stun:stun.l.google.com:19302,stun:stun.cloudflare.com:3478'

/**
 * Normalize a comma/space separated ICE URL list and enforce the scheme
 * allow-list. This is a trust boundary: values reach libdatachannel, so reject
 * anything that is not a plain STUN/TURN URL.
 */
export function normalizeIceUrls(value: unknown, schemes: string[]): string {
  if (typeof value !== 'string') throw new Error('ice_config_invalid')
  const urls = value.split(/[\s,]+/).filter(Boolean)
  if (urls.length > 8) throw new Error('ice_config_invalid')
  for (const url of urls) {
    if (url.length > 500) throw new Error('ice_config_invalid')
    const scheme = /^([a-z]+):/i.exec(url)?.[1]?.toLowerCase()
    if (!scheme || !schemes.includes(scheme)) throw new Error('ice_config_invalid')
    if (controlOrUnsafe.test(url)) throw new Error('ice_config_invalid')
  }
  return urls.join(',')
}

export function sanitizeTurnUsername(value: unknown): string {
  if (typeof value !== 'string') throw new Error('ice_config_invalid')
  const username = value.trim().slice(0, 128)
  if (controlOrUnsafe.test(username)) throw new Error('ice_config_invalid')
  return username
}

export function validateTurnCredential(value: unknown): string {
  if (typeof value !== 'string') throw new Error('ice_config_invalid')
  if (value.length > 512 || controlOrUnsafe.test(value)) throw new Error('ice_config_invalid')
  return value
}
