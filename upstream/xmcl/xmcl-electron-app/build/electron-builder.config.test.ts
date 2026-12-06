import { describe, expect, it } from 'vitest'
import { config } from './electron-builder.config'

describe('Frees Craft packaging', () => {
  it('uses the Frees Craft identity and deep link', () => {
    expect(config.productName).toBe('Frees Craft')
    expect(config.appId).toBe('com.freescraft.launcher')
    expect(config.protocols?.schemes).toContain('freescraft')
    expect(config.artifactName).toBe('frees-craft-${version}-${platform}-${arch}.${ext}')
  })

  it('publishes only to the private Frees Craft repository', () => {
    expect(config.publish).toEqual([{
      provider: 'github',
      owner: 'Frees-Ling',
      repo: 'frees-craft',
      private: true,
    }])
  })

  it('declares local network access for Frees Craft and Minecraft', () => {
    expect(config.mac.extendInfo.NSLocalNetworkUsageDescription).toBe(
      'Frees Craft and Minecraft need access to your local network to discover and connect to LAN games and servers.',
    )
  })

  it('ships unsigned macOS DMG and ZIP for both architectures', () => {
    expect(config.mac.identity).toBeNull()
    expect(config.mac.hardenedRuntime).toBe(false)
    const targets = config.mac.target as Array<{ target: string; arch: string[] }>
    expect(targets.map((target) => target.target).sort()).toEqual(['dmg', 'zip'])
    for (const target of targets) expect(target.arch.sort()).toEqual(['arm64', 'x64'])
  })

  it('ships Windows x64 NSIS and portable builds', () => {
    expect(config.win.target).toEqual([
      { target: 'nsis', arch: ['x64'] },
      { target: 'portable', arch: ['x64'] },
    ])
    expect(config.nsis).toMatchObject({
      oneClick: false,
      perMachine: false,
      allowToChangeInstallationDirectory: true,
    })
    expect(config.portable?.artifactName).toContain('portable')
  })

  it('ships Linux AppImage without legacy deb/rpm scripts', () => {
    expect(config.linux.target).toEqual([{ target: 'AppImage', arch: ['x64', 'arm64'] }])
    expect(config.linux.executableName).toBe('frees-craft')
    expect((config as Record<string, unknown>).deb).toBeUndefined()
    expect((config as Record<string, unknown>).rpm).toBeUndefined()
    expect((config as Record<string, unknown>).pacman).toBeUndefined()
  })
})
