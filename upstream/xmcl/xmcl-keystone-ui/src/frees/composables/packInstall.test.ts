import { describe, expect, it, vi } from 'vitest'
import { installPackArchive } from './packInstall'

describe('ordinary pack installation completion', () => {
  it('does not finish before Minecraft dependencies have been installed', async () => {
    const imported = { instancePath: '/new-instance', runtime: { minecraft: '1.20.1', fabricLoader: '0.16.14' }, version: 'existing-version' }
    const packs = { importModpack: vi.fn().mockResolvedValue(imported) }
    let finish: () => void = () => {}
    const versions = { installInstance: vi.fn(() => new Promise<void>(resolve => { finish = resolve })) }
    let done = false
    const pending = installPackArchive(packs, versions as never, '/pack.mrpack').then(path => { done = true; return path })
    await vi.waitFor(() => expect(versions.installInstance).toHaveBeenCalled())
    expect(done).toBe(false)
    expect(versions.installInstance).toHaveBeenCalledWith({ type: 'instance', instancePath: imported.instancePath, runtime: imported.runtime, selectedVersion: imported.version })
    finish()
    expect(await pending).toBe('/new-instance')
  })
  it('propagates a dependency failure instead of marking the imported pack ready', async () => {
    const packs = { importModpack: vi.fn().mockResolvedValue({ instancePath: '/retained-instance', runtime: { minecraft: '1.20.1' } }) }
    const versions = { installInstance: vi.fn().mockRejectedValue(new Error('download failed')) }
    await expect(installPackArchive(packs, versions, '/pack.mrpack')).rejects.toThrow('download failed')
  })
  it('never starts runtime installation if the archive import fails', async () => {
    const packs = { importModpack: vi.fn().mockRejectedValue(new Error('invalid archive')) }
    const versions = { installInstance: vi.fn() }
    await expect(installPackArchive(packs, versions, '/broken.zip')).rejects.toThrow('invalid archive')
    expect(versions.installInstance).not.toHaveBeenCalled()
  })
})
