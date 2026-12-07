import { AnyError } from '@xmcl/utils'
import { getPrototypeOf, serialize, TagType } from '@xmcl/nbt'
import { randomBytes } from 'crypto'
import { copyFile, pathExists, rename, unlink, writeFile } from 'fs-extra'
import { dirname, join } from 'path'

/**
 * The raw data pack selection stored in `level.dat` under `Data.DataPacks`.
 *
 * Minecraft keeps two string lists:
 * - `Enabled`: the explicitly selected pack ids
 * - `Disabled`: the packs the player turned off
 *
 * Built-in packs (`vanilla`, `fabric`, ...) and file packs share the same
 * lists. A pack installed under the world's `datapacks/` folder is addressed
 * as `file/<file name>`.
 */
export interface DatapackSelection {
  enabled: string[]
  disabled: string[]
}

/**
 * The built-in vanilla pack id. It must survive any edit: Minecraft expects
 * `vanilla` to be available for every world.
 */
export const VANILLA_DATA_PACK = 'vanilla'

/**
 * The default selection for a world that has no `DataPacks` tag yet
 * (pre-1.13 worlds). It mirrors Minecraft's `DataPackConfig.DEFAULT`.
 */
const DEFAULT_SELECTION: DatapackSelection = {
  enabled: [VANILLA_DATA_PACK],
  disabled: [],
}

function dedupe(values: string[]): string[] {
  const result: string[] = []
  for (const value of values) {
    if (!result.includes(value)) result.push(value)
  }
  return result
}

function normalizeList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const result: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim()
    if (!trimmed) continue
    result.push(trimmed)
  }
  return dedupe(result)
}

/**
 * Validate a datapack file/folder name coming from the renderer.
 *
 * Only a bare basename is accepted; path separators, traversal segments and
 * hidden sidecar names are rejected so a renderer can never point the write at
 * an arbitrary level.dat.
 */
export function sanitizeDatapackFileName(fileName: string): string {
  if (typeof fileName !== 'string') {
    throw new AnyError('SaveDatapackInvalidFileName', '数据包文件名必须是字符串。')
  }
  const trimmed = fileName.trim()
  if (!trimmed) {
    throw new AnyError('SaveDatapackInvalidFileName', '数据包文件名不能为空。')
  }
  const normalized = trimmed.replace(/\\/g, '/')
  if (
    normalized === '.' ||
    normalized === '..' ||
    normalized.startsWith('.') ||
    normalized.includes('/') ||
    normalized.includes('\0')
  ) {
    throw new AnyError('SaveDatapackInvalidFileName', `非法的数据包文件名：${fileName}`)
  }
  return normalized
}

/**
 * Convert a file/folder name under `datapacks/` to the id Minecraft stores in
 * `Data.DataPacks`. Both `foo.zip` and a directory named `foo` are addressed
 * as `file/<name>`.
 */
export function toDatapackReference(fileName: string): string {
  return `file/${sanitizeDatapackFileName(fileName)}`
}

/**
 * Normalize the value read from `Data.DataPacks`.
 *
 * Missing or malformed data is treated as "old world without data pack
 * selection": it starts from the vanilla default instead of an empty list so
 * the built-in pack is never dropped by a later toggle.
 */
export function normalizeDatapackSelection(raw: unknown): DatapackSelection {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { enabled: [...DEFAULT_SELECTION.enabled], disabled: [...DEFAULT_SELECTION.disabled] }
  }
  const value = raw as Record<string, unknown>
  const hasEnabled = Object.prototype.hasOwnProperty.call(value, 'Enabled')
  const hasDisabled = Object.prototype.hasOwnProperty.call(value, 'Disabled')
  if (!hasEnabled && !hasDisabled) {
    return { enabled: [...DEFAULT_SELECTION.enabled], disabled: [...DEFAULT_SELECTION.disabled] }
  }
  return {
    // If only `Disabled` exists, assume the vanilla default is still enabled.
    enabled: hasEnabled ? normalizeList(value.Enabled) : [VANILLA_DATA_PACK],
    disabled: hasDisabled ? normalizeList(value.Disabled) : [],
  }
}

/**
 * Read the persistent data pack state for a single file pack.
 *
 * Minecraft treats a file pack that is absent from both lists as enabled:
 * only an explicit entry in `Disabled` turns it off. This makes sure the UI
 * never reports a freshly imported pack as disabled merely because level.dat
 * has not been rewritten yet.
 */
export function isDatapackEnabled(selection: DatapackSelection, fileName: string): boolean {
  const reference = toDatapackReference(fileName)
  return !selection.disabled.includes(reference)
}

/**
 * Enable or disable a file pack, returning a new selection.
 *
 * The reference is removed from the opposite list and added to the target one.
 * Duplicates are collapsed and every other pack id (including built-ins such as
 * `vanilla` and `fabric`) is left untouched.
 */
export function toggleDatapackSelection(
  selection: DatapackSelection,
  fileName: string,
  enabled: boolean,
): DatapackSelection {
  const reference = toDatapackReference(fileName)
  const enabledList = dedupe(selection.enabled).filter((id) => id !== reference)
  const disabledList = dedupe(selection.disabled).filter((id) => id !== reference)
  if (enabled) {
    enabledList.push(reference)
  } else {
    disabledList.push(reference)
  }
  return { enabled: enabledList, disabled: disabledList }
}

/**
 * Write a selection into a deserialized `level.dat` object and make sure the
 * NBT serializer knows about it.
 *
 * `@xmcl/nbt` serializes only fields present in the prototypical schema built
 * while reading. Old worlds have no `DataPacks` entry in that schema, so simply
 * assigning `Data.DataPacks = ...` would be silently dropped on write. This
 * annotates the schema (using NBT list-of-string types) before serialization.
 */
export function setDatapackSelectionOnLevelData(
  levelData: any,
  selection: DatapackSelection,
): void {
  if (!levelData || typeof levelData !== 'object' || !levelData.Data || typeof levelData.Data !== 'object') {
    throw new AnyError('SaveDatapackLevelDataInvalid', 'level.dat 缺少 Data 结构，无法写入数据包状态。')
  }
  const data = levelData.Data
  const previous = data.DataPacks && typeof data.DataPacks === 'object' && !Array.isArray(data.DataPacks)
    ? data.DataPacks
    : {}
  data.DataPacks = {
    ...previous,
    Enabled: [...selection.enabled],
    Disabled: [...selection.disabled],
  }

  const schema = getPrototypeOf(data) as Record<string, any> | undefined
  if (!schema) return
  const listSchema = [TagType.String]
  const existing = schema.DataPacks
  if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
    // Keep any unrelated keys the game may have added to DataPacks.
    existing.Enabled = [...listSchema]
    existing.Disabled = [...listSchema]
  } else {
    schema.DataPacks = { Enabled: [...listSchema], Disabled: [...listSchema] }
  }
}

/**
 * Serialize a modified `level.dat` object to a gzip-compressed NBT buffer.
 */
export function serializeLevelData(levelData: any): Promise<Uint8Array> {
  return serialize(levelData, { compressed: 'gzip' })
}

export interface LevelDatWriteDeps {
  copyFile?: (source: string, destination: string) => Promise<unknown>
  writeFile?: (file: string, data: Uint8Array) => Promise<unknown>
  rename?: (oldPath: string, newPath: string) => Promise<unknown>
  unlink?: (path: string) => Promise<unknown>
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Build the backup path that sits next to `level.dat`.
 *
 * ISO timestamps contain `:`, which is not a legal file name character on
 * Windows, so they are replaced with `-` while keeping the timestamp readable.
 */
export function levelDatBackupPath(levelDatPath: string, now = new Date()): string {
  return `${levelDatPath}.frees-backup-${now.toISOString().replace(/[:.]/g, '-')}`
}

async function nextAvailableBackupPath(levelDatPath: string): Promise<string> {
  const base = levelDatBackupPath(levelDatPath)
  let candidate = base
  let index = 1
  while (await pathExists(candidate)) {
    candidate = `${base}-${index++}`
  }
  return candidate
}

/**
 * Atomically replace `level.dat`.
 *
 * 1. Copy the existing file to a timestamped backup next to it.
 * 2. Write the new payload to a temporary file in the same directory.
 * 3. Rename the temporary file over `level.dat` (same-volume rename is atomic).
 *
 * If writing or renaming fails, the backup is copied back over `level.dat` and
 * a `SaveDatapackWriteFailed` error is thrown. If the restore itself also
 * fails, a `SaveDatapackRestoreFailed` error names both the backup path and
 * the original failure. The method never silently succeeds.
 *
 * @returns The path of the backup that was created.
 */
export async function writeLevelDatAtomically(
  levelDatPath: string,
  content: Uint8Array,
  deps: LevelDatWriteDeps = {},
): Promise<string> {
  const copyFileImpl = deps.copyFile ?? ((source: string, destination: string) => copyFile(source, destination))
  const writeFileImpl = deps.writeFile ?? ((file: string, data: Uint8Array) => writeFile(file, data))
  const renameImpl = deps.rename ?? ((oldPath: string, newPath: string) => rename(oldPath, newPath))
  const unlinkImpl = deps.unlink ?? ((path: string) => unlink(path))

  if (!(await pathExists(levelDatPath))) {
    throw new AnyError('SaveDatapackLevelDatNotFound', `找不到世界数据文件：${levelDatPath}`)
  }

  const backupPath = await nextAvailableBackupPath(levelDatPath)
  await copyFileImpl(levelDatPath, backupPath)

  const tempPath = join(dirname(levelDatPath), `.level.dat.frees-tmp-${randomBytes(8).toString('hex')}`)
  try {
    await writeFileImpl(tempPath, content)
    await renameImpl(tempPath, levelDatPath)
    return backupPath
  } catch (error) {
    await unlinkImpl(tempPath).catch(() => undefined)
    try {
      await copyFileImpl(backupPath, levelDatPath)
    } catch (restoreError) {
      throw new AnyError(
        'SaveDatapackRestoreFailed',
        `写入 level.dat 失败，且无法从备份恢复。备份文件：${backupPath}。写入错误：${errorMessage(error)}；恢复错误：${errorMessage(restoreError)}`,
        { cause: error },
      )
    }
    throw new AnyError(
      'SaveDatapackWriteFailed',
      `写入 level.dat 失败，已从备份恢复：${backupPath}。原因：${errorMessage(error)}`,
      { cause: error },
    )
  }
}
