<template>
  <section>
    <div class="screens-toolbar">
      <input v-model="query" class="ui-input" placeholder="搜索截图" aria-label="搜索截图">
      <select v-model="sort" class="ui-select" aria-label="截图排序"><option value="newest">最新优先</option><option value="oldest">最早优先</option><option value="name">名称</option><option value="size">体积从大到小</option></select>
      <button class="ui-btn secondary" @click="view = view === 'grid' ? 'list' : 'grid'">{{ view === 'grid' ? '列表' : '网格' }}</button>
      <button class="ui-btn secondary" :disabled="busy" @click="run(importFiles)">导入图片</button>
      <button class="ui-btn ghost" :disabled="loading" @click="refresh">刷新</button>
    </div>
    <p v-if="error" class="ui-compact-error" role="alert">{{ error }}</p><p v-if="message" class="ui-note" role="status">{{ message }}</p>
    <p v-if="loading" class="ui-muted" role="status">正在读取截图…</p>
    <div v-else-if="!filtered.length" class="ui-empty"><h3>{{ query ? '没有匹配的截图' : '还没有截图' }}</h3><p>在游戏中按 F2 拍摄；也可以导入图片。</p></div>
    <div v-else :class="view === 'grid' ? 'screens-grid' : 'screens-list'">
      <article v-for="item in filtered" :key="item.url" class="ui-card screen-item">
        <button class="screen-image" :aria-label="`预览 ${item.name}`" @click="preview = item"><img :src="item.url" :alt="item.name" loading="lazy"></button>
        <div class="screen-info"><strong>{{ item.name }}</strong><span>{{ date(item.createdAt) }} · {{ bytes(item.size) }}</span><div class="screen-actions"><button class="ui-btn ghost" :disabled="busy" @click="run(() => screenshots.showScreenshot(item.url))">在文件夹显示</button><button class="ui-btn ghost" :disabled="busy" @click="run(() => exportImage(item))">导出</button><button class="ui-btn ghost" :disabled="busy" @click="run(() => setCover(item))">设为封面</button></div></div>
      </article>
    </div>
    <div v-if="preview" class="ui-overlay" @click.self="preview = undefined">
      <section class="ui-dialog wide" role="dialog" aria-modal="true" aria-labelledby="screenshot-preview-title">
        <div class="ui-dialog-head"><div><h2 id="screenshot-preview-title">{{ preview.name }}</h2></div><button class="ui-btn ghost" aria-label="关闭预览" @click="preview = undefined">关闭</button></div>
        <div class="ui-dialog-body"><img class="screen-preview" :src="preview.url" :alt="preview.name"><p class="ui-muted">{{ date(preview.createdAt) }} · {{ bytes(preview.size) }}</p></div>
        <div class="ui-dialog-actions"><button class="ui-btn secondary" :disabled="busy" @click="run(() => exportImage(preview!))">导出图片</button><button class="ui-btn primary" :disabled="busy" @click="run(() => setCover(preview!))">设为实例封面</button></div>
      </section>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { InstanceScreenshotServiceKey, LaunchServiceKey, type ScreenshotItem } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'

const props = defineProps<{ instancePath: string }>()
const screenshots = useService(InstanceScreenshotServiceKey), launch = useService(LaunchServiceKey)
const items = ref<ScreenshotItem[]>([]), query = ref(''), sort = ref<'newest' | 'oldest' | 'name' | 'size'>('newest'), view = ref<'grid' | 'list'>('grid')
const preview = ref<ScreenshotItem>(), error = ref(''), message = ref(''), busy = ref(false), loading = ref(false)
let generation = 0
const filtered = computed(() => items.value.filter(item => item.name.toLowerCase().includes(query.value.trim().toLowerCase())).sort((a, b) => sort.value === 'name' ? a.name.localeCompare(b.name) : sort.value === 'size' ? b.size - a.size : sort.value === 'oldest' ? a.createdAt - b.createdAt : b.createdAt - a.createdAt))
const date = (value: number) => value ? new Date(value).toLocaleString('zh-CN') : '时间未知'
function bytes(value: number) { return value >= 1048576 ? `${(value / 1048576).toFixed(1)} MB` : value >= 1024 ? `${(value / 1024).toFixed(1)} KB` : `${value} B` }
async function refresh() {
  const current = ++generation, path = props.instancePath
  loading.value = true; error.value = ''
  try { const result = await screenshots.getScreenshotItems(path); if (current === generation) items.value = result }
  catch (e) { if (current === generation) error.value = e instanceof Error ? e.message : String(e) }
  finally { if (current === generation) loading.value = false }
}
async function run(action: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true; error.value = ''; message.value = ''
  try { await action() } catch (e) { error.value = e instanceof Error ? e.message : String(e) }
  finally { busy.value = false }
}
async function importFiles() {
  const path = props.instancePath
  const result = await windowController.showOpenDialog({ title: '导入截图或图片', properties: ['openFile', 'multiSelections'], filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] })
  if (result.canceled || !result.filePaths.length) return
  const imported = await screenshots.importScreenshots(path, result.filePaths)
  message.value = `已导入 ${imported.length} 张图片。`; await refresh()
}
async function exportImage(item: ScreenshotItem) {
  const result = await windowController.showSaveDialog({ title: '导出截图（请选择新文件名）', defaultPath: item.name })
  if (result.canceled || !result.filePath) return
  if (!await screenshots.saveScreenshotAs(item.url, result.filePath)) throw new Error('图片未导出。请使用新文件名，避免覆盖已有文件。')
  message.value = `图片已导出：${result.filePath}`
}
async function setCover(item: ScreenshotItem) { await screenshots.setAsInstanceIcon(props.instancePath, item.url); message.value = '实例封面已更新。' }
const onExit = () => { void refresh() }
launch.on('minecraft-exit', onExit)
onUnmounted(() => { generation++; launch.removeListener('minecraft-exit', onExit) })
watch(() => props.instancePath, () => { items.value = []; preview.value = undefined; void refresh() }, { immediate: true })
</script>

<style scoped>
.screens-toolbar { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
.screens-toolbar .ui-input { flex: 1; min-width: 180px; }
.screens-toolbar .ui-select { width: 140px; }
.screens-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 14px; }
.screen-item { overflow: hidden; }
.screen-image { display: block; width: 100%; padding: 0; border: 0; background: var(--bg-surface-2); cursor: zoom-in; }
.screen-image img { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: contain; }
.screen-info { padding: 12px; min-width: 0; }
.screen-info strong { display: block; font-size: 12px; overflow-wrap: anywhere; }
.screen-info > span { display: block; margin-top: 6px; font-size: 11px; color: var(--text-3); }
.screen-actions { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 8px; }
.screens-list { display: flex; flex-direction: column; gap: 10px; }
.screens-list .screen-item { display: flex; align-items: center; }
.screens-list .screen-image { width: 180px; flex: none; }
.screen-preview { width: 100%; max-height: 55vh; object-fit: contain; }
@media (max-width: 760px) { .screens-list .screen-image { width: 120px; } }
</style>
