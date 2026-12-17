import { afterEach, describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { spawn } from 'node:child_process'
import { version as softwareVersion } from '../../../../package.json'

vi.mock('./FreesCraftService', () => ({ FreesCraftService: class {} }))
vi.mock('node:child_process', () => ({ spawn: vi.fn() }))
vi.mock('~/app', () => ({ Inject: () => () => {}, LauncherAppKey: 'app', LauncherApp: class {} }))
vi.mock('~/service', () => ({ AbstractService: class {}, ExposeServiceKey: () => (value: unknown) => value }))
vi.mock('@xmcl/runtime-api', () => ({ FreesUpdateServiceKey: 'update', TaskState: { Running: 0, Cancelled: 1, Succeed: 2, Failed: 3 } }))
vi.mock('@xmcl/frees-craft', () => ({
  compareVersions: (a: string, b: string) => a.localeCompare(b),
  verifyUpdateManifest: (manifest: { payload: unknown }) => manifest.payload,
}))

import { FreesUpdateService, freesSoftwareVersion } from './FreesUpdateService'
import { pluginTasks } from '../infra/plugins/task'
import { kTasks, type Tasks } from '../infra/task'
import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const asset = {
  id: 1, name: 'update-manifest.json', size: 300,
  browser_download_url: 'https://github.com/Frees-Ling/frees-craft/releases/download/v0.2.0/update-manifest.json',
  url: 'https://api.github.com/repos/Frees-Ling/frees-craft/releases/assets/1',
}
const release = { tag_name: 'v0.2.0', name: 'Update', html_url: 'https://github.com/Frees-Ling/frees-craft/releases/tag/v0.2.0', draft: false, prerelease: false, assets: [asset] }
const payload = { version: '0.2.0', channel: 'stable', generatedAt: '2026-12-07T00:00:00Z', assets: [] }
function setup() {
  const service = Object.create(FreesUpdateService.prototype) as FreesUpdateService
  const getSecret = vi.fn(async () => 'stale-token')
  Object.assign(service, { app: { version: '0.1.0', secretStorage: { get: getSecret } } })
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json([release]))
    .mockResolvedValueOnce(Response.json({ payload }))
  vi.stubGlobal('fetch', fetchMock)
  return { service, fetchMock, getSecret }
}
const directories: string[] = []
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('public signed release transport', () => {
  it('uses application metadata instead of the Electron engine version in development', () => {
    expect(freesSoftwareVersion('43.8.1', true)).toBe(softwareVersion)
    expect(freesSoftwareVersion('0.2.0', false)).toBe('0.2.0')
  })
  it('checks public releases anonymously and ignores stale stored credentials', async () => {
    const { service, fetchMock, getSecret } = setup()
    const result = await service.checkUpdate()
    expect(result).toMatchObject({ available: true, latestVersion: '0.2.0', usedStoredToken: false })
    expect(getSecret).not.toHaveBeenCalled()
    expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty('authorization')
    expect(fetchMock.mock.calls[1][0]).toBe(asset.browser_download_url)
    expect(fetchMock.mock.calls[1][1].headers).not.toHaveProperty('authorization')
  })
  it('uses a GitHub API asset endpoint only for an explicitly supplied token', async () => {
    const { service, fetchMock } = setup()
    await service.checkUpdate('explicit-token')
    expect(fetchMock.mock.calls[1][0]).toBe(asset.url)
    expect(fetchMock.mock.calls[1][1].headers.authorization).toBe('Bearer explicit-token')
  })
  it('rejects signed metadata belonging to a different release', async () => {
    const { service, fetchMock } = setup()
    fetchMock.mockReset().mockResolvedValueOnce(Response.json([release]))
      .mockResolvedValueOnce(Response.json({ payload: { ...payload, version: '0.3.0' } }))
    expect(await service.checkUpdate()).toMatchObject({ available: false, error: 'update_manifest_release_mismatch' })
    await expect(service.downloadUpdate('anything')).rejects.toThrow()
  })
  it('looks beyond a full page of prereleases for a stable upgrade', async () => {
    const { service, fetchMock } = setup()
    fetchMock.mockReset().mockResolvedValueOnce(Response.json(Array(100).fill({ ...release, prerelease: true, tag_name: 'v0.3.0-alpha.1' })))
      .mockResolvedValueOnce(Response.json([release]))
      .mockResolvedValueOnce(Response.json({ payload }))
    expect(await service.checkUpdate()).toMatchObject({ available: true, latestVersion: '0.2.0' })
    expect(fetchMock.mock.calls[1][0]).toContain('&page=2')
  })
  it('does not request an untrusted asset location', async () => {
    const { service, fetchMock } = setup()
    fetchMock.mockReset().mockResolvedValueOnce(Response.json([{ ...release, assets: [{ ...asset, browser_download_url: 'https://evil.invalid/update.json' }] }]))
    expect(await service.checkUpdate()).toMatchObject({ error: 'update_asset_url_invalid' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('bounds manifest bytes even when the remote asset size is incorrect', async () => {
    const { service, fetchMock } = setup()
    fetchMock.mockReset().mockResolvedValueOnce(Response.json([release]))
      .mockResolvedValueOnce(new Response(' '.repeat(512 * 1024 + 1)))
    expect(await service.checkUpdate()).toMatchObject({ error: 'update_manifest_too_large' })
  })
  it('reports public repository errors without asking for a token', async () => {
    const { service, fetchMock } = setup()
    fetchMock.mockReset().mockResolvedValueOnce(new Response('', { status: 404 }))
    expect(await service.checkUpdate()).toMatchObject({ error: 'update_repository_unavailable' })
  })
})


function setupDownload(expected: Uint8Array, platform = 'darwin') {
  const directory = mkdtempSync(join(tmpdir(), 'frees-update-test-'))
  directories.push(directory)
  const service = Object.create(FreesUpdateService.prototype) as FreesUpdateService
  const handlers = new Map<string, (...args: any[]) => unknown>()
  let tasks!: Tasks
  const app = {
    registry: {
      register(key: unknown, value: Tasks) { if (key === kTasks) tasks = value },
      async get(key: unknown) { if (key !== kTasks) throw new Error('unexpected registry access'); return tasks },
    },
    controller: { handle: (name: string, handler: (...args: any[]) => unknown) => handlers.set(name, handler), broadcast: vi.fn() },
    getLogger: () => ({ log: vi.fn(), warn: vi.fn() }),
    host: { getPath: () => directory },
  }
  pluginTasks(app as never, {} as never)
  const sha256 = createHash('sha256').update(expected).digest('hex')
  const downloadAsset = { ...asset, name: platform === 'win32' ? 'frees-craft-0.2.0-win-arm64-setup.exe' : 'frees-craft-0.2.0-darwin-arm64.zip' }
  const signedPayload = { ...payload, assets: [{ name: downloadAsset.name, bytes: expected.length, sha256 }] }
  const cache = join(directory, 'cache.json')
  Object.assign(service, {
    app: { ...app, version: '0.1.0' },
    getAppDataPath: () => cache,
    getUpdateTarget: async () => ({ platform, arch: 'arm64' }),
    lastCheck: {
      release: { ...release, assets: [downloadAsset] },
      payload: signedPayload,
      manifest: { payload: signedPayload, signature: 'fixture' },
      token: '',
    },
  })
  const fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  const output = join(directory, 'Frees Craft Updates', payload.version)
  const poll = () => handlers.get('task-poll')!({}) as Array<{ id: string; state: number; progress: { progress: number; total: number; speed: number; acceptRanges: boolean }; error?: Error }>
  return { service, fetchMock, output, cache, poll, cancel: (id: string) => handlers.get('task-operation')!({}, { type: 'cancel', id }), downloadAsset }
}

describe('signed update asset task and disk transaction', () => {
  it('streams a real file, validates its SHA-256 and completes the shared task', async () => {
    const bytes = Buffer.from('real archive fixture bytes')
    const { service, fetchMock, output, poll, downloadAsset } = setupDownload(bytes)
    fetchMock.mockResolvedValue(new Response(bytes))
    const result = await service.downloadUpdate(downloadAsset.name)
    expect(readFileSync(result.path)).toEqual(bytes)
    expect(readdirSync(output)).toEqual([downloadAsset.name])
    expect(poll()[0]).toMatchObject({ type: 'downloaUpdate', state: 2, operation: 'manual', version: '0.2.0', progress: { progress: bytes.length, total: bytes.length, speed: 0, acceptRanges: false } })
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  })
  it('shares one in-flight update task and permits retry after failure', async () => {
    const bytes = Buffer.from('fixture')
    const { service, fetchMock, downloadAsset } = setupDownload(bytes)
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }))
    const launches = () => Promise.allSettled([
      service.downloadUpdate(downloadAsset.name),
      service.downloadUpdate(downloadAsset.name),
    ])
    expect((await launches()).map(r => r.status)).toEqual(['rejected', 'rejected'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockResolvedValueOnce(new Response(bytes))
    const retry = await launches()
    expect(retry[0]).toMatchObject({ status: 'fulfilled' })
    expect(retry[1]).toEqual(retry[0])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it('restores a verified update after restart but ignores stale bytes, unsigned records and downgrades', async () => {
    const bytes = Buffer.from('fixture')
    const { service, fetchMock, cache, downloadAsset } = setupDownload(bytes)
    fetchMock.mockResolvedValue(new Response(bytes))
    const record = await service.downloadUpdate(downloadAsset.name)
    Object.assign(service, { downloaded: undefined, lastCheck: undefined })
    expect(await service.getDownloadedUpdate()).toEqual(record)
    const signedCache = readFileSync(cache)
    writeFileSync(cache, JSON.stringify({ [record.name]: record }))
    expect(await service.getDownloadedUpdate()).toBeNull()
    writeFileSync(cache, signedCache)
    writeFileSync(record.path, Buffer.from('changed'))
    expect(await service.getDownloadedUpdate()).toBeNull()
    writeFileSync(record.path, bytes)
    Object.assign((service as any).app, { version: '0.2.1' })
    expect(await service.getDownloadedUpdate()).toBeNull()
  })
  it('serializes installation across concurrent renderer requests and releases the lock after a miss', async () => {
    const { service } = setupDownload(Buffer.from('fixture'))
    const pending = service.installDownloadedUpdate('missing')
    const second = service.installDownloadedUpdate('missing')
    await Promise.all([
      expect(pending).rejects.toThrow('update_not_downloaded'),
      expect(second).rejects.toThrow('update_install_blocked'),
    ])
    await expect(service.installDownloadedUpdate('missing')).rejects.toThrow('update_not_downloaded')
  })
  it('releases the install guard when Windows cannot start the installer', async () => {
    const bytes = Buffer.from('fixture')
    const { service, fetchMock, downloadAsset } = setupDownload(bytes, 'win32')
    fetchMock.mockResolvedValue(new Response(bytes))
    await service.downloadUpdate(downloadAsset.name)
    const guard = { beginUpdateInstall: vi.fn(async () => []), cancelUpdateInstall: vi.fn(async () => {}) }
    const quit = vi.fn()
    Object.assign((service as any).app, { registry: { get: async () => guard }, quit })
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() })
    vi.mocked(spawn).mockImplementationOnce(() => {
      queueMicrotask(() => child.emit('error', new Error('installer unavailable')))
      return child as never
    })
    await expect(service.installDownloadedUpdate(downloadAsset.name)).rejects.toThrow('installer unavailable')
    expect(guard.cancelUpdateInstall).toHaveBeenCalledOnce()
    expect(child.unref).not.toHaveBeenCalled()
    expect(quit).not.toHaveBeenCalled()
  })
  it('rejects an oversized stream, removes partial bytes and preserves a previous verified file', async () => {
    const { service, fetchMock, output, poll, downloadAsset } = setupDownload(Buffer.from('abc'))
    mkdirSync(output, { recursive: true })
    writeFileSync(join(output, downloadAsset.name), 'previous verified release')
    fetchMock.mockResolvedValue(new Response(Buffer.from('abcd')))
    await expect(service.downloadUpdate(downloadAsset.name)).rejects.toThrow('update_asset_size_mismatch')
    expect(readdirSync(output)).toEqual([downloadAsset.name])
    expect(readFileSync(join(output, downloadAsset.name), 'utf8')).toBe('previous verified release')
    expect(poll()[0]).toMatchObject({ state: 3 })
  })
  it('rejects matching-length corrupted bytes and cleans the partial file', async () => {
    const { service, fetchMock, output, poll, downloadAsset } = setupDownload(Buffer.from('abc'))
    fetchMock.mockResolvedValue(new Response(Buffer.from('bad')))
    await expect(service.downloadUpdate(downloadAsset.name)).rejects.toThrow('update_asset_verify_failed')
    expect(readdirSync(output)).toEqual([])
    expect(poll()[0]).toMatchObject({ state: 3 })
  })
  it('keeps a slow transfer with fresh bytes alive, times out when it stalls and lets the same asset retry', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const bytes = Buffer.from('abcdef')
    const { service, fetchMock, output, poll, downloadAsset } = setupDownload(bytes)
    mkdirSync(output, { recursive: true })
    writeFileSync(join(output, downloadAsset.name), 'existing file')
    let source!: ReadableStreamDefaultController<Uint8Array>
    let cancelled = false
    const stream = new ReadableStream<Uint8Array>({
      start(controller) { source = controller; controller.enqueue(Buffer.from('ab')) },
      cancel() { cancelled = true },
    })
    fetchMock.mockResolvedValueOnce(new Response(stream))
    const stopped = expect(service.downloadUpdate(downloadAsset.name)).rejects.toThrow('update_asset_idle_timeout')
    await vi.waitFor(() => expect(poll()[0]?.progress.progress).toBe(2))
    await vi.advanceTimersByTimeAsync(50_000)
    source.enqueue(Buffer.from('cd'))
    await vi.waitFor(() => expect(poll()[0]?.progress.progress).toBe(4))
    await vi.advanceTimersByTimeAsync(20_000)
    expect(cancelled).toBe(false)
    await vi.advanceTimersByTimeAsync(40_000)
    await stopped
    expect(cancelled).toBe(true)
    expect(readdirSync(output)).toEqual([downloadAsset.name])
    expect(readFileSync(join(output, downloadAsset.name), 'utf8')).toBe('existing file')
    fetchMock.mockResolvedValueOnce(new Response(bytes))
    const retry = await service.downloadUpdate(downloadAsset.name)
    expect(readFileSync(retry.path)).toEqual(bytes)
  })

  it('propagates task-center cancellation through fetch and pipeline without a completed file', async () => {
    const { service, fetchMock, output, poll, cancel, downloadAsset } = setupDownload(Buffer.from('abcdef'))
    let cancelled = false
    const stream = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(Buffer.from('abc')) },
      cancel() { cancelled = true },
    })
    fetchMock.mockResolvedValue(new Response(stream))
    const result = service.downloadUpdate(downloadAsset.name)
    const rejected = expect(result).rejects.toMatchObject({ name: 'AbortError' })
    await vi.waitFor(() => expect(poll()[0]?.progress.progress).toBe(3))
    expect(poll()[0].progress).toMatchObject({ total: 6, acceptRanges: false })
    expect(poll()[0].progress.speed).toBeGreaterThan(0)
    cancel(poll()[0].id)
    await rejected
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true)
    expect(poll()[0]).toMatchObject({ state: 1, progress: { speed: 0 } })
    expect(cancelled).toBe(true)
    expect(readdirSync(output)).toEqual([])
  })
})
