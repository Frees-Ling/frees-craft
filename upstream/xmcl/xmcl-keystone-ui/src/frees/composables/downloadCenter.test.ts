import { TaskState, type TaskMonitor, type Tasks } from '@xmcl/runtime-api'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDownloadCenter } from './downloadCenter'
import { readDownloadHistory } from './downloadHistory'

afterEach(() => { vi.unstubAllGlobals() })
function fixture() {
  let values: Tasks[] = []
  const storage = { getItem: () => null, setItem: vi.fn() }
  vi.stubGlobal('localStorage', storage)
  const monitor = {
    poll: async () => values,
    check: async () => false,
    on: vi.fn(),
    removeListener: vi.fn(),
  } as unknown as TaskMonitor
  const center = createDownloadCenter(monitor)
  return { center, storage, publish: (tasks: Tasks[]) => { values = tasks } }
}
const task = (id: string, state: TaskState) => ({ id, state, key: 'private-not-for-storage', type: 'installVersion', substate: {} } as unknown as Tasks)

describe('download center persistence', () => {
  it('persists only transitions to finished and never resurrects a cleared entry', async () => {
    const { center, storage, publish } = fixture()
    publish([task('a', TaskState.Running)])
    center.start()
    await center.refresh()
    expect(center.running.value).toHaveLength(1)
    expect(storage.setItem).not.toHaveBeenCalled()
    publish([task('a', TaskState.Succeed)])
    await center.refresh()
    await center.refresh()
    expect(storage.setItem).toHaveBeenCalledOnce()
    expect(storage.setItem.mock.calls[0][1]).not.toContain('private-not-for-storage')
    center.clearHistory()
    await center.refresh()
    expect(center.history.value).toEqual([])
    publish([task('a', TaskState.Succeed), task('b', TaskState.Failed)])
    await center.refresh()
    expect(center.history.value.map(t => t.id)).toEqual(['b'])
    center.stop()
  })
  it('cleans legacy metadata and omits stale running tasks after restart', () => {
    const getItem = () => JSON.stringify([
      { ...task('a', TaskState.Running), startedAt: 1 },
      { ...task('b', TaskState.Failed), startedAt: 2, source: 'https://example.org/x?token=legacy', label: 'Bearer password' },
    ])
    const history = readDownloadHistory({ getItem })
    expect(history.map(entry => entry.id)).toEqual(['b'])
    expect(history[0].source).toBe('https://example.org/x')
    expect(JSON.stringify(history)).not.toMatch(/legacy|password|private-not-for-storage/)
  })
})
