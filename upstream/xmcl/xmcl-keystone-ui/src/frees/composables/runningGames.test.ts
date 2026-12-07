import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import type { GameProcess, LaunchService } from '@xmcl/runtime-api'
import { createRunningGames } from './runningGames'
const process = (pid = 42, launchId = 'first', side: 'client' | 'server' = 'client') => ({ pid, launchId, side, ready: false, options: { gameDirectory: '/game', version: '1.20.1' } }) as GameProcess
function fixture() {
  const service = Object.assign(new EventEmitter(), {
    getGameProcesses: vi.fn(async () => [] as GameProcess[]), getGameProcess: vi.fn(async (_pid: number) => process()), kill: vi.fn(async () => {}),
  })
  const center = createRunningGames(service as unknown as LaunchService)
  return { service, center }
}
describe('running client event state', () => {
  it('filters servers and updates start/readiness/exit without polling', async () => {
    const { center, service } = fixture()
    service.getGameProcesses.mockResolvedValue([process(42), process(80, 'server', 'server')])
    center.start(); await center.refresh()
    expect(center.games.value.map(g => g.pid)).toEqual([42])
    service.emit('minecraft-window-ready', { pid: 42, launchId: 'first' })
    expect(center.games.value[0].ready).toBe(true)
    service.emit('minecraft-start', { pid: 43, launchId: 'second', gameDirectory: '/second', version: '1.21', side: 'client' })
    service.emit('minecraft-exit', { pid: 42, launchId: 'first' })
    expect(center.games.value.map(g => g.pid)).toEqual([43])
    center.dispose()
    expect(service.listenerCount('minecraft-exit')).toBe(0)
  })
  it('does not resurrect an exited game from an older in-flight query', async () => {
    const { center, service } = fixture()
    let resolve!: (value: GameProcess[]) => void
    service.getGameProcesses.mockImplementation(() => new Promise(r => { resolve = r }))
    center.start()
    service.emit('minecraft-exit', { pid: 42, launchId: 'first' })
    resolve([process()]); await Promise.resolve(); await Promise.resolve()
    expect(center.games.value).toEqual([])
    center.dispose()
  })
  it('retains a running game when its ready event precedes the initial query result', async () => {
    const { center, service } = fixture()
    let resolve!: (value: GameProcess[]) => void
    service.getGameProcesses.mockImplementation(() => new Promise(r => { resolve = r }))
    center.start()
    service.emit('minecraft-window-ready', { pid: 42, launchId: 'first' })
    resolve([process()]); await Promise.resolve(); await Promise.resolve()
    expect(center.games.value).toMatchObject([{ pid: 42, ready: true }])
    center.dispose()
  })
  it('rejects stale process identity and never sends an unverified stop', async () => {
    const { center, service } = fixture()
    service.getGameProcesses.mockResolvedValue([process()]); center.start(); await center.refresh()
    const old = center.games.value[0]
    service.getGameProcess.mockResolvedValue(process(42, 'replacement'))
    await expect(center.stop(old)).rejects.toThrow('发生变化')
    expect(service.kill).not.toHaveBeenCalled()
    center.dispose()
  })
  it('passes the launch identity to runtime and clears pending stop only on matching exit', async () => {
    const { center, service } = fixture()
    service.getGameProcesses.mockResolvedValue([process()]); center.start(); await center.refresh()
    const game = center.games.value[0]
    await center.stop(game)
    expect(service.kill).toHaveBeenCalledWith(42, false, 'first')
    expect(center.isStopping(game)).toBe(true)
    service.emit('minecraft-exit', { pid: 42, launchId: 'unrelated' })
    expect(center.isStopping(game)).toBe(true)
    service.emit('minecraft-exit', { pid: 42, launchId: 'first' })
    expect(center.isStopping(game)).toBe(false)
    center.dispose()
  })
})
