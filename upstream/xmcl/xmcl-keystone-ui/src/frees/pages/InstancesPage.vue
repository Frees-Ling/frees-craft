<template>
  <div>
    <div class="ui-page-head">
      <div>
        <h1>游戏库</h1>
        <p>{{ instances.length }} 个游戏实例</p>
      </div>
      <div class="ui-page-actions">
        <button class="ui-btn secondary" @click="launcherDialog = true"><FcIcon name="folder" :size="15" />导入</button>
        <label class="ui-btn secondary" style="cursor: pointer">
          <FcIcon name="upload" :size="15" />导入整合包
          <input type="file" accept=".zip,.mrpack" hidden @change="importModpackFile">
        </label>
        <button class="ui-btn primary" @click="showWizard = true"><FcIcon name="plus" :size="15" />安装游戏</button>
      </div>
    </div>

    <div class="library-toolbar">
      <div class="ui-search">
        <FcIcon name="search" :size="15" />
        <input v-model="query" class="ui-input" placeholder="搜索游戏">
      </div>
      <select v-model="sort" class="ui-select" style="width: 130px">
        <option value="recent">最近游玩</option>
        <option value="name">名称</option>
        <option value="created">安装时间</option>
      </select>
      <span style="flex: 1" />
      <button class="ui-icon-btn" :class="{ active: view === 'grid' }" title="网格视图" @click="view = 'grid'"><FcIcon name="box" :size="16" /></button>
      <button class="ui-icon-btn" :class="{ active: view === 'list' }" title="列表视图" @click="view = 'list'"><FcIcon name="file" :size="16" /></button>
    </div>

    <p v-if="message" class="ui-note info" style="margin-bottom: 12px">{{ message }}</p>
    <p v-if="error" class="ui-note danger" style="margin-bottom: 12px">{{ error }}</p>

    <div v-if="filtered.length && view === 'grid'" class="game-grid">
      <article v-for="instance in filtered" :key="instance.path" class="game-card" @click="openDetail(instance)">
        <div class="game-cover">
          <img :src="coverFor(instance)" alt="">
          <span class="ui-chip" :class="loaderChipClass(instance)">{{ loaderName(instance) }}</span>
          <button class="ui-btn primary play-fab" :disabled="busyPath === instance.path" :title="'启动游戏'" @click.stop="launch(instance)">
            <FcIcon name="play" :size="17" />
          </button>
        </div>
        <div class="game-meta">
          <div class="game-name">
            <strong>{{ instance.name || '未命名游戏' }}</strong>
            <span>{{ instance.version || instance.runtime?.minecraft || '未知版本' }}</span>
          </div>
          <div class="game-more">
            <button class="ui-icon-btn" aria-label="更多操作" aria-haspopup="menu" :aria-expanded="menuPath === instance.path" @click.stop="toggleMenu(instance, $event)">
              <FcIcon name="more" :size="16" />
            </button>

          </div>
        </div>
        <div class="game-status">
          <span class="ui-chip" :class="instance.lastPlayedDate ? 'plain' : 'brand'">{{ instance.lastPlayedDate ? relativeTime(instance.lastPlayedDate) : '尚未游玩' }}</span>
          <span v-if="instance.playtime" class="ui-dim">{{ formatPlaytime(instance.playtime) }}</span>
          <span class="ui-dim">{{ instance.maxMemory ? `${instance.maxMemory} MB` : '自动内存' }}</span>
        </div>
        <button class="ui-btn secondary full" :disabled="busyPath === instance.path" @click.stop="launch(instance)">
          <FcIcon name="play" :size="15" />{{ busyPath === instance.path ? '正在启动…' : '启动游戏' }}
        </button>
      </article>
    </div>

    <div v-else-if="filtered.length" class="ui-card library-list">
      <div class="ui-list">
        <div v-for="instance in filtered" :key="instance.path" class="library-list-row" @click="openDetail(instance)">
          <img :src="coverFor(instance)" alt="" class="list-cover">
          <div class="list-game-name">
            <strong style="display: block; font-size: 13px">{{ instance.name || '未命名游戏' }}</strong>
            <span class="ui-dim" style="font-size: 11.5px">{{ instance.version || instance.runtime?.minecraft || '未知版本' }} · {{ loaderName(instance) }}</span>
          </div>
          <span class="ui-chip">{{ instance.lastPlayedDate ? relativeTime(instance.lastPlayedDate) : '尚未游玩' }}</span>
          <button class="ui-btn primary" :disabled="busyPath === instance.path" @click.stop="launch(instance)">
            <FcIcon name="play" :size="15" />启动
          </button>
          <button class="ui-icon-btn" aria-label="更多操作" aria-haspopup="menu" :aria-expanded="menuPath === instance.path" @click.stop="toggleMenu(instance, $event)"><FcIcon name="more" :size="16" /></button>

        </div>
      </div>
    </div>

    <div v-else class="ui-empty">
      <img :src="emptyImage" alt="">
      <h3>{{ instances.length ? '没有匹配的游戏' : '游戏库是空的' }}</h3>
      <p>{{ instances.length ? '换个关键词试试。' : '安装原版 Minecraft，或创建带 Fabric、Forge、NeoForge 的实例。' }}</p>
      <button v-if="!instances.length" class="ui-btn primary" style="margin-top: 8px" @click="showWizard = true">安装游戏</button>
    </div>

    <InstanceActionsMenu v-if="menuInstance && menuAnchor" :anchor="menuAnchor" :items="menuItems" @action="menuAction" @close="menuPath = ''" />

    <InstanceInstallWizard v-if="showWizard" @close="showWizard = false" @created="onInstalled" />

    <div v-if="launcherDialog" class="ui-overlay" @click.self="launcherDialog = false">
      <div class="ui-dialog" role="dialog" aria-modal="true">
        <div class="ui-dialog-head">
          <div><h2>导入已有启动器</h2><p>支持 PCL、HMCL、MultiMC、Prism 的游戏目录。</p></div>
          <button class="ui-icon-btn" aria-label="关闭" @click="launcherDialog = false"><FcIcon name="close" /></button>
        </div>
        <div class="ui-dialog-body">
          <div class="ui-field">
            <label for="launcher-path">启动器目录</label>
            <input id="launcher-path" v-model="launcherPath" class="ui-input" placeholder="/path/to/.minecraft 或实例目录">
          </div>
          <p v-if="importError" class="ui-error">{{ importError }}</p>
        </div>
        <div class="ui-dialog-actions">
          <button class="ui-btn secondary" @click="launcherDialog = false">取消</button>
          <button class="ui-btn primary" :disabled="!launcherPath.trim() || importing" @click="importLauncherDirectory">
            {{ importing ? '正在导入…' : '导入' }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="renameTarget" class="ui-overlay" @click.self="renameTarget = null">
      <div class="ui-dialog" role="dialog" aria-modal="true">
        <div class="ui-dialog-head"><div><h2>重命名实例</h2></div></div>
        <div class="ui-dialog-body">
          <input v-model="renameValue" class="ui-input" maxlength="60" @keyup.enter="applyRename">
        </div>
        <div class="ui-dialog-actions">
          <button class="ui-btn secondary" @click="renameTarget = null">取消</button>
          <button class="ui-btn primary" :disabled="!renameValue.trim()" @click="applyRename">保存</button>
        </div>
      </div>
    </div>

    <div v-if="memoryTarget" class="ui-overlay" @click.self="memoryTarget = null">
      <div class="ui-dialog" role="dialog" aria-modal="true">
        <div class="ui-dialog-head">
          <div><h2>内存与设置</h2><p>{{ memoryTarget.name }}</p></div>
        </div>
        <div class="ui-dialog-body">
          <div class="ui-field">
            <label for="memory-value">最大内存（MB）</label>
            <input id="memory-value" v-model.number="memoryValue" class="ui-input" type="number" min="512" max="65536" step="256">
            <small>留空使用启动器根据设备内存自动分配。</small>
          </div>
        </div>
        <div class="ui-dialog-actions">
          <button class="ui-btn secondary" @click="memoryTarget = null">取消</button>
          <button class="ui-btn primary" @click="applyMemory">保存</button>
        </div>
      </div>
    </div>

    <InstanceDeleteDialog v-if="deleteTarget" :instance="deleteTarget" @close="deleteTarget = null" @deleted="refresh(); message = '实例已删除。'" />
  </div>
</template>

<script lang="ts" setup>
import { readGameAccountSelection, formatGameAccountLaunchError } from '../composables/accountSelection'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  BaseServiceKey,
  FreesCraftServiceKey,
  InstanceServiceKey,
  InstanceState,
} from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import InstanceActionsMenu from '../components/InstanceActionsMenu.vue'
import InstanceDeleteDialog from '../components/InstanceDeleteDialog.vue'
import InstanceInstallWizard from './InstanceInstallWizard.vue'
import emptyImage from '@/assets/frees-craft/illustrations/empty-world.svg'
import mountain from '@/assets/frees-craft/illustrations/mountain-world.svg'
import forest from '@/assets/frees-craft/illustrations/forest-world.svg'

const router = useRouter()
const frees = useService(FreesCraftServiceKey)
const instancesService = useService(InstanceServiceKey)
const baseService = useService(BaseServiceKey)
const { state } = useState(() => instancesService.getSharedInstancesState(), InstanceState)
const instances = computed(() => state.value?.instances ?? [])
const query = ref('')
const sort = ref<'recent' | 'name' | 'created'>('recent')
const view = ref<'grid' | 'list'>('grid')
const showWizard = ref(false)
const menuPath = ref('')
const menuAnchor = ref<HTMLElement>()
const menuInstance = computed(() => instances.value.find(instance => instance.path === menuPath.value))
const menuItems = [
  { id: 'rename', label: '重命名', icon: 'edit' }, { id: 'settings', label: '内存与设置', icon: 'settings' },
  { id: 'copy', label: '复制实例', icon: 'copy' }, { id: 'directory', label: '打开目录', icon: 'folder' },
  { id: 'repair', label: '校验修复', icon: 'check' }, { id: 'export', label: '导出整合包', icon: 'download' },
  { id: 'delete', label: '删除实例', icon: 'trash', danger: true },
]
function toggleMenu(instance: { path: string }, event: MouseEvent) {
  menuAnchor.value = event.currentTarget as HTMLElement
  menuPath.value = menuPath.value === instance.path ? '' : instance.path
}
function menuAction(action: string) {
  const instance = menuInstance.value
  if (!instance) return
  const actions: Record<string, () => unknown> = { rename: () => openRename(instance), settings: () => openMemory(instance), copy: () => duplicate(instance), directory: () => openDirectory(instance), repair: () => repair(instance), export: () => exportPack(instance), delete: () => askDelete(instance) }
  void actions[action]?.()
}
const busyPath = ref('')
const message = ref('')
const error = ref('')
const launcherDialog = ref(false)
const launcherPath = ref('')
const importing = ref(false)
const importError = ref('')
const renameTarget = ref<any>(null)
const renameValue = ref('')
const memoryTarget = ref<any>(null)
const memoryValue = ref<number | undefined>(undefined)
const deleteTarget = ref<any>(null)

const covers = [mountain, forest]
const coverFor = (instance: any) => instance.icon || covers[Math.abs(hash(instance.path || instance.name || '')) % covers.length]
function hash(value: string) {
  let h = 0
  for (let i = 0; i < value.length; i++) h = ((h << 5) - h + value.charCodeAt(i)) | 0
  return h
}
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = instances.value.filter((instance: any) =>
    !q || `${instance.name} ${instance.version} ${instance.path}`.toLowerCase().includes(q))
  return [...list].sort((a: any, b: any) => {
    if (sort.value === 'name') return String(a.name || '').localeCompare(String(b.name || ''))
    if (sort.value === 'created') return (b.creationDate || 0) - (a.creationDate || 0)
    return (b.lastPlayedDate || 0) - (a.lastPlayedDate || 0)
  })
})

function loaderName(instance: any) {
  const runtime = instance.runtime ?? instance
  if (runtime.forge) return `Forge ${runtime.forge}`
  if (runtime.neoForged) return `NeoForge ${runtime.neoForged}`
  if (runtime.fabricLoader) return `Fabric ${runtime.fabricLoader}`
  if (runtime.quiltLoader) return `Quilt ${runtime.quiltLoader}`
  return '原版'
}
function loaderChipClass(instance: any) {
  return instance.runtime?.forge || instance.runtime?.fabricLoader || instance.runtime?.neoForged ? 'brand' : 'plain'
}
function openDetail(instance: any) {
  menuPath.value = ''
  void router.push(`/instance/${encodeURIComponent(instance.path)}`)
}

function relativeTime(value: number) {
  const delta = Date.now() - value
  if (delta < 60_000) return '刚刚'
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)} 分钟前`
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)} 小时前`
  return `${Math.floor(delta / 86_400_000)} 天前`
}

function formatPlaytime(ms: number) {
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  if (h > 0) return `${h} 小时 ${m} 分`
  if (m > 0) return `${m} 分钟`
  return '< 1 分钟'
}

async function refresh() {
  await instancesService.getSharedInstancesState()
}

async function launch(instance: any) {
  if (busyPath.value) return
  busyPath.value = instance.path
  error.value = ''
  message.value = ''
  try {
    await frees.launchInstance(instance.path, readGameAccountSelection())
    message.value = `${instance.name || '游戏'} 已启动。`
  } catch (e: any) {
    error.value = formatGameAccountLaunchError(e)
  } finally {
    busyPath.value = ''
  }
}

function openRename(instance: any) {
  menuPath.value = ''
  renameTarget.value = instance
  renameValue.value = instance.name || ''
}
async function applyRename() {
  const target = renameTarget.value
  if (!target) return
  try {
    await instancesService.editInstance({ instancePath: target.path, name: renameValue.value.trim() })
    renameTarget.value = null
    await refresh()
    message.value = '实例已重命名。'
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  }
}

function openMemory(instance: any) {
  menuPath.value = ''
  memoryTarget.value = instance
  memoryValue.value = instance.maxMemory ?? undefined
}
async function applyMemory() {
  const target = memoryTarget.value
  if (!target) return
  const value = Number(memoryValue.value)
  try {
    await instancesService.editInstance({
      instancePath: target.path,
      maxMemory: Number.isFinite(value) && value > 0 ? Math.max(512, Math.min(65536, Math.floor(value))) : undefined,
    })
    memoryTarget.value = null
    await refresh()
    message.value = '内存设置已保存。'
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  }
}

async function openDirectory(instance: any) {
  menuPath.value = ''
  await baseService.openDirectory(instance.path).catch((e: any) => { error.value = e?.message ?? String(e) })
}
async function duplicate(instance: any) {
  menuPath.value = ''
  try {
    await instancesService.duplicateInstance(instance.path)
    await refresh()
    message.value = '实例已复制。'
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  }
}
async function repair(instance: any) {
  menuPath.value = ''
  busyPath.value = instance.path
  error.value = ''
  try {
    await frees.repairInstance(instance.path)
    await refresh()
    message.value = '实例文件校验完成。'
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  } finally {
    busyPath.value = ''
  }
}
async function exportPack(instance: any) {
  menuPath.value = ''
  try {
    const result = await frees.exportModpack(instance.path)
    message.value = result.path ? `已导出整合包：${result.path}` : '没有可导出的文件。'
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  }
}
function askDelete(instance: any) {
  menuPath.value = ''
  deleteTarget.value = instance
}

async function importModpackFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const filePath = (windowController as any).getPathForFile?.(file)
  if (!filePath) {
    error.value = '无法读取所选文件路径。'
    return
  }
  importing.value = true
  error.value = ''
  try {
    const result = await frees.importModpack(filePath)
    await refresh()
    message.value = `整合包已导入：${result.instancePath}`
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  } finally {
    importing.value = false
  }
}

async function importLauncherDirectory() {
  importing.value = true
  importError.value = ''
  try {
    const result = await frees.importLauncherDirectory(launcherPath.value.trim())
    await refresh()
    launcherDialog.value = false
    launcherPath.value = ''
    message.value = `已导入 ${result.instances} 个实例。`
  } catch (e: any) {
    importError.value = e?.message ?? String(e)
  } finally {
    importing.value = false
  }
}

function onInstalled(path: string) {
  showWizard.value = false
  void refresh()
  message.value = `游戏已安装：${path}`
}
onMounted(() => { void refresh() })
</script>

<style scoped>
.library-toolbar { display: flex; align-items: center; gap: 8px; margin-bottom: 16px; }
.library-toolbar .ui-icon-btn.active { background: var(--bg-control); color: var(--text); }
.game-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; }
.game-card { position: relative; display: flex; flex-direction: column; border: 1px solid var(--border-soft); border-radius: var(--radius-lg); background: var(--bg-surface); overflow: hidden; transition: border-color 0.14s ease; }
.game-card:hover { border-color: var(--border); }
.game-cover { position: relative; aspect-ratio: 16 / 9; background: var(--bg-surface-2); overflow: hidden; }
.game-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.game-cover > .ui-chip { position: absolute; top: 9px; left: 9px; }
.play-fab { position: absolute; right: 9px; bottom: 9px; width: 36px; height: 36px; padding: 0; border-radius: 50%; }
.game-meta { display: flex; align-items: flex-start; gap: 8px; padding: 12px 12px 4px; }
.game-name { flex: 1; min-width: 0; }
.game-name strong { display: block; font-size: 13.5px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.game-name span { display: block; color: var(--text-3); font-size: 11px; margin-top: 2px; }
.game-more { position: relative; }
.game-status { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 12px; font-size: 10.5px; }
.game-card > .full { margin: 8px 12px 12px; }
.list-cover { width: 64px; height: 40px; flex: none; border-radius: var(--radius-sm); object-fit: cover; background: var(--bg-surface-2); }
.library-list { overflow: hidden; }
.library-list-row { display: grid; grid-template-columns: 64px minmax(0, 1fr) 100px 80px 32px; gap: 12px; align-items: center; padding: 12px; cursor: pointer; }
.library-list-row + .library-list-row { border-top: 1px solid var(--border-soft); }
.library-list-row:hover { background: var(--bg-surface-2); }
.list-game-name { min-width: 0; }
.list-game-name strong, .list-game-name span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.library-list-row > .ui-chip { justify-self: start; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.library-toolbar { flex-wrap: wrap; }
.library-toolbar .ui-search { flex: 1; max-width: 360px; min-width: 180px; }
.library-toolbar .ui-search :deep(.fc-icon) { position: absolute; left: 10px; pointer-events: none; }
@media (max-width: 1050px) { .library-list-row { grid-template-columns: 48px minmax(0, 1fr) 80px 32px; gap: 8px; } .library-list-row > .ui-chip { display: none; } .list-cover { width: 48px; height: 34px; } }
</style>
