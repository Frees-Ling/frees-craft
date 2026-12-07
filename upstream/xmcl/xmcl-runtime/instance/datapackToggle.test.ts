import { mkdtemp, readFile, readdir, rm, writeFile } from 'fs-extra'
import { deserialize } from '@xmcl/nbt'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  isDatapackEnabled,
  levelDatBackupPath,
  normalizeDatapackSelection,
  sanitizeDatapackFileName,
  serializeLevelData,
  setDatapackSelectionOnLevelData,
  toDatapackReference,
  toggleDatapackSelection,
  writeLevelDatAtomically,
  type DatapackSelection,
} from './datapackToggle'

describe('datapackToggle pure selection logic', () => {
  it('builds file references for zip files and directories', () => {
    expect(toDatapackReference('Terralith.zip')).toBe('file/Terralith.zip')
    expect(toDatapackReference('my-datapack')).toBe('file/my-datapack')
    expect(toDatapackReference('  spaced.zip  ')).toBe('file/spaced.zip')
  })

  it('rejects traversal and hidden file names', () => {
    expect(() => toDatapackReference('../evil.zip')).toThrow()
    expect(() => toDatapackReference('a/b.zip')).toThrow()
    expect(() => toDatapackReference('.hidden.zip')).toThrow()
    expect(() => sanitizeDatapackFileName('')).toThrow()
  })

  it('round-trips enable then disable without touching built-ins', () => {
    const initial: DatapackSelection = { enabled: ['vanilla', 'fabric'], disabled: [] }

    const enabled = toggleDatapackSelection(initial, 'Terralith.zip', true)
    expect(enabled).toEqual({
      enabled: ['vanilla', 'fabric', 'file/Terralith.zip'],
      disabled: [],
    })
    expect(isDatapackEnabled(enabled, 'Terralith.zip')).toBe(true)

    const disabled = toggleDatapackSelection(enabled, 'Terralith.zip', false)
    expect(disabled).toEqual({
      enabled: ['vanilla', 'fabric'],
      disabled: ['file/Terralith.zip'],
    })
    expect(isDatapackEnabled(disabled, 'Terralith.zip')).toBe(false)
    expect(disabled.enabled).toContain('vanilla')
    expect(disabled.enabled).toContain('fabric')
  })

  it('deduplicates repeated ids in both lists', () => {
    const messy: DatapackSelection = {
      enabled: ['vanilla', 'file/A.zip', 'file/A.zip', 'fabric'],
      disabled: ['file/B.zip', 'file/B.zip', 'file/A.zip'],
    }

    const enabled = toggleDatapackSelection(messy, 'A.zip', true)
    expect(enabled.enabled.filter((id) => id === 'file/A.zip')).toHaveLength(1)
    expect(enabled.disabled).not.toContain('file/A.zip')
    expect(enabled.enabled).toEqual(['vanilla', 'fabric', 'file/A.zip'])

    const disabled = toggleDatapackSelection(messy, 'B.zip', false)
    expect(disabled.disabled.filter((id) => id === 'file/B.zip')).toHaveLength(1)
  })

  it('starts from the vanilla default when DataPacks is missing', () => {
    expect(normalizeDatapackSelection(undefined)).toEqual({ enabled: ['vanilla'], disabled: [] })
    const selection = toggleDatapackSelection(normalizeDatapackSelection(undefined), 'Pack.zip', true)
    expect(selection).toEqual({ enabled: ['vanilla', 'file/Pack.zip'], disabled: [] })
    expect(selection.enabled).toContain('vanilla')
  })

  it('ignores malformed entries and keeps only string ids', () => {
    expect(normalizeDatapackSelection({ Enabled: ['vanilla', 42, '', ' file/A.zip '], Disabled: 'nope' }))
      .toEqual({ enabled: ['vanilla', 'file/A.zip'], disabled: [] })
    expect(normalizeDatapackSelection({ Disabled: ['file/B.zip'] }))
      .toEqual({ enabled: ['vanilla'], disabled: ['file/B.zip'] })
  })

  it('treats packs absent from both lists as enabled and disabled list as authoritative', () => {
    const selection: DatapackSelection = { enabled: ['vanilla'], disabled: ['file/Off.zip'] }
    expect(isDatapackEnabled(selection, 'New.zip')).toBe(true)
    expect(isDatapackEnabled(selection, 'Off.zip')).toBe(false)
  })

  it('round-trips the selection through a real level.dat NBT payload', async () => {
    const sample = join(import.meta.dirname, '../../mock/saves/sample-map/level.dat')
    const levelData: any = await deserialize(await readFile(sample), { compressed: 'gzip' })
    const selection = toggleDatapackSelection(normalizeDatapackSelection(levelData.Data.DataPacks), 'Pack.zip', false)
    setDatapackSelectionOnLevelData(levelData, selection)

    const serialized = await serializeLevelData(levelData)
    const roundTrip: any = await deserialize(serialized, { compressed: 'gzip' })
    expect(roundTrip.Data.DataPacks).toEqual({ Enabled: ['vanilla'], Disabled: ['file/Pack.zip'] })
    expect(roundTrip.Data.LevelName).toBe(levelData.Data.LevelName)

    // A world that now has the field must keep it (and its schema) on the next write.
    const reEnabled = toggleDatapackSelection(normalizeDatapackSelection(roundTrip.Data.DataPacks), 'Pack.zip', true)
    setDatapackSelectionOnLevelData(roundTrip, reEnabled)
    const secondRoundTrip: any = await deserialize(await serializeLevelData(roundTrip), { compressed: 'gzip' })
    expect(secondRoundTrip.Data.DataPacks).toEqual({ Enabled: ['vanilla', 'file/Pack.zip'], Disabled: [] })
  })
})

describe('writeLevelDatAtomically', () => {
  let root: string
  let levelDatPath: string
  const original = Buffer.from('original-level-dat')

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'xmcl-datapack-toggle-'))
    levelDatPath = join(root, 'level.dat')
    await writeFile(levelDatPath, original)
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('replaces level.dat and keeps a timestamped backup', async () => {
    const next = Buffer.from('new-level-dat')
    const backupPath = await writeLevelDatAtomically(levelDatPath, next)

    expect(await readFile(levelDatPath)).toEqual(next)
    expect(await readFile(backupPath)).toEqual(original)
    expect(backupPath.startsWith(`${levelDatPath}.frees-backup-`)).toBe(true)
    expect(levelDatBackupPath(levelDatPath, new Date('2026-01-02T03:04:05.678Z')))
      .toBe(`${levelDatPath}.frees-backup-2026-01-02T03-04-05-678Z`)
    expect((await readdir(root)).filter((file) => file.includes('frees-tmp'))).toHaveLength(0)
  })

  it('restores the backup and throws a clear error when the atomic write fails', async () => {
    const next = Buffer.from('broken-level-dat')
    const failure = new Error('disk full')

    await expect(writeLevelDatAtomically(levelDatPath, next, {
      writeFile: async (file) => {
        if (file.includes('frees-tmp')) throw failure
        await writeFile(file, next)
      },
    })).rejects.toMatchObject({
      name: 'SaveDatapackWriteFailed',
      message: expect.stringContaining('已从备份恢复'),
    })

    expect(await readFile(levelDatPath)).toEqual(original)
    const backups = (await readdir(root)).filter((file) => file.includes('.frees-backup-'))
    expect(backups).toHaveLength(1)
    expect(await readFile(join(root, backups[0]))).toEqual(original)
  })

  it('reports both failures when the backup cannot be restored', async () => {
    let copyCount = 0
    const next = Buffer.from('broken-level-dat')

    await expect(writeLevelDatAtomically(levelDatPath, next, {
      copyFile: async (source, destination) => {
        copyCount += 1
        if (copyCount > 1) throw new Error('restore denied')
        await writeFile(destination, await readFile(source))
      },
      writeFile: async (file, data) => {
        if (file.includes('frees-tmp')) throw new Error('write denied')
        await writeFile(file, data)
      },
    })).rejects.toMatchObject({
      name: 'SaveDatapackRestoreFailed',
      message: expect.stringMatching(/无法从备份恢复.*restore denied/),
    })

    expect(copyCount).toBe(2)
    expect(await readFile(levelDatPath)).toEqual(original)
  })
})
