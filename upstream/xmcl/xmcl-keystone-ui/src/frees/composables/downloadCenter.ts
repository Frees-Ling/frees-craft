import { computed, shallowRef, type InjectionKey } from 'vue'
import { TaskState, type Tasks, type TaskMonitor } from '@xmcl/runtime-api'
import { createTaskFeed } from './taskFeed'
import {
  DOWNLOAD_HISTORY_LIMIT,
  mergeDownloadHistory,
  readDownloadHistory,
  writeDownloadHistory,
  type DownloadHistoryEntry,
} from './downloadHistory'

export function createDownloadCenter(monitor: TaskMonitor) {
  const tasks = shallowRef<Tasks[]>([])
  const error = shallowRef('')
  const loading = shallowRef(true)
  let storage: Storage | undefined
  try { storage = globalThis.localStorage } catch { /* Some profiles disable persistence. */ }
  // A poll returns the entire session, including finished tasks. Track IDs
  // until they leave the feed so a clear does not resurrect them next poll.
  let recorded = new Set<string>()
  const starts = new Map<string, number>()
  const history = shallowRef<DownloadHistoryEntry[]>(readDownloadHistory(storage))
  const feed = createTaskFeed(monitor, (value) => {
    tasks.value = value
    loading.value = false
    const completed = value.filter(task => task.state !== TaskState.Running)
    const fresh = completed.filter(task => !recorded.has(task.id))
    recorded = new Set(completed.map(task => task.id))
    const now = Date.now()
    if (fresh.length) {
      const entries = mergeDownloadHistory([], fresh, now)
      for (const entry of entries) entry.startedAt = starts.get(entry.id) ?? now
      const ids = new Set(entries.map(entry => entry.id))
      history.value = [...entries, ...history.value.filter(entry => !ids.has(entry.id))]
        .sort((a, b) => b.startedAt - a.startedAt)
        .slice(0, DOWNLOAD_HISTORY_LIMIT)
      writeDownloadHistory(storage, history.value)
    }
    const live = new Set<string>()
    for (const task of value) {
      if (task.state !== TaskState.Running) continue
      live.add(task.id)
      if (!starts.has(task.id)) starts.set(task.id, now)
    }
    for (const id of starts.keys()) if (!live.has(id)) starts.delete(id)
  }, (value) => {
    loading.value = false
    error.value = value ? '无法读取任务状态，请重试。后台任务仍由启动器管理。' : ''
  })
  return {
    tasks, history, error, loading, ...feed,
    running: computed(() => tasks.value.filter(task => task.state === TaskState.Running)),
    async cancel(id: string) { await monitor.cancel(id); await feed.refresh() },
    async clear() { await monitor.clear(); await feed.refresh() },
    clearHistory() { history.value = []; writeDownloadHistory(storage, []) },
  }
}
export const kDownloadCenter: InjectionKey<ReturnType<typeof createDownloadCenter>> = Symbol('frees-download-center')
