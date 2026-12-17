import type { FreesUpdateChannel, FreesUpdateDownloadResult } from '@xmcl/runtime-api'
import { ref, shallowRef, watch } from 'vue'

export const UPDATE_CACHE_KEY = 'frees-craft.update-last-check'
const channelKey = 'frees-craft.update-channel'
const autoKey = 'frees-craft.auto-download-update'
function get(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}
function put(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* Session settings still work. */ }
}

const initial = get(channelKey)
export const updateChannel = ref<FreesUpdateChannel>(initial === 'stable' || initial === 'beta' ? initial : 'alpha')
export const autoDownloadUpdate = ref(get(autoKey) === '1')
export const updateVersion = ref('')
export const downloaded = shallowRef<FreesUpdateDownloadResult | null>(null)
export const updateBusy = ref(false)
let revision = 0

watch(autoDownloadUpdate, value => put(autoKey, value ? '1' : '0'), { flush: 'sync' })
watch(updateChannel, value => {
  revision++
  updateVersion.value = ''
  downloaded.value = null
  put(channelKey, value)
}, { flush: 'sync' })

// A manual check, or a channel switch and back, invalidates old async results.
export function beginUpdateCheck(currentVersion: string) {
  const ticket = ++revision
  const channel = updateChannel.value
  const current = () => ticket === revision
  function publish(version: string, assetName: string, cached = false) {
    if (!current()) return
    updateVersion.value = version
    downloaded.value = null
    if (!cached) put(UPDATE_CACHE_KEY, JSON.stringify({ currentVersion, at: Date.now(), version, channel, assetName }))
  }
  function accept(record: FreesUpdateDownloadResult | null, version: string, assetName: string) {
    if (!current() || !record || !assetName || record.name !== assetName || record.version !== version || version !== updateVersion.value) return false
    downloaded.value = record
    return true
  }
  return { channel, current, publish, accept }
}

export function readUpdateCache(currentVersion: string, maxAge: number) {
  try {
    const cached = JSON.parse(get(UPDATE_CACHE_KEY) ?? 'null')
    if (!cached || cached.channel !== updateChannel.value || !Number.isFinite(cached.at)
      || cached.at > Date.now() || Date.now() - cached.at >= maxAge
      || typeof cached.version !== 'string' || typeof cached.assetName !== 'string'
      || cached.currentVersion !== currentVersion) return undefined
    return cached as { version: string; assetName: string }
  } catch { return undefined }
}
