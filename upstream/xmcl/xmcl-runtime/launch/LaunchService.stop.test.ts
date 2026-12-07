import { describe, expect, it, vi } from 'vitest'
vi.mock('create-desktop-shortcuts/src/windows.vbs', () => ({ default: '' }))
vi.mock('~/app', () => ({ Inject: () => () => {}, LauncherAppKey: Symbol(), kGameDataPath: Symbol() }))
vi.mock('~/user', () => ({ kUserTokenStorage: Symbol() }))
vi.mock('./VersionService', () => ({ VersionService: class {} }))
const { LaunchService } = await import('./LaunchService')
function fixture(side = 'client', launchId = 'current') {
  const kill = vi.fn(), write = vi.fn()
  const service = Object.create(LaunchService.prototype) as InstanceType<typeof LaunchService>
  Object.assign(service, { processes: { 42: { side, launchId, ready: true, process: { kill, stdin: { write } } } } })
  return { service, kill, write }
}
describe('identity-bound client stop', () => {
  it('refuses a reused PID before signaling the replacement', async () => {
    const f = fixture()
    await expect(f.service.kill(42, false, 'stale')).rejects.toThrow('game_process_changed')
    expect(f.kill).not.toHaveBeenCalled()
  })
  it('never stops a server through the client identity-bound operation', async () => {
    const f = fixture('server')
    await expect(f.service.kill(42, false, 'current')).rejects.toThrow('game_process_changed')
    expect(f.kill).not.toHaveBeenCalled(); expect(f.write).not.toHaveBeenCalled()
  })
  it('stops the verified client and preserves existing server stop semantics', async () => {
    const f = fixture()
    await f.service.kill(42, false, 'current')
    expect(f.kill).toHaveBeenCalledOnce()
    const server = fixture('server')
    await server.service.kill(42)
    expect(server.write).toHaveBeenCalledWith('/stop\n')
  })
})
