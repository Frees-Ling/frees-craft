import { open, readAllEntries } from '@xmcl/unzip'
import { stat } from 'fs-extra'
import { ZipFile, Entry } from '@xmcl/yauzl'

/**
 * The managed zip.
 */
export interface ManagedZipFile {
  file: ZipFile
  entries: Record<string, Entry>
  /**
   * Dispose the zip file.
   */
  dispose(): void
}

export class ZipManager {
  #files = new Map<string, Promise<ManagedZipFile>>()

  async close() {
    const files = await Promise.allSettled(this.#files.values())
    for (const file of files) {
      if (file.status === 'fulfilled') file.value.dispose()
    }
  }

  /**
   * Open or get a managed zip file.
   * @param filePath The file path.
   * @returns The managed zip file.
   */
  async open(filePath: string): Promise<ManagedZipFile> {
    // A path can be replaced while a preview is open. Reuse the same revision
    // across aliases, not stale files or matching inode numbers on another disk.
    const { dev, ino, size, mtimeMs } = await stat(filePath)
    const identity = ino ? `inode:${dev}:${ino}` : `path:${filePath}`
    const key = `${identity}:${size}:${mtimeMs}`
    const cached = this.#files.get(key)
    if (cached) return cached

    const evict = () => {
      if (this.#files.get(key) === promise) this.#files.delete(key)
    }
    const promise: Promise<ManagedZipFile> = open(filePath).then(async (zip) => {
      const dispose = () => {
        evict()
        if (zip.isOpen) zip.close()
      }
      zip.once('close', evict)
      try {
        Object.assign(zip, { fileName: filePath })
        const entries = Object.fromEntries((await readAllEntries(zip)).map(e => [e.fileName, e]))
        return { file: zip, entries, dispose }
      } catch (error) {
        dispose()
        throw error
      }
    })
    this.#files.set(key, promise)
    try {
      return await promise
    } catch (error) {
      evict()
      throw error
    }
  }
}
