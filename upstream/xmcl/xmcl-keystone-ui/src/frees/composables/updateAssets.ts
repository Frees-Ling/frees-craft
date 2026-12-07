export interface UpdateAssetLike {
  name: string
  bytes?: number
}

export type UpdatePlatform = 'win32' | 'darwin' | 'linux'
export type UpdateArch = 'x64' | 'arm64'

function isInstaller(name: string) {
  return /\.(exe|dmg|zip|AppImage)$/i.test(name)
}

function matchesArch(name: string, arch: UpdateArch) {
  if (arch === 'arm64') return /(?:^|[-_.])arm64(?:[-_.]|$)/i.test(name) || /aarch64/i.test(name)
  return /(?:^|[-_.])x64(?:[-_.]|$)/i.test(name) || /(?:^|[-_.])x86_64(?:[-_.]|$)/i.test(name)
}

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
  const installers = assets.filter(asset => isInstaller(asset.name))
  if (platform === 'win32') {
    const setups = installers.filter(asset => /-win-(?:x64|arm64)-setup\.exe$/i.test(asset.name))
    return setups.find(asset => matchesArch(asset.name, arch))
      ?? installers.find(asset => /-win-(?:x64|arm64)-portable\.exe$/i.test(asset.name) && matchesArch(asset.name, arch))
  }
  if (platform === 'darwin') {
    const mac = installers.filter(asset => /-(?:(?:mac|darwin)-)?(?:x64|arm64)\.(?:dmg|zip)$/i.test(asset.name))
    const forArch = mac.filter(asset => matchesArch(asset.name, arch))
    return forArch.find(asset => asset.name.toLowerCase().endsWith('.dmg'))
      ?? forArch.find(asset => asset.name.toLowerCase().endsWith('.zip'))
  }
  const linux = installers.filter(asset => /-linux-(?:x64|x86_64|arm64)\.AppImage$/i.test(asset.name))
  return linux.find(asset => matchesArch(asset.name, arch))
}
