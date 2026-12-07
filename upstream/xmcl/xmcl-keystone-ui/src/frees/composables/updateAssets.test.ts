import { describe, expect, it } from 'vitest'
import { selectUpdateAsset } from './updateAssets'

const assets = [
  { name: 'frees-craft-0.1.0-win-x64-setup.exe' },
  { name: 'frees-craft-0.1.0-win-x64-portable.exe' },
  { name: 'frees-craft-0.1.0-win-arm64-setup.exe' },
  { name: 'frees-craft-0.1.0-arm64.dmg' },
  { name: 'frees-craft-0.1.0-darwin-arm64.zip' },
  { name: 'frees-craft-0.1.0-x64.dmg' },
  { name: 'frees-craft-0.1.0-linux-x86_64.AppImage' },
  { name: 'latest.yml' },
  { name: 'frees-craft-0.1.0-win-x64-setup.exe.blockmap' },
]

describe('selectUpdateAsset', () => {
  it('prefers the Windows NSIS setup for the matching arch', () => {
    expect(selectUpdateAsset(assets, 'win32', 'x64')?.name).toBe('frees-craft-0.1.0-win-x64-setup.exe')
    expect(selectUpdateAsset(assets, 'win32', 'arm64')?.name).toBe('frees-craft-0.1.0-win-arm64-setup.exe')
  })

  it('falls back to the portable Windows exe', () => {
    expect(selectUpdateAsset([{ name: 'frees-craft-0.1.0-win-x64-portable.exe' }], 'win32', 'x64')?.name)
      .toBe('frees-craft-0.1.0-win-x64-portable.exe')
  })

  it('prefers macOS DMG and falls back to ZIP', () => {
    expect(selectUpdateAsset(assets, 'darwin', 'arm64')?.name).toBe('frees-craft-0.1.0-arm64.dmg')
    expect(selectUpdateAsset([{ name: 'frees-craft-0.1.0-darwin-x64.zip' }], 'darwin', 'x64')?.name)
      .toBe('frees-craft-0.1.0-darwin-x64.zip')
  })

  it('selects the Linux AppImage for the matching arch', () => {
    expect(selectUpdateAsset(assets, 'linux', 'x64')?.name).toBe('frees-craft-0.1.0-linux-x86_64.AppImage')
    expect(selectUpdateAsset(assets, 'linux', 'arm64')).toBeUndefined()
  })

  it('never selects metadata or another platform/arch', () => {
    expect(selectUpdateAsset([{ name: 'latest.yml' }, { name: 'frees-craft-0.1.0-win-arm64-setup.exe' }], 'win32', 'x64'))
      .toBeUndefined()
    expect(selectUpdateAsset([], 'darwin', 'arm64')).toBeUndefined()
  })
})
