import { EventEmitter, once } from 'events'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MutexManager from '../app/MutexManager'
import { LaunchService } from './LaunchService'

const h = vi.hoisted(() => ({ launchServer: vi.fn(), complete: vi.fn(), error: vi.fn(), log: vi.fn() }))
vi.mock('@xmcl/core', async (importOriginal) => ({
  ...await importOriginal<typeof import('@xmcl/core')>(),
  launchServer: h.launchServer,
}))
vi.mock('create-desktop-shortcuts/src/windows.vbs', () => ({ default: '' }))
vi.mock('~/app', () => ({ Inject: () => () => {}, LauncherAppKey: Symbol(), kGameDataPath: Symbol() }))
vi.mock('~/service', () => ({
  ExposeServiceKey: () => () => {},
  AbstractService: class extends EventEmitter {
    constructor(public app: unknown) { super() }
    getAppDataPath(path: string) { return path }
    log = h.log
    warn() {}
    error = h.error
  },
}))
vi.mock('./VersionService', () => ({ VersionService: class {} }))
vi.mock('~/user', () => ({ kUserTokenStorage: Symbol() }))
vi.mock('~/encoding', () => ({ kEncodingWorker: Symbol() }))
vi.mock('~/user/YggdrasilSeriveRegistry', () => ({ kYggdrasilSeriveRegistry: Symbol() }))
vi.mock('~/infra/recoverRestore', () => ({ recoverRestore: vi.fn() }))
vi.mock('../infra/telemetry_context', () => ({ runWithInternalSpan: (_name: string, operation: () => unknown) => operation() }))
vi.mock('./LaunchHistoryStore', () => ({
  LaunchHistoryStore: class {
    async begin() {}
    complete = h.complete
  },
}))

async function setup() {
  const app = { mutex: undefined as unknown, platform: { os: 'linux' } }
  app.mutex = new MutexManager(app as never)
  const versionService = { resolveServerVersion: vi.fn().mockResolvedValue({ id: 'v', minecraftVersion: '1' }) }
  const encoder = {
    guessEncodingByBuffer: vi.fn().mockResolvedValue('utf8'),
    decode: vi.fn(async (buf: Buffer) => buf.toString()),
  }
  const service = new LaunchService(app as never, () => '/data', {} as never, encoder as never, versionService as never)
  vi.spyOn(service, 'generateServerOptions').mockResolvedValue({ javaPath: '/jre/bin/java', extraExecOption: { env: { PRIVATE_SETTING: 'synthetic-value' } } } as never)
  const stdout = new EventEmitter()
  const stderr = new EventEmitter()
  const child = Object.assign(new EventEmitter(), { pid: 42, unref: vi.fn(), stdout, stderr })
  h.launchServer.mockResolvedValue(child)
  await service.launch({ java: '/jre/bin/java', side: 'server', version: 'v', gameDirectory: '/game' } as never)
  return { service, child, stdout, stderr, encoder }
}

describe('Minecraft exit output processing', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    h.complete.mockResolvedValue(undefined)
  })

  it('does not dump inherited environment variables when launching', async () => {
    const { child, service } = await setup()
    expect(JSON.stringify(h.log.mock.calls)).not.toContain('synthetic-value')
    const exited = once(service, 'minecraft-exit')
    child.emit('exit', 0, null)
    await exited
  })

  it('bounds diagnostic output for long runs without dropping the final failure', async () => {
    const { service, child, stdout, stderr } = await setup()
    const size = 1024 * 1024
    const chunk = Buffer.alloc(65536, 65)
    for (let i = 0; i < 20; i++) {
      stdout.emit('data', chunk)
      stderr.emit('data', chunk)
    }
    stderr.emit('data', Buffer.from('terminal failure'))
    const exited = once(service, 'minecraft-exit')
    child.emit('exit', 1, null)
    const [event] = await exited
    for (const tail of [event.stdLog, event.errorLog, h.complete.mock.calls[0][2].launcherOutput]) {
      expect(tail.startsWith('[earlier output truncated]')).toBe(true)
      expect(tail.length).toBeLessThan(size + 40)
    }
    expect(event.errorLog.endsWith('terminal failure')).toBe(true)
  })

  it('keeps final stderr arriving after exit but before the process pipes close', async () => {
    const { service, child, stderr } = await setup()
    Object.assign(stderr, { readable: true })
    const exited = once(service, 'minecraft-exit')
    child.emit('exit', 1, null)
    expect(service.getProcesses()).toEqual([])
    await new Promise(resolve => setImmediate(resolve))
    expect(h.complete).not.toHaveBeenCalled()
    stderr.emit('data', Buffer.from('final crash line'))
    child.emit('close', 1, null)
    const [event] = await exited
    expect(event.errorLog).toBe('final crash line')
    expect(h.complete).toHaveBeenCalledOnce()
  })

  it('does not pass accumulated output work to Promise.all at process exit', async () => {
    const { service, child, stdout } = await setup()
    const collected = vi.fn()
    service.on('minecraft-stdout', collected)
    const chunk = Buffer.from('test log')
    for (let i = 0; i < 2_000; i++) stdout.emit('data', chunk)
    await vi.waitFor(() => expect(collected).toHaveBeenCalledTimes(2_000))
    const exited = once(service, 'minecraft-exit')

    // Check synchronously at ChildProcess exit, where the old unbounded
    // aggregation happened. Don't require millions of chunks to reach V8's cap.
    const all = vi.spyOn(Promise, 'all')
    try {
      child.emit('exit', 0, null)
      expect(all).not.toHaveBeenCalled()
    } finally {
      all.mockRestore()
    }
    const [event] = await exited
    expect(event.stdLog.split('\n')).toHaveLength(2_000)
    expect(h.complete).toHaveBeenCalledOnce()
  })

  it('waits for both streams at exit, even if a decoder rejects during the run', async () => {
    const { service, child, stdout, stderr, encoder } = await setup()
    let finishStdout!: (value: string) => void
    let finishStderr!: (value: string) => void
    const failure = new Error('cannot decode chunk')
    encoder.decode.mockRejectedValueOnce(failure)
    stderr.emit('data', Buffer.from('bad'))
    await vi.waitFor(() => expect(h.error).toHaveBeenCalledWith(failure))
    encoder.decode
      .mockReturnValueOnce(new Promise(resolve => { finishStdout = resolve }))
      .mockReturnValueOnce(new Promise(resolve => { finishStderr = resolve }))
    stdout.emit('data', Buffer.from('stdout'))
    stderr.emit('data', Buffer.from('stderr'))
    const exited = once(service, 'minecraft-exit')
    child.emit('exit', 1, null)
    expect(service.getProcesses()).toEqual([])
    finishStderr('stderr')
    await new Promise(resolve => setImmediate(resolve))
    expect(h.complete).not.toHaveBeenCalled()

    finishStdout('stdout')
    const [event] = await exited
    expect(event).toMatchObject({ code: 1, errorLog: 'stderr', stdLog: 'stdout' })
    expect(h.complete).toHaveBeenCalledWith('/game', expect.any(String), expect.objectContaining({
      exitCode: 1,
      launcherOutput: '[stderr] stderr[stdout] stdout',
    }))
    expect(h.error).toHaveBeenCalledOnce()
  })
})
