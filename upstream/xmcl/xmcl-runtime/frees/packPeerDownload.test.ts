import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createIdentity, createPackManifest, scanPackDirectory } from '@xmcl/frees-craft'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadPeerPackFile } from './packPeerDownload'
import { installPackTransaction } from './packTransaction'

const roots: string[] = []
function directory() {
  const root = mkdtempSync(join(tmpdir(), 'frees-peer-pack-'))
  roots.push(root)
  return root
}
const data = (value: string) => Uint8Array.from(Buffer.from(value)).buffer
const pending = () => new Promise<void>(() => {})
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('room pack download', () => {
  it('waits for a completed tiny transfer to reach disk', async () => {
    const stagingFile = join(directory(), 'stage')
    const close = vi.fn()
    await downloadPeerPackFile({
      path: 'mods/a.jar', stagingFile, bytes: 3, assertCurrent() {},
      peer: { close, async downloadShared(_, sink) { sink.write(data('mod')); sink.end() } },
    })
    expect(readFileSync(stagingFile, 'utf8')).toBe('mod')
    expect(close).not.toHaveBeenCalled()
  })

  it('returns the disk failure while a paused transfer is still pending', async () => {
    const stagingFile = join(directory(), 'missing-parent', 'stage')
    const close = vi.fn()
    const operation = downloadPeerPackFile({
      path: 'mods/a.jar', stagingFile, bytes: 256 * 1024, assertCurrent() {},
      peer: {
        close,
        downloadShared(_, sink) {
          expect(sink.write(new ArrayBuffer(256 * 1024))).toBe(false)
          return pending()
        },
      },
    })
    await expect(operation).rejects.toMatchObject({ code: 'ENOENT' })
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('does not hang when the transport rejects without ending the stream', async () => {
    const close = vi.fn()
    const stagingFile = join(directory(), 'stage')
    await expect(downloadPeerPackFile({
      path: 'mods/a.jar', stagingFile, bytes: 3, assertCurrent() {},
      peer: { close, async downloadShared() { throw new Error('transport_disconnected') } },
    })).rejects.toThrow('transport_disconnected')
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('times out a stalled transfer', async () => {
    const close = vi.fn()
    const stagingFile = join(directory(), 'stage')
    await expect(downloadPeerPackFile({
      path: 'mods/a.jar', stagingFile, bytes: 3, assertCurrent() {}, idleMs: 20,
      peer: { close, downloadShared: pending },
    })).rejects.toThrow('pack_transfer_timeout')
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('handles multiple drain cycles on a single transfer', async () => {
    const close = vi.fn()
    const stagingFile = join(directory(), 'stage')
    const chunk = new ArrayBuffer(256 * 1024)
    await downloadPeerPackFile({
      path: 'mods/a.jar', stagingFile, bytes: chunk.byteLength * 2, assertCurrent() {}, idleMs: 1000,
      peer: {
        close,
        downloadShared(_, sink) {
          return new Promise((done) => {
            let drains = 0
            sink.onDrain(() => {
              if (++drains === 1) expect(sink.write(chunk)).toBe(false)
              else { sink.end(); done() }
            })
            expect(sink.write(chunk)).toBe(false)
          })
        },
      },
    })
    expect(readFileSync(stagingFile)).toHaveLength(chunk.byteLength * 2)
    expect(close).not.toHaveBeenCalled()
  })

  it('does not commit verified staging when the session changes before commit', async () => {
    const source = directory()
    const instancePath = directory()
    const relative = 'mods/a.jar'
    for (const [root, value] of [[source, 'new'], [instancePath, 'old']]) {
      mkdirSync(dirname(join(root, relative)), { recursive: true })
      writeFileSync(join(root, relative), value)
    }
    const manifest = createPackManifest(createIdentity(directory()), {
      roomId: 'c'.repeat(32), revision: 1, minecraft: '1.20.1',
      loader: { name: 'vanilla', version: '1.20.1' }, files: scanPackDirectory(source).files,
    })
    let current = true
    const assertCurrent = () => { if (!current) throw new Error('pack_session_changed') }
    await expect(installPackTransaction({
      instancePath, manifest, assertIdle: assertCurrent,
      onProgress: () => { current = false },
      download: (path, stagingFile, bytes) => downloadPeerPackFile({
        path, stagingFile, bytes, assertCurrent,
        peer: { close() {}, async downloadShared(_, sink) { sink.write(data('new')); sink.end() } },
      }),
    })).rejects.toThrow('pack_session_changed')
    expect(readFileSync(join(instancePath, relative), 'utf8')).toBe('old')
  })
})
