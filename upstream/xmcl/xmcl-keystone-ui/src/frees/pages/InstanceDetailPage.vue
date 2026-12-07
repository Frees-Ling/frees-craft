<template>
  <div v-if="instance">
    <div class="detail-hero">
      <div class="detail-art"><img :src="cover" alt=""></div>
      <div class="detail-copy">
        <button class="detail-back" @click="router.push('/instances')"><FcIcon name="back" :size="14" />游戏库</button>
        <h1>{{ instance.name || '未命名游戏' }}</h1>
        <p>{{ instance.version || instance.runtime?.minecraft || '未知版本' }} · {{ loaderName }}</p>
        <div class="detail-actions">
          <button class="ui-btn primary lg" :disabled="launching" @click="launch">
            <FcIcon name="play" :size="17" />{{ launching ? '正在启动…' : '启动游戏' }}
          </button>
          <button class="ui-btn secondary lg" @click="openDirectory"><FcIcon name="folder" :size="16" />打开目录</button>
          <button class="ui-icon-btn" aria-label="更多" @click="menuOpen = !menuOpen"><FcIcon name="more" :size="17" /></button>
        </div>
        <div v-if="menuOpen" class="ui-menu" style="position: absolute; margin-top: 54px">
          <button @click="repair">校验修复</button>
          <button @click="exportPack">导出整合包</button>
          <button class="danger" @click="deleteOpen = true">删除实例</button>
        </div>
        <p v-if="error" class="ui-error" style="margin-top: 10px">{{ error }}</p>
        <p v-if="message" class="ui-muted" style="margin-top: 10px; font-size: 12px">{{ message }}</p>
      </div>
    </div>

    <div class="ui-tabs" style="margin-bottom: 18px">
      <button v-for="tab in tabs" :key="tab.id" :class="{ active: currentTab === tab.id }" @click="currentTab = tab.id">{{ tab.label }}</button>
    </div>

    <section v-if="currentTab === 'overview'" class="detail-grid">
      <div class="ui-card pad">
        <h2 class="detail-h">概览</h2>
        <dl class="ui-kv">
          <dt>Minecraft</dt><dd>{{ instance.runtime?.minecraft || instance.version || '—' }}</dd>
          <dt>加载器</dt><dd>{{ loaderName }}</dd>
          <dt>最近游玩</dt><dd>{{ instance.lastPlayedDate ? relativeTime(instance.lastPlayedDate) : '尚未游玩' }}</dd>
          <dt>内存</dt><dd>{{ instance.maxMemory ? `${instance.maxMemory} MB` : '自动分配' }}</dd>
        </dl>
      </div>
      <div class="ui-card pad">
        <h2 class="detail-h">快捷操作</h2>
        <div class="settings-actions">
          <button class="ui-btn secondary" @click="openDirectory">打开游戏目录</button>
          <button class="ui-btn secondary" @click="repair">校验游戏文件</button>
          <button class="ui-btn secondary" @click="exportPack">导出为 MRPACK</button>
        </div>
      </div>
    </section>

    <section v-else-if="currentTab === 'mods'">
      <div class="mods-local-actions">
        <button class="ui-btn secondary" :disabled="modBusy" @click="importLocalMods"><FcIcon name="upload" :size="15" />导入 JAR</button>
        <button class="ui-btn ghost" @click="openModsDirectory"><FcIcon name="folder" :size="15" />打开模组目录</button>
      </div>
      <div class="mods-toolbar">
        <div class="ui-search" style="flex: 1">
          <FcIcon name="search" :size="15" />
          <input v-model="modQuery" class="ui-input" placeholder="搜索 Modrinth 模组" @keyup.enter="searchMods">
        </div>
        <button class="ui-btn" :disabled="modBusy || !modQuery.trim()" @click="searchMods">{{ modBusy ? '搜索中…' : '搜索' }}</button>
      </div>
      <p v-if="modError" class="ui-error" style="margin-bottom: 10px">{{ modError }}</p>
      <div v-if="modResults.length" class="ui-card" style="margin-bottom: 18px">
        <div class="ui-list">
          <div v-for="hit in modResults" :key="hit.projectId" class="ui-list-row">
            <div class="ui-grow" style="min-width: 0">
              <strong style="display: block; font-size: 13px">{{ hit.title }}</strong>
              <span class="ui-dim" style="font-size: 11.5px">{{ hit.description }} · {{ hit.downloads }} 次下载</span>
            </div>
            <button class="ui-btn secondary" :disabled="modBusy" @click="installMod(hit.projectId)">安装</button>
          </div>
        </div>
      </div>
      <h2 class="detail-h">已安装（{{ mods.length }}）</h2>
      <div v-if="mods.length" class="ui-card">
        <table class="ui-table">
          <thead><tr><th>名称</th><th>版本</th><th>状态</th><th /></tr></thead>
          <tbody>
            <tr v-for="mod in mods" :key="mod.path">
              <td><strong style="color: var(--text)">{{ modName(mod) }}</strong><div class="ui-dim" style="font-size: 11px">{{ modId(mod) }}</div></td>
              <td>{{ modVersion(mod) }}</td>
              <td><span class="ui-chip" :class="modEnabled(mod) ? 'success' : 'plain'">{{ modEnabled(mod) ? '启用' : '禁用' }}</span></td>
              <td>
                <div style="display: flex; gap: 6px; justify-content: flex-end">
                  <button class="ui-btn ghost" :disabled="modBusy" @click="toggleMod(mod)">{{ modEnabled(mod) ? '禁用' : '启用' }}</button>
                  <button class="ui-btn ghost" :disabled="modBusy" @click="removeMod(mod)">删除</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="ui-empty"><h3>还没有模组</h3><p>从上方搜索 Modrinth 并安装到当前实例。</p></div>
    </section>

    <section v-else-if="currentTab === 'logs'">
      <div class="logs-bar">
        <select v-model="logName" class="ui-select" style="width: 220px" @change="loadLog">
          <option v-for="name in logNames" :key="name" :value="name">{{ name }}</option>
        </select>
        <button class="ui-btn secondary" @click="loadLog">刷新</button>
        <button class="ui-btn secondary" :disabled="!logContent" @click="copyLog">复制</button>
        <span style="flex: 1" />
        <span class="ui-dim" style="font-size: 11px">{{ logContent.length }} 字符</span>
      </div>
      <p v-if="logError" class="ui-error">{{ logError }}</p>
      <GameLogDiagnostics :content="logContent" :file-name="logName" />
      <pre class="log-view">{{ logContent || '日志为空。' }}</pre>
    </section>

    <section v-else-if="currentTab === 'saves'">
      <InstanceSavesPanel :key="instance.path" :instance-path="instance.path" :game-version="instance.runtime.minecraft" />
    </section>
    <section v-else-if="currentTab === 'screenshots'">
      <InstanceScreenshotsPanel :key="instance.path" :instance-path="instance.path" />
    </section>
    <section v-else>
      <InstanceLaunchSettings :key="instance.path" :instance="instance" />
      <div class="ui-card pad detail-data-actions">
        <h2 class="detail-h">数据与危险操作</h2>
        <div class="settings-actions">
          <button class="ui-btn secondary" @click="openDirectory">打开实例目录</button>
          <button class="ui-btn secondary" @click="repair">校验修复</button>
          <button class="ui-btn danger" style="border-color: var(--danger)" @click="deleteOpen = true">删除实例</button>
        </div>
      </div>
    </section>

    <div v-if="deleteOpen" class="ui-overlay" @click.self="deleteOpen = false">
      <div class="ui-dialog" role="dialog" aria-modal="true">
        <div class="ui-dialog-head"><div><h2>删除实例</h2><p>将删除 {{ instance.name }} 及其游戏文件，此操作无法撤销。</p></div></div>
        <div class="ui-dialog-actions">
          <button class="ui-btn secondary" @click="deleteOpen = false">取消</button>
          <button class="ui-btn danger" style="border-color: var(--danger)" @click="removeInstance">删除实例</button>
        </div>
      </div>
    </div>
  </div>

  <div v-else class="ui-empty">
    <h3>找不到这个实例</h3>
    <p>它可能已被删除。</p>
    <button class="ui-btn primary" @click="router.push('/instances')">返回游戏库</button>
  </div>
</template>

<script lang="ts" setup>
import { readGameAccountSelection, formatGameAccountLaunchError } from '../composables/accountSelection'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  BaseServiceKey,
  FreesCraftServiceKey,
  InstanceLogServiceKey,
  InstanceModsServiceKey,
  InstanceServiceKey,
  InstanceState,
  type FreesCraftModHit,
} from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import mountain from '@/assets/frees-craft/illustrations/mountain-world.svg'
import forest from '@/assets/frees-craft/illustrations/forest-world.svg'
import InstanceLaunchSettings from './InstanceLaunchSettings.vue'
import GameLogDiagnostics from '../components/GameLogDiagnostics.vue'
import InstanceSavesPanel from '../components/InstanceSavesPanel.vue'
import InstanceScreenshotsPanel from '../components/InstanceScreenshotsPanel.vue'
import { importLocalModFiles } from '../composables/localModImport'
import { redactGameLog } from '../composables/gameDiagnostics'

const route = useRoute()
const router = useRouter()
const frees = useService(FreesCraftServiceKey)
const instancesService = useService(InstanceServiceKey)
const modsService = useService(InstanceModsServiceKey)
const logService = useService(InstanceLogServiceKey)
const baseService = useService(BaseServiceKey)
const { state } = useState(() => instancesService.getSharedInstancesState(), InstanceState)
const path = computed(() => String(route.params.id ?? ''))
let routeGeneration = 0
watch(path, () => { routeGeneration++ }, { flush: 'sync' })
const instance = computed(() => {
  const found = state.value?.instances.find(item => item.path === path.value)
  return found ? { ...found } : undefined
})
const tabs = [
  { id: 'overview', label: '概览' },
  { id: 'mods', label: '模组' },
  { id: 'saves', label: '存档' },
  { id: 'screenshots', label: '截图' },
  { id: 'logs', label: '日志与诊断' },
  { id: 'settings', label: '设置' },
] as const
const currentTab = ref<'overview' | 'mods' | 'saves' | 'screenshots' | 'logs' | 'settings'>('overview')
const cover = computed(() => instance.value?.icon || coverFor(path.value))
const launching = ref(false)
const menuOpen = ref(false)
const error = ref('')
const message = ref('')
const deleteOpen = ref(false)
const mods = ref<Array<any>>([])
const modQuery = ref('')
const modResults = ref<FreesCraftModHit[]>([])
const modBusy = ref(false)
const modError = ref('')
const logNames = ref<string[]>([])
const logName = ref('latest.log')
const logContent = ref('')
const logError = ref('')

const covers = [mountain, forest]
function coverFor(value: string) {
  let h = 0
  for (let i = 0; i < value.length; i++) h = ((h << 5) - h + value.charCodeAt(i)) | 0
  return covers[Math.abs(h) % covers.length]
}
const loaderName = computed(() => {
  const i = instance.value
  if (!i) return ''
  const runtime = i.runtime ?? i
  if (runtime.forge) return `Forge ${runtime.forge}`
  if (runtime.neoForged) return `NeoForge ${runtime.neoForged}`
  if (runtime.fabricLoader) return `Fabric ${runtime.fabricLoader}`
  if (runtime.quiltLoader) return `Quilt ${runtime.quiltLoader}`
  if (runtime.optifine) return `OptiFine ${runtime.optifine}`
  return '原版'
})
function relativeTime(value: number) {
  const delta = Date.now() - value
  if (delta < 86_400_000) return `${Math.max(1, Math.floor(delta / 3_600_000))} 小时前`
  return `${Math.floor(delta / 86_400_000)} 天前`
}

async function launch() {
  if (!instance.value || launching.value) return
  launching.value = true
  error.value = ''
  message.value = ''
  try {
    await frees.launchInstance(instance.value.path, readGameAccountSelection())
    message.value = '游戏已启动。'
  } catch (e: any) {
    error.value = formatGameAccountLaunchError(e)
  } finally {
    launching.value = false
  }
}
async function openDirectory() {
  if (instance.value) await baseService.openDirectory(instance.value.path).catch((e: any) => { error.value = e?.message ?? String(e) })
}
async function repair() {
  if (!instance.value) return
  error.value = ''
  try {
    await frees.repairInstance(instance.value.path)
    message.value = '文件校验完成。'
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  }
}
async function exportPack() {
  if (!instance.value) return
  try {
    const result = await frees.exportModpack(instance.value.path)
    message.value = result.path ? `已导出：${result.path}` : '没有可导出的文件。'
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  }
}
async function removeInstance() {
  if (!instance.value) return
  try {
    await instancesService.deleteInstance(instance.value.path, true)
    router.push('/instances')
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  }
}

function modMetadata(mod: any) {
  const metadata = mod?.metadata
  if (!metadata || typeof metadata !== 'object') return {}
  for (const key of ['fabric', 'forge', 'neoforge', 'quilt', 'liteloader']) {
    const value = metadata[key]
    if (Array.isArray(value) && value[0]) return value[0]
    if (value && typeof value === 'object') return value
  }
  return {}
}
const modName = (mod: any) => modMetadata(mod).name || mod.fileName
const modId = (mod: any) => modMetadata(mod).modid || modMetadata(mod).modId || modMetadata(mod).id || '—'
const modVersion = (mod: any) => modMetadata(mod).version || '—'
const modEnabled = (mod: any) => !String(mod.fileName || '').endsWith('.disabled')

async function importLocalMods() {
  const target = instance.value?.path
  const generation = routeGeneration
  if (!target || modBusy.value) return
  modBusy.value = true; modError.value = ''
  try {
    const result = await windowController.showOpenDialog({ title: '导入本地模组', properties: ['openFile', 'multiSelections'], filters: [{ name: 'JAR 模组', extensions: ['jar'] }] })
    if (result.canceled || path.value !== target || routeGeneration !== generation) return
    const installed = await importLocalModFiles(modsService, target, result.filePaths)
    if (path.value === target && routeGeneration === generation) {
      await refreshMods()
      message.value = `导入结果：${installed.length} 个文件已安装。请在游戏重启后使用。`
    }
  } catch (e) { if (path.value === target && routeGeneration === generation) modError.value = e instanceof Error ? e.message : '导入失败，请重试。' }
  finally { if (path.value === target && routeGeneration === generation) modBusy.value = false }
}
async function openModsDirectory() {
  if (!instance.value) return
  try { await modsService.showDirectory(instance.value.path) }
  catch (e) { modError.value = e instanceof Error ? e.message : '无法打开模组目录。' }
}

async function refreshMods() {
  const target = instance.value?.path
  const generation = routeGeneration
  if (!target) return
  const modState = await modsService.watch(target)
  if (path.value !== target || routeGeneration !== generation) return
  mods.value = [...(modState.files ?? [])]
}
async function searchMods() {
  const target = instance.value?.path
  const generation = routeGeneration
  if (!target) return
  modBusy.value = true
  modError.value = ''
  try {
    const results = await frees.searchMods(modQuery.value.trim(), target, 10)
    if (path.value === target && routeGeneration === generation) modResults.value = results
  } catch (e: any) {
    if (path.value === target && routeGeneration === generation) modError.value = e?.message ?? String(e)
  } finally {
    if (path.value === target && routeGeneration === generation) modBusy.value = false
  }
}
async function installMod(projectId: string) {
  if (!instance.value) return
  modBusy.value = true
  modError.value = ''
  try {
    await frees.installMod(instance.value.path, projectId)
    await refreshMods()
  } catch (e: any) {
    modError.value = e?.message ?? String(e)
  } finally {
    modBusy.value = false
  }
}
async function toggleMod(mod: any) {
  if (!instance.value) return
  modBusy.value = true
  try {
    if (modEnabled(mod)) await modsService.disable({ path: instance.value.path, files: [mod.path] })
    else await modsService.enable({ path: instance.value.path, files: [mod.path] })
    await refreshMods()
  } catch (e: any) {
    modError.value = e?.message ?? String(e)
  } finally {
    modBusy.value = false
  }
}
async function removeMod(mod: any) {
  if (!instance.value || !window.confirm(`删除 ${modName(mod)}？`)) return
  modBusy.value = true
  try {
    await modsService.uninstall({ path: instance.value.path, files: [mod.path] })
    await refreshMods()
  } catch (e: any) {
    modError.value = e?.message ?? String(e)
  } finally {
    modBusy.value = false
  }
}

async function loadLogs() {
  const target = instance.value?.path
  const generation = routeGeneration
  if (!target) return
  try {
    const names = await logService.listLogs(target)
    if (path.value !== target || routeGeneration !== generation) return
    logNames.value = names.length ? names : ['latest.log']
    if (!logNames.value.includes(logName.value)) logName.value = logNames.value[0]
    await loadLog()
  } catch (e: any) {
    if (path.value === target && routeGeneration === generation) logError.value = e?.message ?? String(e)
  }
}
async function loadLog() {
  const target = instance.value?.path
  const generation = routeGeneration
  const selectedLog = logName.value
  if (!target) return
  logError.value = ''
  try {
    const content = await logService.getLogContent(target, selectedLog)
    if (path.value === target && routeGeneration === generation && logName.value === selectedLog) logContent.value = content.slice(-400_000)
  } catch (e: any) {
    if (path.value === target && routeGeneration === generation && logName.value === selectedLog) logError.value = e?.message ?? String(e)
  }
}
async function copyLog() {
  try {
    await navigator.clipboard.writeText(redactGameLog(logContent.value))
    message.value = '日志已复制。'
  } catch {
    windowController.writeClipboard(redactGameLog(logContent.value))
  }
}

watch(() => instance.value?.path, async (target) => {
  const generation = routeGeneration
  menuOpen.value = false; deleteOpen.value = false
  error.value = ''; message.value = ''; launching.value = false
  mods.value = []; modResults.value = []; modQuery.value = ''; modError.value = ''; modBusy.value = false
  logNames.value = []; logName.value = 'latest.log'; logContent.value = ''; logError.value = ''
  if (!target) return
  await Promise.all([
    refreshMods().catch((e: unknown) => { if (path.value === target && routeGeneration === generation) modError.value = e instanceof Error ? e.message : String(e) }),
    loadLogs(),
  ])
}, { immediate: true })
</script>

<style scoped>
.detail-hero { position: relative; display: grid; grid-template-columns: minmax(260px, 34%) 1fr; gap: 0; min-height: 220px; margin-bottom: 18px; border: 1px solid var(--border-soft); border-radius: var(--radius-lg); overflow: hidden; background: var(--bg-surface); }
.detail-art { background: var(--bg-surface-2); min-height: 200px; }
.detail-art img { width: 100%; height: 100%; object-fit: cover; display: block; }
.detail-copy { padding: 22px 26px; display: flex; flex-direction: column; gap: 5px; position: relative; }
.detail-back { display: inline-flex; align-items: center; gap: 5px; align-self: flex-start; padding: 0; border: 0; background: transparent; color: var(--text-3); font-size: 11.5px; }
.detail-back:hover { color: var(--text); }
.detail-copy h1 { margin: 8px 0 0; font-size: 30px; letter-spacing: -0.035em; }
.detail-copy > p { margin: 0; color: var(--text-2); font-size: 12.5px; }
.detail-actions { display: flex; align-items: center; gap: 8px; margin-top: auto; padding-top: 14px; }
.detail-h { margin: 0 0 14px; font-size: 16px; font-weight: 650; }
.detail-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 14px; }
.detail-data-actions { margin-top: 14px; }
.settings-actions { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; }
.mods-local-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.mods-toolbar { display: flex; gap: 8px; margin-bottom: 12px; }
.logs-bar { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.log-view { margin: 0; padding: 14px; min-height: 340px; max-height: 60vh; overflow: auto; border: 1px solid var(--border-soft); border-radius: var(--radius-lg); background: var(--bg-window); color: var(--text-2); font: 11.5px/1.6 ui-monospace, Menlo, monospace; white-space: pre-wrap; word-break: break-word; }
@media (max-width: 760px) { .detail-hero { grid-template-columns: 1fr; } .detail-art { min-height: 150px; } }
</style>
