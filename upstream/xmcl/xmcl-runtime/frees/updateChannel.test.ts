import { describe, expect, it } from 'vitest'
import { assetMatchesTarget, matchesUpdateChannel } from './updateChannel'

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

describe('update asset platform matching', () => {
  it('accepts only the host platform and architecture', () => {
    expect(assetMatchesTarget('frees-craft-0.1.0-alpha.13-arm64.dmg', 'darwin', 'arm64')).toBe(true)
    expect(assetMatchesTarget('frees-craft-0.1.0-alpha.13-arm64.dmg', 'darwin', 'x64')).toBe(false)
    expect(assetMatchesTarget('frees-craft-0.1.0-alpha.13-darwin-x64.zip', 'darwin', 'x64')).toBe(true)
    expect(assetMatchesTarget('frees-craft-0.1.0-alpha.13-darwin-x64.zip', 'darwin', 'arm64')).toBe(false)
    expect(assetMatchesTarget('frees-craft-0.1.0-alpha.13-win-x64-setup.exe', 'win32', 'x64')).toBe(true)
    expect(assetMatchesTarget('frees-craft-0.1.0-alpha.13-win-x64-portable.exe', 'win32', 'x64')).toBe(true)
    expect(assetMatchesTarget('frees-craft-0.1.0-alpha.13-win-arm64-setup.exe', 'win32', 'x64')).toBe(false)
    expect(assetMatchesTarget('frees-craft-0.1.0-alpha.13-linux-x86_64.AppImage', 'linux', 'x64')).toBe(true)
    expect(assetMatchesTarget('frees-craft-0.1.0-alpha.13-linux-arm64.AppImage', 'linux', 'arm64')).toBe(true)
  })

  it('rejects metadata and cross-platform files', () => {
    expect(assetMatchesTarget('update-manifest.json', 'darwin', 'arm64')).toBe(false)
    expect(assetMatchesTarget('frees-craft-0.1.0-alpha.13-win-x64-setup.exe', 'darwin', 'x64')).toBe(false)
  })
})
