import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createNodeSharedFiles } from '../../../upstream/xmcl/packages/frees-craft/src/game/sharedFiles.ts'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'frees-shared-'))
}

describe('peer shared files', () => {
  it('serves files inside the instance and rejects escapes', async () => {
    const root = tempDir()
    mkdirSync(join(root, 'mods'))
    writeFileSync(join(root, 'mods', 'ok.jar'), 'ok')
    const shared = createNodeSharedFiles(root)

    const readable = await shared.open('mods/ok.jar')
    const chunks: Buffer[] = []
    await new Promise<void>((resolve, reject) => {
      readable.onData((data) => chunks.push(Buffer.from(data)))
      readable.onClose(resolve)
      readable.onError(reject)
      readable.resume()
    })
    expect(Buffer.concat(chunks).toString()).toBe('ok')

    await expect(shared.open('../outside')).rejects.toThrow('share_path_escape')
    await expect(shared.open('/sharing/../outside')).rejects.toThrow('share_path_escape')
    await expect(shared.open('mods/missing.jar')).rejects.toThrow('share_file_missing')
  })

  it('serves additional roots under an explicit virtual prefix', async () => {
    const root = tempDir()
    const world = tempDir()
    mkdirSync(join(world, 'ab'), { recursive: true })
    writeFileSync(join(world, 'ab', 'hash'), 'object')
    const shared = createNodeSharedFiles(root, [{ prefix: 'world-objects/', root: world }])
    const readable = await shared.open('world-objects/ab/hash')
    const chunks: Buffer[] = []
    await new Promise<void>((resolve, reject) => {
      readable.onData((data) => chunks.push(Buffer.from(data)))
      readable.onClose(resolve)
      readable.onError(reject)
      readable.resume()
    })
    expect(Buffer.concat(chunks).toString()).toBe('object')
    await expect(shared.open('world-objects/../../secret')).rejects.toThrow()
  })

  it('rejects a symlink that escapes the instance root', async () => {
    const root = tempDir()
    const outside = tempDir()
    writeFileSync(join(outside, 'secret.txt'), 'secret')
    symlinkSync(join(outside, 'secret.txt'), join(root, 'link.txt'))
    const shared = createNodeSharedFiles(root)
    await expect(shared.open('link.txt')).rejects.toThrow('share_path_escape')
  })
})
