import type { ManualPeer } from '@xmcl/frees-craft'
import { createWriteStream } from 'node:fs'
import { finished } from 'node:stream/promises'
import { performance } from 'node:perf_hooks'

type PackPeerDownload = Pick<ManualPeer, 'downloadShared' | 'close'>

export async function downloadPeerPackFile(options: {
  peer: PackPeerDownload
  path: string
  stagingFile: string
  bytes: number
  assertCurrent: () => void
  idleMs?: number
}): Promise<void> {
  const { peer, path, stagingFile, bytes, assertCurrent, idleMs = 60_000 } = options
  if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > 2 * 1024 ** 3) throw new Error('pack_file_invalid')
  assertCurrent()

  const stream = createWriteStream(stagingFile, { mode: 0o600, flags: 'wx' })
  const disk = finished(stream, { cleanup: true })
  const cancelled = Promise.withResolvers<never>()
  let received = 0
  let active = true
  let lastProgress = performance.now()
  const timer = setInterval(() => {
    try {
      assertCurrent()
      if (performance.now() - lastProgress >= idleMs) throw new Error('pack_transfer_timeout')
    } catch (error) {
      cancelled.reject(error)
    }
  }, Math.min(idleMs, 250))
  timer.unref()

  try {
    const transfer = Promise.resolve().then(() => peer.downloadShared(path, {
      write(data) {
        if (!active) return false
        try {
          assertCurrent()
          received += data.byteLength
          if (received > bytes) throw new Error('pack_received_too_large')
          if (data.byteLength > 0) lastProgress = performance.now()
          return stream.write(Buffer.from(data))
        } catch (error) {
          cancelled.reject(error)
          return false
        }
      },
      end() { if (active) stream.end() },
      destroy(error) { if (active) stream.destroy(error) },
      // The same transfer can encounter multiple pause/resume cycles.
      onDrain(listener) { if (active) stream.on('drain', listener) },
    }))
    // Disk errors must win even when the peer is paused awaiting a drain.
    await Promise.race([Promise.all([transfer, disk]), cancelled.promise])
    assertCurrent()
    if (received !== bytes) throw new Error(`pack_file_verify_failed:${path}`)
  } catch (error) {
    active = false
    stream.destroy()
    // The channel queues one transfer at a time. Closing rejects the peer's
    // outstanding request instead of leaving future downloads queued behind it.
    try { peer.close() } catch { /* Preserve the original transfer failure. */ }
    await disk.catch(() => {})
    throw error
  } finally {
    active = false
    clearInterval(timer)
    stream.removeAllListeners('drain')
  }
}
