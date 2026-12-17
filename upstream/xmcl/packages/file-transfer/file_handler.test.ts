import { createServer } from 'http'
import { mkdtemp, rm, stat } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { expect, it, vi } from 'vitest'
import { download } from './download'
import { FileHandler } from './file_handler'

const write = vi.hoisted(() => vi.fn())
vi.mock('fs', async (original) => ({ ...await original<typeof import('fs')>(), write }))

it.each([false, true])('stops on a local short write without advancing mirrors (adaptive: %s)', async (adaptive) => {
  const root = await mkdtemp(join(tmpdir(), 'xmcl-write-'))
  const destination = join(root, 'library.jar')
  const requests: string[] = []
  const server = createServer((req, res) => {
    requests.push(req.url!)
    res.end('library')
  })
  write.mockReset()
  write.mockImplementation((_fd, _chunk, _offset, size, _position, callback) => {
    setImmediate(callback, null, size - 1)
  })
  try {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Missing local test server')
    const origin = 'http://127.0.0.1:' + address.port
    await expect(download({
      destination,
      expectedTotal: 7,
      url: [origin + '/one', origin + '/two'],
      controller: adaptive ? { shouldReroll: () => true } : undefined,
    })).rejects.toMatchObject({ code: 'ERR_DOWNLOAD_WRITE' })
    expect(requests).toEqual(['/one'])
    await expect(stat(destination)).rejects.toMatchObject({ code: 'ENOENT' })
  } finally {
    server.close()
    await rm(root, { recursive: true, force: true })
  }
})

it('rejects an oversized partial response before it can write across a segment boundary', async () => {
  write.mockReset()
  const handler = new FileHandler(undefined, 0, undefined, undefined, { start: 0, end: 3, total: 8 })
  handler.onHeaders(206, [Buffer.from('Content-Range'), Buffer.from('bytes 0-3/8')], () => {}, 'Partial')
  expect(handler.onData(Buffer.from('abcde'))).toBe(false)
  await expect(handler.wait()).rejects.toThrow('Response exceeds requested segment')
  expect(write).not.toHaveBeenCalled()
})
