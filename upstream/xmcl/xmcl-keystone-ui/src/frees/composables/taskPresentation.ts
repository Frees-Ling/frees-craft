export function taskProgress(progress?: { total: number; progress: number; speed?: number; url?: string }) {
  const known = !!progress && Number.isFinite(progress.total) && progress.total > 0 && Number.isFinite(progress.progress) && progress.progress >= 0
  const speed = progress && Number.isFinite(progress.speed) && progress.speed! > 0 ? progress.speed! : undefined
  return {
    percent: known ? Math.min(100, progress!.progress / progress!.total * 100) : undefined,
    speed,
    // Generic task counters can represent files, not bytes. ETA only for downloads.
    seconds: known && speed && progress?.url ? Math.max(0, (progress.total - progress.progress) / speed) : undefined,
    bytes: !!progress?.url,
  }
}

export function safeTaskSource(source: string) {
  try { const url = new URL(source); return `${url.protocol}//${url.host}${url.pathname}` } catch { return '下载资源' }
}

export function safeTaskError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error :
    error && typeof error === 'object' && 'message' in error ? String(error.message) : '任务失败，请在原操作页面重试。'
  return message.replace(/https?:\/\/[^\s"'<>]+/g, (url) => safeTaskSource(url))
    .replace(/(Bearer\s+)[^\s,;]+/gi, '$1[已隐藏]')
    .replace(/((?:access_token|refresh_token|token|password|secret|authorization)\s*[=:]\s*)[^\s,;]+/gi, '$1[已隐藏]')
    .slice(0, 1000)
}
