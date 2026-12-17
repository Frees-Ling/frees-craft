import { TaskState, type Tasks } from '@xmcl/runtime-api'
import { safeTaskError } from './taskPresentation'

export interface DownloadHistoryEntry {
  id: string
  type: string
  key: string
  label: string
  source: string
  instance: string
  state: number
  progress: number
  total: number
  startedAt: number
  endedAt: number
  error: string
}

export const DOWNLOAD_HISTORY_KEY = 'frees-craft.download-history.v1'
export const DOWNLOAD_HISTORY_LIMIT = 300

function isTerminal(state: number) {
  return state !== TaskState.Running
}

/**
 * Strip query/hash from a task source. Signed download URLs can carry
 * credentials; persisted history must never keep them.
 */
export function sanitizeTaskSource(value: unknown): string {
  if (typeof value !== 'string' || !value) return ''
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? `${url.origin}${url.pathname}` : ''
  } catch {
    return value.startsWith('/') && !value.startsWith('//') ? value.split(/[?#]/, 1)[0] : ''
  }
}

function taskLabel(task: any): string {
  const candidate = task.filename ?? task.name ?? task.title ?? task.file ?? task.projectId ?? task.version
  return typeof candidate === 'string' ? candidate.slice(0, 200) : ''
}

function taskInstance(task: any): string {
  const candidate = task.instancePath ?? task.gameDirectory ?? task.instance
  return typeof candidate === 'string' ? candidate.slice(0, 500) : ''
}

function taskProgress(task: any): { progress: number, total: number } {
  const progress = task.progress
  if (progress && typeof progress === 'object') {
    return {
      progress: typeof progress.progress === 'number' ? progress.progress : 0,
      total: typeof progress.total === 'number' ? progress.total : 0,
    }
  }
  return { progress: 0, total: 0 }
}

export function mergeDownloadHistory(
  previous: DownloadHistoryEntry[],
  tasks: Tasks[],
  now = Date.now(),
): DownloadHistoryEntry[] {
  const byId = new Map(previous.map(entry => [entry.id, { ...entry }]))
  for (const task of tasks) {
    const existing = byId.get(task.id)
    const { progress, total } = taskProgress(task)
    const entry: DownloadHistoryEntry = {
      id: task.id,
      type: task.type,
      key: '', // The runtime key can include raw request data; the ledger is indexed by id.
      label: safeTaskError(taskLabel(task)) || existing?.label || '',
      source: sanitizeTaskSource((task as any).progress?.url) || existing?.source || '',
      instance: safeTaskError(taskInstance(task)) || existing?.instance || '',
      state: task.state,
      progress,
      total: total || existing?.total || 0,
      startedAt: existing?.startedAt ?? now,
      endedAt: isTerminal(task.state) ? (existing?.endedAt || now) : 0,
      // Errors can embed signed URLs or auth headers; never persist them raw.
      error: task.error ? safeTaskError(task.error) : '',
    }
    byId.set(task.id, entry)
  }
  return [...byId.values()]
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, DOWNLOAD_HISTORY_LIMIT)
}

export function readDownloadHistory(storage: Pick<Storage, 'getItem'> | undefined): DownloadHistoryEntry[] {
  if (!storage) return []
  try {
    const raw = storage.getItem(DOWNLOAD_HISTORY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is DownloadHistoryEntry =>
      entry && typeof entry.id === 'string' && typeof entry.type === 'string' &&
      [TaskState.Failed, TaskState.Cancelled, TaskState.Succeed].includes(entry.state) && Number.isFinite(entry.startedAt))
      .slice(0, DOWNLOAD_HISTORY_LIMIT)
      // Entries written by older builds may still contain raw error text.
      .map(entry => ({
        id: entry.id, type: entry.type, key: '', state: entry.state, startedAt: entry.startedAt,
        endedAt: Number.isFinite(entry.endedAt) ? entry.endedAt : 0,
        progress: Number.isFinite(entry.progress) ? entry.progress : 0,
        total: Number.isFinite(entry.total) ? entry.total : 0,
        source: sanitizeTaskSource(entry.source),
        label: typeof entry.label === 'string' ? safeTaskError(entry.label) : '',
        instance: typeof entry.instance === 'string' ? safeTaskError(entry.instance) : '',
        error: typeof entry.error === 'string' ? safeTaskError(entry.error) : '',
      }))
  } catch {
    return []
  }
}

export function writeDownloadHistory(storage: Pick<Storage, 'setItem'> | undefined, entries: DownloadHistoryEntry[]) {
  if (!storage) return
  try {
    storage.setItem(DOWNLOAD_HISTORY_KEY, JSON.stringify(entries))
  } catch {
    // History is a convenience; a full/unavailable storage must not break downloads.
  }
}

export function filterDownloadHistory(
  entries: DownloadHistoryEntry[],
  filter: 'all' | 'succeeded' | 'failed' | 'cancelled',
  query = '',
): DownloadHistoryEntry[] {
  const q = query.trim().toLowerCase()
  return entries.filter(entry => {
    if (filter === 'succeeded' && entry.state !== TaskState.Succeed) return false
    if (filter === 'failed' && entry.state !== TaskState.Failed) return false
    if (filter === 'cancelled' && entry.state !== TaskState.Cancelled) return false
    if (!q) return true
    return `${entry.label} ${entry.type} ${entry.instance} ${entry.source}`.toLowerCase().includes(q)
  })
}
