import { describe, expect, it, vi } from 'vitest'
import { importLocalModFiles } from './localModImport'
describe('local mod import boundary', () => {
  it('passes unique local JARs to the existing installer and returns its actual result', async () => {
    const install = vi.fn(async () => ['/instance/mods/a.jar'])
    expect(await importLocalModFiles({ install }, '/instance', ['/source/a.jar', '/source/a.jar', '/source/b.JAR'])).toEqual(['/instance/mods/a.jar'])
    expect(install).toHaveBeenCalledWith({ path: '/instance', files: ['/source/a.jar', '/source/b.JAR'] })
  })
  it('does not import anything on cancellation or an invalid file selection', async () => {
    const install = vi.fn(async () => [])
    expect(await importLocalModFiles({ install }, '/instance', [])).toEqual([])
    await expect(importLocalModFiles({ install }, '/instance', ['/file.jar', '/world.zip'])).rejects.toThrow('JAR')
    await expect(importLocalModFiles({ install }, '/instance', ['/bad\0.jar'])).rejects.toThrow('JAR')
    expect(install).not.toHaveBeenCalled()
  })
  it('preserves real installer failures instead of reporting success', async () => {
    const error = new Error('invalid archive')
    await expect(importLocalModFiles({ install: vi.fn().mockRejectedValue(error) }, '/instance', ['/broken.jar'])).rejects.toBe(error)
  })
})
