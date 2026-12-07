import { getAutoSelectedJava, type JavaRecord } from '@xmcl/runtime-api'
import type { ResolvedVersion } from '@xmcl/core'

/** Keep the diagnostic and the launcher's upstream compatibility rules aligned. */
export function describeJavaCompatibility(
  records: JavaRecord[], minecraft: string, forge: string | undefined,
  resolved: ResolvedVersion | undefined, preferredPath: string, independent = false,
) {
  const auto = getAutoSelectedJava(records, minecraft, forge, resolved, preferredPath)
  const selected = independent && preferredPath ? records.find(java => java.path === preferredPath) : auto.java
  return {
    requirement: auto.preference.requirement,
    selected,
    compatible: !!selected?.valid && auto.preference.match(selected),
    approximate: !resolved,
  }
}

export type JavaOrigin = 'managed' | 'system' | 'external'

function normalizePath(path: string) {
  return path.replace(/\\/g, '/').replace(/\/+$/, '')
}

function comparablePath(path: string, windows: boolean) {
  const normalized = normalizePath(path)
  return windows ? normalized.toLowerCase() : normalized
}

/** Derive the runtime root (`.../bin/java` -> `...`) using either path separator. */
function runtimeRoot(path: string) {
  const normalized = normalizePath(path)
  const parts = normalized.split('/')
  if (parts[parts.length - 2] !== 'bin') return undefined
  parts.length -= 2
  return parts.join('/')
}

/** Match a Java executable the way a launch identifies its runtime. */
export function isSameJavaRuntime(left: string, right: string, windows = false) {
  if (comparablePath(left, windows) === comparablePath(right, windows)) return true
  const leftRoot = runtimeRoot(left)
  const rightRoot = runtimeRoot(right)
  return !!leftRoot && !!rightRoot && comparablePath(leftRoot, windows) === comparablePath(rightRoot, windows)
}

/** Best-effort detection of a runtime shipped with the operating system. */
export function isSystemJavaPath(javaPath: string) {
  const path = normalizePath(javaPath)
  return /^\/(?:usr\/lib(?:64)?\/jvm|usr\/java|library\/java|system\/library\/java)\//i.test(path) ||
    /^[a-z]:\/(?:program files(?:\s*\(x86\))?\/(?:java|common files\/oracle\/java)|windows)\//i.test(path)
}

/**
 * Managed runtimes are the only ones Frees Craft may delete from disk.
 * System and manually added runtimes are only removed from the management list.
 */
export function classifyJavaOrigin(java: Pick<JavaRecord, 'path' | 'isInternal'>): JavaOrigin {
  if (java.isInternal) return 'managed'
  return isSystemJavaPath(java.path) ? 'system' : 'external'
}

export function describeJavaOrigin(java: Pick<JavaRecord, 'path' | 'isInternal'>) {
  switch (classifyJavaOrigin(java)) {
    case 'managed': return 'Frees Craft 管理'
    case 'system': return '系统 Java'
    default: return '外部（用户添加）'
  }
}

/** Usage snapshot needed to decide whether a runtime may be removed. */
export interface JavaUsageLike {
  running?: boolean
  referencedBy?: readonly string[]
  globalDefault?: boolean
  unavailable?: boolean
}

export type JavaRemovalDecision =
  | { kind: 'blocked'; code: 'running' | 'referenced' | 'unavailable'; reason: string }
  | { kind: 'remove-record'; origin: 'system' | 'external' }
  | { kind: 'delete-managed'; origin: 'managed' }

/**
 * Decide how a Java may be removed. Physical deletion is only allowed for a
 * managed runtime that no instance references, no game is running, and that is
 * not the global default.
 */
export function decideJavaRemoval(
  java: Pick<JavaRecord, 'path' | 'isInternal'>,
  usage: JavaUsageLike,
): JavaRemovalDecision {
  if (usage.running) {
    return { kind: 'blocked', code: 'running', reason: '此 Java 正在被运行中的游戏使用，请先停止游戏。' }
  }
  const references = usage.referencedBy ?? []
  if (references.length > 0) {
    return {
      kind: 'blocked', code: 'referenced',
      reason: `此 Java 仍被实例引用：${references.join('、')}。请先在实例设置中切换 Java。`,
    }
  }
  if (usage.globalDefault) {
    return { kind: 'blocked', code: 'referenced', reason: '此 Java 仍是全局默认，请先将其他 Java 设为默认。' }
  }
  if (usage.unavailable) {
    return { kind: 'blocked', code: 'unavailable', reason: '无法确认此 Java 的使用状态，请先重新扫描后再试。' }
  }
  const origin = classifyJavaOrigin(java)
  return origin === 'managed'
    ? { kind: 'delete-managed', origin }
    : { kind: 'remove-record', origin }
}

/** Apply a removal decision, surfacing any runtime failure instead of reporting success. */
export async function removeJavaWithDecision(
  java: Pick<JavaRecord, 'path' | 'isInternal'>,
  usage: JavaUsageLike,
  remove: (path: string, uninstall: boolean) => Promise<unknown>,
) {
  const decision = decideJavaRemoval(java, usage)
  if (decision.kind === 'blocked') throw new Error(decision.reason)
  await remove(java.path, decision.kind === 'delete-managed')
  return decision
}

/** Format a byte count for the management page. */
export function formatJavaSize(size?: number) {
  if (size === undefined || !Number.isFinite(size) || size < 0) return '未知'
  if (size < 1024) return `${size} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = size / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unit]}`
}
