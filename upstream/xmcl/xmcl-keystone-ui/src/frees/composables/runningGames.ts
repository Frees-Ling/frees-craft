import { shallowRef } from 'vue'
import type { GameProcess, LaunchOptions, LaunchService } from '@xmcl/runtime-api'

export interface RunningGame {
  pid: number
  launchId: string
  path: string
  version: string
  ready: boolean
}
type ProcessService = Pick<LaunchService, 'on' | 'removeListener' | 'getGameProcesses' | 'getGameProcess' | 'kill'>
const key = (game: Pick<RunningGame, 'pid' | 'launchId'>) => `${game.pid}:${game.launchId}`

/** Event-driven view of tracked client processes. Server processes are excluded. */
export function createRunningGames(service: ProcessService) {
  const games = shallowRef<RunningGame[]>([])
  const stopping = shallowRef(new Set<string>())
  const loading = shallowRef(false)
  const error = shallowRef('')
  const records = new Map<number, RunningGame>()
  const touched = new Map<number, number>()
  const ready = new Set<string>()
  let revision = 0, query = 0, active = false
  const publish = () => { games.value = [...records.values()].sort((a, b) => a.pid - b.pid) }
  const stopPending = (game: Pick<RunningGame, 'pid' | 'launchId'>) => {
    const next = new Set(stopping.value); next.delete(key(game)); stopping.value = next
  }
  const onStart = (event: LaunchOptions & { pid: number; launchId: string }) => {
    touched.set(event.pid, ++revision)
    if (event.side === 'server') { records.delete(event.pid); publish(); return }
    records.set(event.pid, { pid: event.pid, launchId: event.launchId, path: event.gameDirectory, version: event.version, ready: ready.has(key(event)) })
    publish()
  }
  const onReady = (event: { pid: number; launchId: string }) => {
    touched.set(event.pid, ++revision)
    ready.add(key(event))
    const current = records.get(event.pid)
    if (current?.launchId === event.launchId) records.set(event.pid, { ...current, ready: true })
    publish()
  }
  const onExit = (event: { pid: number; launchId: string }) => {
    touched.set(event.pid, ++revision)
    if (records.get(event.pid)?.launchId === event.launchId) records.delete(event.pid)
    ready.delete(key(event)); stopPending(event); publish()
  }
  async function refresh() {
    const generation = ++query, atRevision = revision
    loading.value = true; error.value = ''
    try {
      const processes = await service.getGameProcesses()
      if (!active || generation !== query) return
      const snapshot = new Map<number, RunningGame>()
      for (const process of processes) {
        if (process.side !== 'client') continue
        if ((touched.get(process.pid) ?? 0) > atRevision && !ready.has(key(process))) continue
        snapshot.set(process.pid, { pid: process.pid, launchId: process.launchId, path: process.options.gameDirectory, version: process.options.version, ready: process.ready || ready.has(key(process)) })
      }
      for (const [pid, game] of records) if ((touched.get(pid) ?? 0) > atRevision) snapshot.set(pid, game)
      records.clear(); for (const [pid, game] of snapshot) records.set(pid, game)
      publish()
    } catch {
      if (active && generation === query) error.value = '无法读取运行中的游戏，请重试。'
    } finally { if (active && generation === query) loading.value = false }
  }
  function start() {
    if (active) return
    active = true
    service.on('minecraft-start', onStart)
    service.on('minecraft-window-ready', onReady)
    service.on('minecraft-exit', onExit)
    void refresh()
  }
  function dispose() {
    active = false; ++query
    service.removeListener('minecraft-start', onStart)
    service.removeListener('minecraft-window-ready', onReady)
    service.removeListener('minecraft-exit', onExit)
  }
  async function stop(game: RunningGame, force = false) {
    const current: GameProcess | undefined = await service.getGameProcess(game.pid)
    if (!current || current.side !== 'client' || current.launchId !== game.launchId || current.options.gameDirectory !== game.path) {
      stopPending(game)
      await refresh()
      throw new Error('该游戏进程已结束或发生变化，未发送停止信号。')
    }
    stopping.value = new Set([...stopping.value, key(game)])
    try { await service.kill(game.pid, force, game.launchId) }
    catch (e) { stopPending(game); throw e }
  }
  return { games, stopping, loading, error, start, refresh, dispose, stop, isStopping: (game: RunningGame) => stopping.value.has(key(game)) }
}
