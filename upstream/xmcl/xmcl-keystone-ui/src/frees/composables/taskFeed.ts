/** One app-level feed. The runtime owns task execution and session history. */
export interface TaskFeedMonitor<T> {
  poll(): Promise<T[]>
  check(): Promise<boolean>
  on(event: 'task-activated', listener: (active: boolean) => void): unknown
  removeListener(event: 'task-activated', listener: (active: boolean) => void): unknown
}

export function createTaskFeed<T>(monitor: TaskFeedMonitor<T>, update: (tasks: T[]) => void, report: (error: unknown) => void) {
  let stopped = true
  let active = false
  let pending: Promise<void> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let generation = 0
  let dirty = false
  let activityRevision = 0

  function schedule() {
    if (timer) clearTimeout(timer)
    if (!stopped && active) timer = setTimeout(() => { void refresh() }, 750)
  }
  function refresh(): Promise<void> {
    if (stopped) return Promise.resolve()
    if (pending) return pending
    const current = generation
    pending = monitor.poll().then((tasks) => {
      if (!stopped && current === generation) { update(tasks); report(undefined) }
    }).catch((error: unknown) => {
      if (!stopped && current === generation) report(error)
    }).finally(() => {
      pending = undefined
      if (dirty && !stopped) { dirty = false; void refresh() } else schedule()
    })
    return pending
  }
  const activated = (value: boolean) => {
    activityRevision++
    active = value
    if (timer) clearTimeout(timer)
    // A completion event always triggers one final poll, preserving the result.
    if (pending) dirty = true
    else void refresh()
  }
  return {
    refresh,
    start() {
      if (!stopped) return
      stopped = false
      const current = ++generation
      const revision = activityRevision
      monitor.on('task-activated', activated)
      void monitor.check().then((value) => {
        if (!stopped && current === generation && revision === activityRevision) { active = value; void refresh() }
      }).catch(report)
      void refresh()
    },
    stop() {
      stopped = true
      generation++
      if (timer) clearTimeout(timer)
      monitor.removeListener('task-activated', activated)
    },
  }
}
