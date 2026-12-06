import { createReadStream, realpathSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import type { SharedFiles } from '../../../multiplayer-core/lib/localNetwork'
import type { TransferReadable } from '../../../multiplayer-core/lib/fileTransfer'

/**
 * Serve files from one instance directory over the authenticated peer file
 * channel. Paths are normalized and confined to the real instance root.
 */
export function createNodeSharedFiles(root: string): SharedFiles {
  const realRoot = realpathSync(root)
  return {
    async share() {
      // The root is fixed for the lifetime of the peer; nothing to precompute.
    },
    open(path: string) {
      const prefix = '/sharing/'
      const relative = path.startsWith(prefix) ? path.slice(prefix.length) : path
      if (!relative || relative.startsWith('/')) return Promise.reject(new Error('share_path_invalid'))
      const candidate = resolve(realRoot, relative)
      if (!candidate.startsWith(realRoot + sep)) return Promise.reject(new Error('share_path_escape'))
      let real: string
      try {
        real = realpathSync(candidate)
      } catch {
        return Promise.reject(new Error('share_file_missing'))
      }
      if (!real.startsWith(realRoot + sep)) return Promise.reject(new Error('share_path_escape'))
      const stream = createReadStream(real)
      let settled = false
      const readable: TransferReadable = {
        pause() { stream.pause() },
        resume() { stream.resume() },
        close() { stream.destroy() },
        onData(listener) {
          stream.on('data', (chunk: string | Buffer) => {
            if (typeof chunk === 'string') return
            listener(chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) as ArrayBuffer)
          })
        },
        onClose(listener) {
          const finish = () => {
            if (settled) return
            settled = true
            listener()
          }
          stream.once('end', finish)
          stream.once('close', finish)
        },
        onError(listener) {
          stream.once('error', listener)
        },
      }
      return Promise.resolve(readable)
    },
  }
}
