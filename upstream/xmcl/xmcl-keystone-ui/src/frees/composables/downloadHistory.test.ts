import { describe, expect, it } from 'vitest'
import { TaskState, type Tasks } from '@xmcl/runtime-api'
import {
  DOWNLOAD_HISTORY_LIMIT,
  filterDownloadHistory,
  mergeDownloadHistory,
  readDownloadHistory,
  sanitizeTaskSource,
  writeDownloadHistory,
} from './downloadHistory'

function task(overrides: Partial<Tasks> = {}): Tasks {
  return {
    id: 't1',
    type: 'installModrinthFile',
    key: 'k1',
    substate: {},
    state: TaskState.Running,
    progress: { url: 'https://cdn.example.com/a.jar?token=secret#frag', total: 100, progress: 40, acceptRanges: true, speed: 10 },
    ...overrides,
  } as Tasks
}

describe('downloadHistory', () => {
  it('strips signed query and hash from sources', () => {
    expect(sanitizeTaskSource('https://cdn.example.com/a.jar?token=secret#frag')).toBe('https://cdn.example.com/a.jar')
    expect(sanitizeTaskSource('/local/path?a=1')).toBe('/local/path')
    expect(sanitizeTaskSource('')).toBe('')
  })

  it('records running then terminal state with timestamps', () => {
    const running = mergeDownloadHistory([], [task()], 1000)
    expect(running).toHaveLength(1)
    expect(running[0].startedAt).toBe(1000)
    expect(running[0].endedAt).toBe(0)
    expect(running[0].source).not.toContain('secret')

    const done = mergeDownloadHistory(running, [task({ state: TaskState.Succeed })], 2000)
    expect(done[0].state).toBe(TaskState.Succeed)
    expect(done[0].startedAt).toBe(1000)
    expect(done[0].endedAt).toBe(2000)
  })

  it('redacts signed URLs and tokens from persisted errors', () => {
    const history = mergeDownloadHistory([], [task({
      state: TaskState.Failed,
      error: { message: 'download failed https://cdn.example.com/a.jar?token=secret authorization: Bearer abc123' },
    } as any)], 1000)
    expect(history[0].error).toContain('https://cdn.example.com/a.jar')
    expect(history[0].error).not.toContain('secret')
    expect(history[0].error).not.toContain('abc123')
  })

  it('sanitizes legacy persisted errors on read', () => {
    const storage = {
      getItem: () => JSON.stringify([{
        id: 'a', type: 'x', state: 3, startedAt: 1,
        error: 'failed https://cdn.example.com/a.jar?token=legacy-secret',
      }]),
    }
    expect(readDownloadHistory(storage)[0].error).not.toContain('legacy-secret')
  })

  it('keeps finished tasks after they leave the feed', () => {
    const history = mergeDownloadHistory([], [task({ state: TaskState.Failed })], 1000)
    const next = mergeDownloadHistory(history, [], 5000)
    expect(next).toHaveLength(1)
    expect(next[0].state).toBe(TaskState.Failed)
  })

  it('caps history to the limit', () => {
    const tasks = Array.from({ length: DOWNLOAD_HISTORY_LIMIT + 20 }, (_, i) => task({ id: `t${i}` }))
    expect(mergeDownloadHistory([], tasks, 1000)).toHaveLength(DOWNLOAD_HISTORY_LIMIT)
  })

  it('reads only valid persisted entries and ignores corrupt storage', () => {
    const storage = { getItem: (key: string) => key === 'frees-craft.download-history.v1' ? JSON.stringify([{ id: 'a', type: 'x', state: 2, startedAt: 1 }, { bad: true }]) : null }
    expect(readDownloadHistory(storage).map(entry => entry.id)).toEqual(['a'])
    expect(readDownloadHistory({ getItem: () => '{oops' })).toEqual([])
    expect(readDownloadHistory({ getItem: () => { throw new Error('denied') } })).toEqual([])
  })

  it('writes history without throwing on unavailable storage', () => {
    let saved = ''
    writeDownloadHistory({ setItem: (_key, value) => { saved = value } }, [])
    expect(saved).toBe('[]')
    expect(() => writeDownloadHistory({ setItem: () => { throw new Error('quota') } }, [])).not.toThrow()
  })

  it('filters by final state and query', () => {
    const history = mergeDownloadHistory([], [
      task({ id: 'a', state: TaskState.Succeed, filename: 'Sodium' } as any),
      task({ id: 'b', state: TaskState.Failed }),
      task({ id: 'c', state: TaskState.Cancelled }),
    ], 1000)
    expect(filterDownloadHistory(history, 'succeeded')).toHaveLength(1)
    expect(filterDownloadHistory(history, 'failed')).toHaveLength(1)
    expect(filterDownloadHistory(history, 'cancelled')).toHaveLength(1)
    expect(filterDownloadHistory(history, 'all', 'sodium')).toHaveLength(1)
  })
})
