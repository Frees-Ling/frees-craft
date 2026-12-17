import { createServer } from 'http'
import { mkdtemp, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, expect, test } from 'vitest'
import { createDefaultNodeInstallRuntime } from './installManifest.default'
import { executeInstallManifest } from './installManifest'
import { ProgressTrackerMultiple } from './tracker'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

test('uses file-transfer as the default Node download adapter', async () => {
  const content = 'default-adapter'
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-length': String(Buffer.byteLength(content)) })
    response.end(content)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing server address')
  const root = await mkdtemp(join(tmpdir(), 'xmcl-default-install-runtime-'))
  roots.push(root)
  const destination = join(root, 'file.txt')

  try {
    await executeInstallManifest({
      schemaVersion: 1,
      tasks: [{
        id: 'download',
        type: 'files',
        files: [{
          path: destination,
          urls: [`http://127.0.0.1:${address.port}/file.txt`],
          size: Buffer.byteLength(content),
        }],
      }],
    }, createDefaultNodeInstallRuntime())

    await expect(readFile(destination, 'utf8')).resolves.toBe(content)
  } finally {
    server.close()
  }
})

test('counts a retried download once even when its staging path changes', async () => {
  const server = createServer((request, response) => {
    response.end(request.url === '/mirror' ? 'stale' : 'valid')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing server address')
  const root = await mkdtemp(join(tmpdir(), 'xmcl-retry-progress-'))
  roots.push(root)
  const destination = join(root, 'file.jar')
  const origin = 'http://127.0.0.1:' + address.port
  const tracker = new ProgressTrackerMultiple()
  try {
    await executeInstallManifest({
      schemaVersion: 1,
      tasks: [{ id: 'download', type: 'files', files: [
        {
          path: destination, urls: [origin + '/mirror', origin + '/official'], size: 5,
          checksum: { algorithm: 'sha1', value: 'valid' },
        },
        { path: join(root, 'other.jar'), urls: [origin + '/official'], size: 5 },
      ] }],
    }, createDefaultNodeInstallRuntime({
      tracker,
      checksum: (path) => readFile(path, 'utf8'),
    }), { attempts: 2, retryBaseDelay: 0 })

    expect(tracker.trackers).toHaveLength(2)
    expect(tracker.progress).toBe(10)
    expect(tracker.total).toBe(10)
    expect(tracker.trackers.every((item) => item.done)).toBe(true)
  } finally {
    server.close()
  }
})
