import { describe, expect, it } from 'vitest'
import { matchesUpdateChannel } from './updateChannel'

const stable = { prerelease: false, tag_name: 'v0.2.0' }
const alpha = { prerelease: true, tag_name: 'v0.3.0-alpha.1' }
const beta = { prerelease: true, tag_name: 'v0.3.0-beta.2' }
const rc = { prerelease: true, tag_name: 'v0.3.0-rc.1' }

describe('update channel selection', () => {
  it('stable only sees stable releases', () => {
    expect(matchesUpdateChannel(stable, 'stable')).toBe(true)
    expect(matchesUpdateChannel(alpha, 'stable')).toBe(false)
    expect(matchesUpdateChannel(beta, 'stable')).toBe(false)
  })

  it('beta sees beta but never alpha', () => {
    expect(matchesUpdateChannel(beta, 'beta')).toBe(true)
    expect(matchesUpdateChannel(alpha, 'beta')).toBe(false)
    expect(matchesUpdateChannel(stable, 'beta')).toBe(false)
  })

  it('alpha sees alpha and other prerelease types but not stable', () => {
    expect(matchesUpdateChannel(alpha, 'alpha')).toBe(true)
    expect(matchesUpdateChannel(rc, 'alpha')).toBe(true)
    expect(matchesUpdateChannel(stable, 'alpha')).toBe(false)
  })

  it('does not treat an unrelated prerelease as beta', () => {
    expect(matchesUpdateChannel(rc, 'beta')).toBe(false)
  })
})
