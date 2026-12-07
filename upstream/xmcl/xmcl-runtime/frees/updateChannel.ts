export type UpdateChannelName = 'stable' | 'beta' | 'alpha'

/**
 * Strict channel selection: a stable client never receives a prerelease, and a
 * beta client never receives an alpha build. Unknown prerelease types (rc, etc.)
 * are only visible through the alpha channel.
 */
/** Whether a signed asset name is an installer for this exact OS/arch. */
export function assetMatchesTarget(
  name: string,
  platform: 'win32' | 'darwin' | 'linux',
  arch: 'x64' | 'arm64',
): boolean {
  const archPattern = arch === 'arm64' ? /(?:^|[-_.])arm64(?:[-_.]|$)/i : /(?:^|[-_.])(?:x64|x86_64)(?:[-_.]|$)/i
  if (!archPattern.test(name)) return false
  if (platform === 'win32') return /-win-(?:x64|arm64)-(?:setup|portable)\.exe$/i.test(name)
  if (platform === 'darwin') return /-(?:arm64|x64)\.dmg$/i.test(name)
    || /-darwin-(?:x64|arm64)\.zip$/i.test(name)
  return /-linux-(?:x64|x86_64|arm64)\.AppImage$/i.test(name)
}

export function matchesUpdateChannel(
  release: { prerelease: boolean; tag_name: string },
  channel: UpdateChannelName,
): boolean {
  if (!release.prerelease) return channel === 'stable'
  const tag = release.tag_name.toLowerCase()
  if (channel === 'beta') return /-beta[.-]/.test(tag)
  if (channel === 'alpha') return /-alpha[.-]/.test(tag) || /-(rc|pre|dev)[.-]/.test(tag)
  return false
}
