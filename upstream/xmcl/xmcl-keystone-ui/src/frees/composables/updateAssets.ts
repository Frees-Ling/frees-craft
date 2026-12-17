export interface UpdateAssetLike {
  name: string
  bytes?: number
}

export type UpdatePlatform = 'win32' | 'darwin' | 'linux'
export type UpdateArch = 'x64' | 'arm64'

/**
 * Pick the signed installer for this host. Windows prefers the NSIS setup over
 * the portable exe; macOS prefers DMG and falls back to ZIP; Linux uses the
 * AppImage. Assets for other platforms/arches are never selected.
 */
export function selectUpdateAsset(
  assets: readonly UpdateAssetLike[],
  platform: UpdatePlatform,
  arch: UpdateArch,
): UpdateAssetLike | undefined {
  const suffix = (value: string) => assets.find(asset => asset.name.toLowerCase().endsWith(value))
  if (platform === 'win32') return suffix(`-win-${arch}-setup.exe`) ?? suffix(`-win-${arch}-portable.exe`)
  if (platform === 'darwin') {
    return assets.find(asset => {
      const name = asset.name.toLowerCase()
      return name.endsWith(`-${arch}.dmg`) && !/-(?:win|linux)-(?:arm64|x64)\.dmg$/.test(name)
    }) ?? suffix(`-darwin-${arch}.zip`)
  }
  return suffix(`-linux-${arch}.appimage`) ?? (arch === 'x64' ? suffix('-linux-x86_64.appimage') : undefined)
}
