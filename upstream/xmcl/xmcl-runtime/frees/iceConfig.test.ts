import { describe, expect, it } from 'vitest'
import { DEFAULT_STUN_URLS, normalizeIceUrls, sanitizeTurnUsername, validateTurnCredential } from './iceConfig'

describe('iceConfig', () => {
  it('normalizes multiple STUN URLs', () => {
    expect(normalizeIceUrls(' stun:a.example:3478, stuns:b.example ', ['stun', 'stuns']))
      .toBe('stun:a.example:3478,stuns:b.example')
    expect(normalizeIceUrls('', ['stun'])).toBe('')
  })

  it('accepts the built-in public STUN list without user configuration', () => {
    expect(normalizeIceUrls(DEFAULT_STUN_URLS, ['stun', 'stuns']).split(',')).toHaveLength(2)
  })

  it('rejects non-ICE schemes', () => {
    expect(() => normalizeIceUrls('http://evil.example', ['stun', 'stuns'])).toThrow('ice_config_invalid')
    expect(() => normalizeIceUrls('turn:a.example', ['stun', 'stuns'])).toThrow('ice_config_invalid')
    expect(() => normalizeIceUrls('file:///etc/passwd', ['turn', 'turns'])).toThrow('ice_config_invalid')
  })

  it('rejects control characters, quotes and too many entries', () => {
    expect(() => normalizeIceUrls('stun:a.example\nX: y', ['stun'])).toThrow()
    expect(() => normalizeIceUrls('stun:a.example/"><script>', ['stun'])).toThrow()
    expect(() => normalizeIceUrls(Array.from({ length: 9 }, (_, i) => `stun:a${i}`).join(','), ['stun'])).toThrow()
  })

  it('bounds and sanitizes TURN usernames', () => {
    expect(sanitizeTurnUsername('  user  ')).toBe('user')
    expect(sanitizeTurnUsername('x'.repeat(200))).toHaveLength(128)
    expect(() => sanitizeTurnUsername('bad\nname')).toThrow()
  })

  it('bounds TURN credentials and rejects newlines', () => {
    expect(validateTurnCredential('secret')).toBe('secret')
    expect(() => validateTurnCredential('x'.repeat(513))).toThrow()
    expect(() => validateTurnCredential('line\nbreak')).toThrow()
  })
})
