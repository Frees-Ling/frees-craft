import { EventEmitter } from 'events'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  readAllEntries: vi.fn(),
  stat: vi.fn(),
}))

vi.mock('@xmcl/unzip', () => ({
  open: mocks.open,
  readAllEntries: mocks.readAllEntries,
}))

vi.mock('fs-extra', () => ({
  stat: mocks.stat,
}))

import { ZipManager } from './zip_manager'

describe('ZipManager', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.open.mockImplementation(async () => Object.assign(new EventEmitter(), { isOpen: true, close: vi.fn() }))
    mocks.stat.mockResolvedValue({ dev: 1, ino: 42, size: 123, mtimeMs: 10 })
    mocks.readAllEntries.mockResolvedValue([])
  })

  it('allows retry on the same file after an interrupted open', async () => {
    const manager = new ZipManager()
    mocks.open.mockRejectedValueOnce(new Error('busy'))
    await expect(manager.open('pack.zip')).rejects.toThrow('busy')
    await expect(manager.open('pack.zip')).resolves.toHaveProperty('entries')
    expect(mocks.open).toHaveBeenCalledTimes(2)
  })

  it('closes unreadable files and shares a single retry between concurrent callers', async () => {
    const manager = new ZipManager()
    mocks.readAllEntries.mockRejectedValueOnce(new Error('incomplete'))
    await expect(manager.open('pack.zip')).rejects.toThrow('incomplete')
    const failed = await mocks.open.mock.results[0].value
    expect(failed.close).toHaveBeenCalledOnce()
    const [first, second] = await Promise.all([manager.open('pack.zip'), manager.open('pack.zip')])
    expect(first).toBe(second)
    expect(mocks.open).toHaveBeenCalledTimes(2)
    failed.emit('close')
    expect(await manager.open('pack.zip')).toBe(first)
    await manager.close()
    expect(first.file.close).toHaveBeenCalledOnce()
  })

  it('distinguishes replaced packs and same-inode archives on different volumes', async () => {
    const manager = new ZipManager()
    const first = await manager.open('pack.zip')
    mocks.stat.mockResolvedValue({ dev: 1, ino: 42, size: 123, mtimeMs: 11 })
    const revision = await manager.open('pack.zip')
    expect(revision).not.toBe(first)
    mocks.stat.mockResolvedValue({ dev: 2, ino: 42, size: 123, mtimeMs: 11 })
    expect(await manager.open('another.zip')).not.toBe(revision)
    await manager.close()
  })

  it('does not share an unreported inode between unrelated paths', async () => {
    const manager = new ZipManager()
    mocks.stat.mockResolvedValue({ dev: 1, ino: 0, size: 123, mtimeMs: 11 })
    expect(await manager.open('A.zip')).not.toBe(await manager.open('B.zip'))
  })


  it('reuses an archive opened through a different path with the same inode', async () => {
    const zip = Object.assign(new EventEmitter(), {
      isOpen: true,
      close: vi.fn(),
    })
    mocks.stat.mockResolvedValue({ ino: 42 })
    mocks.open.mockResolvedValue(zip)
    mocks.readAllEntries.mockResolvedValue([])

    const manager = new ZipManager()
    const first = await manager.open('C:\\modpacks\\original.mrpack')
    const aliased = await manager.open('C:\\modpacks\\renamed.mrpack')

    expect(aliased).toBe(first)
    expect(mocks.open).toHaveBeenCalledTimes(1)
  })
})
