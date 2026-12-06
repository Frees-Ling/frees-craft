import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTaskFeed } from '../upstream/xmcl/xmcl-keystone-ui/src/frees/composables/taskFeed'
import { safeTaskError, safeTaskSource, taskProgress } from '../upstream/xmcl/xmcl-keystone-ui/src/frees/composables/taskPresentation'

afterEach(() => vi.useRealTimers())
function fixture() {
  let listener: (active: boolean) => void = () => {}
  const monitor = {
    check: vi.fn(async () => false), poll: vi.fn(async () => ['done']),
    on: vi.fn((_: string, fn: typeof listener) => { listener = fn }), removeListener: vi.fn(),
  }
  const update = vi.fn(), report = vi.fn()
  const feed = createTaskFeed(monitor, update, report)
  return { monitor, update, report, feed, emit: (active: boolean) => listener(active) }
}
describe('application task feed', () => {
  it('polls only active work and fetches completion history once', async () => {
    vi.useFakeTimers()
    const { feed, monitor, update, emit } = fixture()
    feed.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(update).toHaveBeenCalledWith(['done'])
    await vi.advanceTimersByTimeAsync(3000)
    expect(monitor.poll).toHaveBeenCalledTimes(1)
    emit(true)
    await vi.advanceTimersByTimeAsync(1600)
    expect(monitor.poll.mock.calls.length).toBeGreaterThan(2)
    emit(false)
    await vi.advanceTimersByTimeAsync(0)
    const completed = monitor.poll.mock.calls.length
    await vi.advanceTimersByTimeAsync(3000)
    expect(monitor.poll).toHaveBeenCalledTimes(completed)
    feed.stop()
    expect(monitor.removeListener).toHaveBeenCalledOnce()
  })
  it('does not let a stale initial check override a newer activity event', async () => {
    vi.useFakeTimers()
    const f = fixture()
    let resolve!: (active: boolean) => void
    f.monitor.check.mockImplementationOnce(() => new Promise(r => { resolve = r }))
    f.feed.start()
    f.emit(true)
    resolve(false)
    await vi.advanceTimersByTimeAsync(1600)
    expect(f.monitor.poll.mock.calls.length).toBeGreaterThan(2)
    f.feed.stop()
  })
  it('does not lose completion arriving while a poll is in flight', async () => {
    const f = fixture()
    let resolve!: (value: string[]) => void
    f.monitor.poll.mockImplementationOnce(() => new Promise(r => { resolve = r }))
    f.feed.start()
    f.emit(false)
    resolve(['running'])
    await f.feed.refresh()
    await Promise.resolve()
    expect(f.monitor.poll).toHaveBeenCalledTimes(2)
    expect(f.update).toHaveBeenLastCalledWith(['done'])
    f.feed.stop()
  })
  it('reports transport failures without replacing tasks with an empty list', async () => {
    const f = fixture()
    f.monitor.poll.mockRejectedValueOnce(new Error('ipc unavailable'))
    f.feed.start()
    await f.feed.refresh()
    expect(f.report).toHaveBeenCalledWith(expect.any(Error))
    expect(f.update).not.toHaveBeenCalled()
    f.feed.stop()
  })
})
it('keeps unknown totals indeterminate and only estimates byte downloads', () => {
  expect(taskProgress({ total: 0, progress: 20, speed: 3 }).percent).toBeUndefined()
  expect(taskProgress({ total: 100, progress: 20, speed: 4 }).seconds).toBeUndefined()
  expect(taskProgress({ total: 100, progress: 20, speed: 4, url: 'https://example.org' }).seconds).toBe(20)
  expect(taskProgress({ total: 100, progress: 200 }).percent).toBe(100)
})
it('redacts URL credentials/query strings and token-bearing failure messages', () => {
  expect(safeTaskSource('https://user:pass@example.org/a?token=secret#token')).toBe('https://example.org/a')
  expect(safeTaskError(new Error('failed https://example.org/a?token=secret Bearer abc token=def'))).toBe('failed https://example.org/a Bearer [已隐藏] token=[已隐藏]')
})
