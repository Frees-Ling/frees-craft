export type UpdateChannelName = 'stable' | 'beta' | 'alpha'

/**
 * Strict channel selection: a stable client never receives a prerelease, and a
 * beta client never receives an alpha build. Unknown prerelease types (rc, etc.)
 * are only visible through the alpha channel.
 */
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
