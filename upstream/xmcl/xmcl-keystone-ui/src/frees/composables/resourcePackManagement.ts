import { packFormatVersionRange } from '@xmcl/runtime-api'

/**
 * Minimal shape of an installed resource/shader pack file as exposed by the
 * runtime resource state. Kept structural so the pure helpers can be tested
 * without booting the launcher.
 */
export interface LocalPackFile {
  path: string
  fileName: string
  size?: number
  mtime?: number
  hash?: string
  metadata?: {
    resourcepack?: { pack_format?: number; format?: number; description?: string }
    modrinth?: { projectId: string; versionId: string }
    curseforge?: { projectId: number; fileId: number }
    fabric?: { id?: string } | Array<{ id?: string }>
    forge?: { modid?: string }
    neoforge?: { modid?: string }
  }
}

export interface RuntimeLike {
  minecraft?: string
  fabricLoader?: string
  quiltLoader?: string
  forge?: string
  neoForged?: string
  optifine?: string
}

export interface ShaderModLike {
  enabled?: boolean
  metadata?: LocalPackFile['metadata']
}

export type ShaderBackend = 'optifine' | 'iris' | 'oculus' | 'none'

export interface ShaderBackendDetection {
  backend: ShaderBackend
  message: string
}

export interface CompatibilityResult {
  status: 'compatible' | 'incompatible' | 'unknown'
  message: string
}

export interface PackVersionLike {
  id: string
  version_number?: string
  version_type?: string
  date_published?: string
}

export interface PackUpdateCheck {
  status: 'update' | 'current' | 'no-release' | 'not-found'
  version?: PackVersionLike
  message: string
}

/**
 * The id used by Minecraft's `options.txt` for a resource pack file.
 *
 * Mirrors the upstream `useInstanceResourcePacks` composable: the id is always
 * prefixed with `file/` and carries a `.zip` extension.
 */
export function resourcePackId(fileName: string): string {
  return `file/${fileName.endsWith('.zip') ? fileName : `${fileName}.zip`}`
}

export function getPackFormat(file: Pick<LocalPackFile, 'metadata'>): number | undefined {
  const meta = file.metadata?.resourcepack
  const format = meta?.pack_format ?? meta?.format
  return typeof format === 'number' && format > 0 ? format : undefined
}

export function getPackSourceLabel(file: Pick<LocalPackFile, 'metadata'>): string {
  if (file.metadata?.modrinth) return 'Modrinth'
  if (file.metadata?.curseforge) return 'CurseForge'
  return '本地 / 来源未知'
}

/**
 * `options.txt` stores `resourcePacks` bottom-priority first, while the in-game
 * list (and the UI) shows highest priority first. Keep the reversal in one
 * place so every write uses the same semantics.
 */
export function getEnabledPriority(resourcePacks: readonly string[]): string[] {
  return [...resourcePacks].reverse()
}

export function isPackEnabled(resourcePacks: readonly string[], fileName: string): boolean {
  const id = resourcePackId(fileName)
  return resourcePacks.includes(id)
}

/**
 * Return a new `resourcePacks` array (in the raw options.txt order) with the
 * pack enabled at the top of the priority list or removed from it.
 */
export function setPackEnabled(resourcePacks: readonly string[], fileName: string, enabled: boolean): string[] {
  const id = resourcePackId(fileName)
  const priority = getEnabledPriority(resourcePacks).filter((entry) => entry !== id)
  if (enabled) priority.unshift(id)
  return priority.reverse()
}

/**
 * Move an enabled pack one slot up (`-1`) or down (`1`) in display priority.
 *
 * Only installed, known packs are considered adjacent targets, so built-in
 * entries such as `vanilla` never block a visible move. Unknown entries keep
 * their raw position.
 */
export function movePackPriority(
  resourcePacks: readonly string[],
  fileName: string,
  direction: -1 | 1,
  knownIds: ReadonlySet<string>,
): string[] {
  const id = resourcePackId(fileName)
  const priority = getEnabledPriority(resourcePacks)
  const index = priority.indexOf(id)
  if (index < 0) return [...resourcePacks]
  let target = -1
  for (let i = index + direction; i >= 0 && i < priority.length; i += direction) {
    if (knownIds.has(priority[i])) {
      target = i
      break
    }
  }
  if (target < 0) return [...resourcePacks]
  ;[priority[index], priority[target]] = [priority[target], priority[index]]
  return priority.reverse()
}

/** Remove a pack from the options list without touching other entries. */
export function removePackFromOptions(resourcePacks: readonly string[], fileName: string): string[] {
  const id = resourcePackId(fileName)
  return resourcePacks.filter((entry) => entry !== id)
}

/**
 * Replace an enabled pack id with another one while preserving its position.
 * Used when an update installs a differently named file.
 */
export function replacePackInOptions(resourcePacks: readonly string[], oldFileName: string, newFileName: string): string[] {
  const oldId = resourcePackId(oldFileName)
  const newId = resourcePackId(newFileName)
  return resourcePacks.map((entry) => (entry === oldId ? newId : entry))
}

function parseVersion(value: string | undefined): number[] | undefined {
  if (!value) return undefined
  // Only release-style versions (1.20, 1.20.1) are comparable. Snapshot ids
  // such as 23w45a must fall through to "unknown" instead of parsing as 23.0.0.
  const match = value.trim().match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?=$|[-\s+])/)
  if (!match) return undefined
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)]
}

export function compareVersions(a: string, b: string): number | undefined {
  const left = parseVersion(a)
  const right = parseVersion(b)
  if (!left || !right) return undefined
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1
  }
  return 0
}

export interface VersionRange {
  min?: string
  max?: string
  minInclusive: boolean
  maxInclusive: boolean
}

/**
 * Parse the range strings shipped by `packFormatVersionRange`, e.g.
 * `[1.20.0,1.20.1]`, `[1.6, 1.9)` or an exact `[1.19.3]`.
 */
export function parseVersionRange(range: string | undefined): VersionRange | undefined {
  if (!range) return undefined
  const value = range.trim()
  const exact = value.match(/^\[([^,\]]+)\]$/)
  if (exact) {
    return { min: exact[1].trim(), max: exact[1].trim(), minInclusive: true, maxInclusive: true }
  }
  const match = value.match(/^([[(])\s*([^,\]]*)\s*,\s*([^)\]]*)\s*([)\]])$/)
  if (!match) return undefined
  return {
    min: match[2].trim() || undefined,
    max: match[3].trim() || undefined,
    minInclusive: match[1] === '[',
    maxInclusive: match[4] === ']',
  }
}

/**
 * Judge a resource pack's `pack_format` against the instance game version.
 * Anything that cannot be verified is reported as `unknown` instead of being
 * presented as compatible.
 */
export function checkResourcePackCompatibility(
  file: Pick<LocalPackFile, 'metadata'>,
  minecraftVersion: string | undefined,
): CompatibilityResult {
  if (!minecraftVersion) {
    return { status: 'unknown', message: '无法判断：当前实例没有 Minecraft 版本信息。' }
  }
  const format = getPackFormat(file)
  if (!format) {
    return { status: 'unknown', message: '无法判断：资源包未提供 pack_format。' }
  }
  const rangeText = packFormatVersionRange[format]
  if (!rangeText) {
    return { status: 'unknown', message: `无法判断：未收录 pack_format ${format} 对应的游戏版本范围。` }
  }
  const range = parseVersionRange(rangeText)
  if (!range || !range.min) {
    return { status: 'unknown', message: `无法判断：pack_format ${format} 的版本范围无法解析。` }
  }
  const lower = compareVersions(minecraftVersion, range.min)
  const upper = range.max ? compareVersions(minecraftVersion, range.max) : undefined
  if (lower === undefined || (range.max !== undefined && upper === undefined)) {
    return { status: 'unknown', message: `无法判断：无法比较 Minecraft 版本 ${minecraftVersion} 与范围 ${rangeText}。` }
  }
  const inRange = (lower > 0 || (lower === 0 && range.minInclusive)) &&
    (range.max === undefined || (upper !== undefined && (upper < 0 || (upper === 0 && range.maxInclusive))))
  if (inRange) {
    return { status: 'compatible', message: `pack_format ${format} 适用于 ${rangeText}，当前 ${minecraftVersion}。` }
  }
  return {
    status: 'incompatible',
    message: `pack_format ${format} 仅适用于 ${rangeText}，当前实例为 ${minecraftVersion}，可能无法正确加载。`,
  }
}

function publishedTime(version: PackVersionLike): number {
  const time = version.date_published ? Date.parse(version.date_published) : Number.NaN
  return Number.isNaN(time) ? 0 : time
}

/**
 * Compare the installed Modrinth version with the newest version the market
 * returns for this instance. Only Modrinth-sourced files can be checked.
 */
export function checkPackUpdate(
  currentVersionId: string | undefined,
  versions: readonly PackVersionLike[],
  releaseOnly = true,
): PackUpdateCheck {
  if (!currentVersionId) {
    return { status: 'not-found', message: '来源信息缺少 Modrinth 版本 ID，无法检查更新。' }
  }
  const current = versions.find((version) => version.id === currentVersionId)
  if (!current) {
    return { status: 'not-found', message: '当前 Modrinth 版本不在返回列表中，无法比较更新。' }
  }
  const candidates = releaseOnly
    ? versions.filter((version) => version.version_type === 'release')
    : [...versions]
  if (!candidates.length) {
    return { status: 'no-release', message: releaseOnly ? '没有可用的正式版。' : '没有可用版本。' }
  }
  const latest = [...candidates].sort((a, b) => publishedTime(b) - publishedTime(a))[0]
  if (latest.id !== current.id && publishedTime(latest) > publishedTime(current)) {
    return {
      status: 'update',
      version: latest,
      message: `可更新到 ${latest.version_number || latest.id}。`,
    }
  }
  return {
    status: 'current',
    message: `已是可用的最新${releaseOnly ? '正式版' : '版本'}（${current.version_number || current.id}）。`,
  }
}

function fabricId(metadata: ShaderModLike['metadata']): string {
  const fabric = metadata?.fabric
  const entry = Array.isArray(fabric) ? fabric[0] : fabric
  return (entry?.id ?? '').toLowerCase()
}

/**
 * Detect which shader backend is actually present and enabled. This drives
 * whether the launcher may write a shader selection at all.
 */
export function detectShaderBackend(runtime: RuntimeLike, mods: readonly ShaderModLike[]): ShaderBackendDetection {
  if (runtime.optifine) {
    return { backend: 'optifine', message: '检测到 OptiFine，可切换 OptiFine 光影。' }
  }
  const enabled = mods.filter((mod) => mod.enabled !== false)
  for (const mod of enabled) {
    const forgeId = (mod.metadata?.forge?.modid ?? '').toLowerCase()
    const neoId = (mod.metadata?.neoforge?.modid ?? '').toLowerCase()
    const fabric = fabricId(mod.metadata)
    if (fabric === 'optifabric' || forgeId === 'optifine') {
      return { backend: 'optifine', message: '检测到 OptiFine 兼容层，可切换 OptiFine 光影。' }
    }
    if (fabric === 'iris' || neoId === 'iris') {
      return { backend: 'iris', message: '检测到 Iris，可切换 Iris 光影。' }
    }
    if (forgeId === 'oculus' || neoId === 'oculus') {
      return { backend: 'oculus', message: '检测到 Oculus，可切换 Oculus 光影。' }
    }
  }
  const hasModLoader = !!(runtime.fabricLoader || runtime.quiltLoader || runtime.forge || runtime.neoForged)
  return {
    backend: 'none',
    message: hasModLoader
      ? '未检测到已启用的 Iris、Oculus 或 OptiFine。启动器不会自动切换光影，请在游戏内设置。'
      : '实例未安装 Fabric/Quilt/Forge/NeoForge 或 OptiFine。启动器不会自动切换光影，光影包可能无法加载。',
  }
}

export function getShaderCompatibility(runtime: RuntimeLike, mods: readonly ShaderModLike[]): CompatibilityResult {
  const detection = detectShaderBackend(runtime, mods)
  return {
    status: detection.backend === 'none' ? 'unknown' : 'compatible',
    message: detection.message,
  }
}

export interface PackInstallPlanFile {
  projectId: string
  versionId: string
  filename: string
  reused: boolean
}

/**
 * Find the file name that a market install of `versionId` will write, so the
 * update flow knows whether the old file has to be removed afterwards.
 */
export function getInstalledFileName(
  files: readonly PackInstallPlanFile[],
  projectId: string,
  versionId: string,
): string | undefined {
  return files.find((file) => !file.reused && file.projectId === projectId && file.versionId === versionId)?.filename
}
