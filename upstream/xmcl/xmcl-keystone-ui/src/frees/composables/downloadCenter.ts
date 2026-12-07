import { computed, shallowRef, type InjectionKey } from 'vue'
import { TaskState, type Tasks, type TaskMonitor } from '@xmcl/runtime-api'
import { createTaskFeed } from './taskFeed'
import {
  mergeDownloadHistory,
  readDownloadHistory,
  writeDownloadHistory,
  type DownloadHistoryEntry,
} from './downloadHistory'

export function createDownloadCenter(monitor: TaskMonitor) {
  const tasks = shallowRef<Tasks[]>([])
  const error = shallowRef('')
  const loading = shallowRef(true)
  const storage = typeof localStorage === 'undefined' ? undefined : localStorage
  const history = shallowRef<DownloadHistoryEntry[]>(readDownloadHistory(storage))
  const feed = createTaskFeed(monitor, (value) => {
    tasks.value = value
    loading.value = false
    history.value = mergeDownloadHistory(history.value, value)
    writeDownloadHistory(storage, history.value)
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
