export function floatingMenuPosition(anchor: { right: number; top: number; bottom: number }, size: { width: number; height: number }, viewport: { width: number; height: number }) {
  const edge = 8, gap = 6
  const width = Math.min(size.width, Math.max(0, viewport.width - edge * 2))
  const height = Math.min(size.height, Math.max(0, viewport.height - edge * 2))
  const below = anchor.bottom + gap
  const above = anchor.top - height - gap
  const preferred = below + height <= viewport.height - edge ? below : above
  return {
    left: Math.max(edge, Math.min(anchor.right - width, viewport.width - width - edge)),
    top: Math.max(edge, Math.min(preferred, viewport.height - height - edge)),
    maxHeight: Math.max(0, viewport.height - edge * 2),
    maxWidth: Math.max(0, viewport.width - edge * 2),
  }
}
