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
          <button @click="openExportWizard">导出整合包</button>
          <button class="danger" @click="requestDelete">删除实例</button>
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
          <dt>累计游玩</dt><dd>{{ instance.playtime ? formatPlaytime(instance.playtime) : '尚无记录' }}</dd>
          <dt>内存</dt><dd>{{ instance.maxMemory ? `${instance.maxMemory} MB` : '自动分配' }}</dd>
        </dl>
      </div>
      <div class="ui-card pad">
        <h2 class="detail-h">快捷操作</h2>
        <div class="settings-actions">
          <button class="ui-btn secondary" @click="openDirectory">打开游戏目录</button>
          <button class="ui-btn secondary" @click="repair">校验游戏文件</button>
          <button class="ui-btn secondary" @click="openExportWizard">导出整合包</button>
          <button class="ui-btn secondary" @click="openLoaderDialog">更换加载器</button>
        </div>
      </div>
    </section>

    <InstanceModsPanel v-else-if="currentTab === 'mods'" :key="instance.path" :instance-path="instance.path" :runtime="instance.runtime" />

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
      <pre class="log-view">{{ logLoading ? '正在读取日志…' : logContent || (logError ? '日志暂不可用。' : '日志为空。') }}</pre>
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
          <button class="ui-btn danger" style="border-color: var(--danger)" @click="requestDelete">删除实例</button>
        </div>
      </div>
    </section>

    <div v-if="loaderOpen" class="ui-overlay" @click.self="loaderOpen = false">
      <div class="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="loader-dialog-title">
        <div class="ui-dialog-head">
          <div>
            <h2 id="loader-dialog-title">加载器升级 / 更换</h2>
            <p>当前：{{ loaderName }}。可升级到新版本、切换到其他加载器或转换为原版。切换前会检查游戏是否运行及未完成的整合包事务；mods 目录内容不会被自动删除。</p>
          </div>
          <button class="ui-icon-btn" aria-label="关闭" @click="loaderOpen = false">✕</button>
        </div>
        <div class="ui-dialog-body">
          <div class="ui-field">
            <label for="loader-select">加载器</label>
            <select id="loader-select" v-model="loaderChoice" class="ui-select" @change="loaderVersion = ''">
              <option value="vanilla">原版（移除加载器）</option>
              <option value="fabric">Fabric</option>
              <option value="forge">Forge</option>
              <option value="neoforge">NeoForge</option>
              <option value="quilt">Quilt</option>
              <option value="optifine">OptiFine</option>
            </select>
          </div>
          <div v-if="loaderChoice !== 'vanilla'" class="ui-field">
            <label for="loader-version-select">版本</label>
            <select id="loader-version-select" v-model="loaderVersion" class="ui-select" :disabled="loaderBusy">
              <option value="">选择版本…</option>
              <option v-for="v in loaderVersions" :key="v" :value="v">{{ v }}</option>
            </select>
          </div>
          <p v-if="loaderChoice === 'forge' && instance.runtime?.optifine" class="ui-muted" style="font-size: 12px">将保留现有 OptiFine，安装为 Forge + OptiFine 组合。</p>
          <p v-if="loaderChoice === 'optifine' && instance.runtime?.forge" class="ui-muted" style="font-size: 12px">将保留 Forge，安装为 Forge + OptiFine 组合。</p>
          <p v-if="loaderNeedsConfirm" class="ui-error">{{ loaderError }}</p>
          <p v-else-if="loaderError" class="ui-error">{{ loaderError }}</p>
        </div>
        <div class="ui-dialog-actions">
          <button class="ui-btn secondary" :disabled="loaderBusy" @click="loaderOpen = false">取消</button>
          <button
            class="ui-btn primary"
            :class="{ danger: loaderNeedsConfirm }"
            :disabled="loaderBusy || (loaderChoice !== 'vanilla' && !loaderVersion)"
            @click="applyLoaderChange()"
          >
            {{ loaderBusy ? '安装中…' : loaderNeedsConfirm ? '仍然更换' : '确认更换' }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="exportOpen" class="ui-overlay" @click.self="exportOpen = false">
      <div class="ui-dialog export-dialog" role="dialog" aria-modal="true" aria-labelledby="export-dialog-title">
        <div class="ui-dialog-head">
          <div>
            <h2 id="export-dialog-title">导出整合包</h2>
            <p>只导出所选范围的模组与配置。存档、账户令牌、设备私钥、房间邀请和私人认证资料不会写入整合包。</p>
          </div>
          <button class="ui-icon-btn" aria-label="关闭" @click="exportOpen = false">✕</button>
        </div>
        <div class="ui-dialog-body">
          <div class="export-grid">
            <div class="ui-field"><label>名称</label><input v-model="exportName" class="ui-input" maxlength="120"></div>
            <div class="ui-field"><label>作者</label><input v-model="exportAuthor" class="ui-input" maxlength="120" placeholder="默认使用当前玩家名"></div>
            <div class="ui-field"><label>版本号</label><input v-model="exportVersion" class="ui-input" maxlength="64" placeholder="例如 1.0.0"></div>
          </div>
          <div class="ui-field"><label>描述</label><textarea v-model="exportDescription" class="ui-input" rows="3" maxlength="4000" placeholder="可选；写入导出目录下的 README 说明文件。"></textarea></div>
          <div class="ui-field">
            <label>导出位置</label>
            <div style="display: flex; gap: 8px">
              <input :value="exportDirectory || '系统下载目录'" class="ui-input" readonly>
              <button class="ui-btn secondary" type="button" @click="chooseExportDirectory">选择目录</button>
            </div>
          </div>
          <div class="export-grid">
            <div class="ui-field">
              <label>类型</label>
              <select v-model="exportSide" class="ui-select">
                <option value="client">客户端</option>
                <option value="server">服务端（不含资源包与光影）</option>
              </select>
            </div>
            <div class="ui-field">
              <label>格式</label>
              <div class="export-checks">
                <label><input v-model="exportFormats" type="checkbox" value="modrinth"> MRPACK</label>
                <label><input v-model="exportFormats" type="checkbox" value="curseforge"> CurseForge ZIP</label>
                <label><input v-model="exportFormats" type="checkbox" value="offline"> 离线整包</label>
                <label><input v-model="exportFormats" type="checkbox" value="packwiz"> Packwiz</label>
              </div>
            </div>
          </div>
          <div class="ui-field">
            <label>文件范围</label>
            <div class="export-checks">
              <label><input v-model="exportInclude.mods" type="checkbox"> 模组</label>
              <label><input v-model="exportInclude.config" type="checkbox"> 配置</label>
              <label><input v-model="exportInclude.resourcepacks" type="checkbox"> 资源包</label>
              <label><input v-model="exportInclude.shaderpacks" type="checkbox"> 光影</label>
              <label><input v-model="exportInclude.datapacks" type="checkbox"> 数据包</label>
              <label><input v-model="exportInclude.scripts" type="checkbox"> 脚本</label>
              <label><input v-model="exportInclude.structures" type="checkbox"> 结构</label>
            </div>
          </div>
          <p class="ui-note" style="font-size: 11.5px">无法再分发的文件会被导出器跳过；服务端类型会自动排除资源包和光影目录。描述不会写入标准整合包清单，而是另存为同目录 README 文件。</p>
          <p v-if="exportError" class="ui-error">{{ exportError }}</p>
        </div>
        <div class="ui-dialog-actions">
          <button class="ui-btn secondary" :disabled="exportBusy" @click="exportOpen = false">取消</button>
          <button class="ui-btn primary" :disabled="exportBusy || !exportFormats.length" @click="applyExport">{{ exportBusy ? '导出中…' : '开始导出' }}</button>
        </div>
      </div>
    </div>
  </div>

  <div v-else class="ui-empty">
    <h3>找不到这个实例</h3>
    <p>它可能已被删除。</p>
    <button class="ui-btn primary" @click="router.push('/instances')">返回游戏库</button>
  </div>
  <InstanceDeleteDialog v-if="deleteTarget" :instance="deleteTarget" @close="deleteTarget = null" @deleted="router.push('/instances')" />
</template>

<script lang="ts" setup>
import { readGameAccountSelection, formatGameAccountLaunchError } from '../composables/accountSelection'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  BaseServiceKey,
  FreesCraftServiceKey,
  InstanceLogServiceKey,
  InstanceServiceKey,
  InstanceState,
} from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import mountain from '@/assets/frees-craft/illustrations/mountain-world.svg'
import forest from '@/assets/frees-craft/illustrations/forest-world.svg'
import InstanceDeleteDialog from '../components/InstanceDeleteDialog.vue'
import InstanceLaunchSettings from './InstanceLaunchSettings.vue'
import GameLogDiagnostics from '../components/GameLogDiagnostics.vue'
import InstanceSavesPanel from '../components/InstanceSavesPanel.vue'
import InstanceScreenshotsPanel from '../components/InstanceScreenshotsPanel.vue'
import InstanceModsPanel from '../components/InstanceModsPanel.vue'
import { redactGameLog } from '../composables/gameDiagnostics'

const route = useRoute()
const router = useRouter()
const frees = useService(FreesCraftServiceKey)
const instancesService = useService(InstanceServiceKey)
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
const deleteTarget = ref<{ path: string; name?: string } | null>(null)
function requestDelete() {
  const selected = instance.value
  if (selected) deleteTarget.value = { path: selected.path, name: selected.name }
}
// Service state can remove the instance before the delete RPC completes. Only
// navigation (not that state mutation) should dismiss the pending confirmation.
watch(() => route.fullPath, () => { deleteTarget.value = null })
type LoaderName = 'vanilla' | 'fabric' | 'forge' | 'neoforge' | 'quilt' | 'optifine'
const loaderOpen = ref(false)
const loaderChoice = ref<LoaderName>('fabric')
const loaderVersion = ref('')
const loaderVersions = ref<string[]>([])
const loaderBusy = ref(false)
const loaderError = ref('')
const loaderNeedsConfirm = ref(false)

function activeLoader(): LoaderName {
  const runtime = instance.value?.runtime
  if (!runtime) return 'vanilla'
  if (runtime.forge) return 'forge'
  if (runtime.neoForged) return 'neoforge'
  if (runtime.fabricLoader) return 'fabric'
  if (runtime.quiltLoader) return 'quilt'
  if (runtime.optifine) return 'optifine'
  return 'vanilla'
}

function activeLoaderVersion(loader: LoaderName) {
  const runtime = instance.value?.runtime
  if (!runtime) return ''
  if (loader === 'forge') return runtime.forge ?? ''
  if (loader === 'neoforge') return runtime.neoForged ?? ''
  if (loader === 'fabric') return runtime.fabricLoader ?? ''
  if (loader === 'quilt') return runtime.quiltLoader ?? ''
  if (loader === 'optifine') return runtime.optifine ?? ''
  return ''
}

let loaderRequest = 0

async function loadLoaderVersions(choice: LoaderName) {
  const request = ++loaderRequest
  loaderNeedsConfirm.value = false
  loaderError.value = ''
  loaderVersions.value = []
  loaderVersion.value = ''
  if (choice === 'vanilla') return
  const minecraft = instance.value?.runtime?.minecraft
  if (!minecraft) {
    loaderError.value = '该实例缺少 Minecraft 版本信息，无法查询加载器。'
    return
  }
  try {
    const versions = await frees.getInstanceLoaderVersions(minecraft, choice as any)
    if (request !== loaderRequest) return
    loaderVersions.value = versions
    const currentVersion = activeLoaderVersion(choice)
    if (currentVersion && versions.includes(currentVersion)) loaderVersion.value = currentVersion
    else if (versions[0]) loaderVersion.value = versions[0]
    if (!versions.length) loaderError.value = `没有找到适用于 ${minecraft} 的 ${choice} 版本。`
  } catch (e: any) {
    if (request !== loaderRequest) return
    loaderError.value = formatLoaderError(e?.message ?? String(e))
  }
}

function openLoaderDialog() {
  loaderNeedsConfirm.value = false
  loaderError.value = ''
  loaderOpen.value = true
  loaderChoice.value = activeLoader()
  void loadLoaderVersions(loaderChoice.value)
}

watch(loaderChoice, (choice) => {
  if (loaderOpen.value) void loadLoaderVersions(choice)
})

function formatLoaderError(raw: string) {
  if (raw.includes('loader_change_instance_running')) return '该实例正在运行，请先退出游戏再更换加载器。'
  if (raw.includes('loader_version_incompatible')) return '该加载器版本不支持当前 Minecraft 版本。'
  if (raw.includes('loader_version_invalid')) return '加载器版本格式无效。'
  if (raw.includes('loader_minecraft_version_missing')) return '实例缺少 Minecraft 版本信息，无法更换加载器。'
  if (raw.includes('pack_transaction_pending') || raw.includes('pending')) return '该实例有未完成的整合包事务，请稍后重试。'
  return raw
}

async function applyLoaderChange(confirmMods = false) {
  if (!instance.value) return
  loaderBusy.value = true
  loaderError.value = ''
  try {
    await frees.updateInstanceLoader(instance.value.path, {
      name: loaderChoice.value,
      version: loaderChoice.value === 'vanilla' ? undefined : loaderVersion.value,
    }, { confirmMods: confirmMods || loaderNeedsConfirm.value })
    loaderOpen.value = false
    message.value = `加载器已更换为 ${loaderChoice.value === 'vanilla' ? '原版' : `${loaderChoice.value} ${loaderVersion.value}`}。`
  } catch (e: any) {
    const raw = e?.message ?? String(e)
    const mods = /^loader_change_mods_confirmation_required:(\d+)/.exec(raw)
    if (mods) {
      loaderNeedsConfirm.value = true
      loaderError.value = `该实例已有 ${mods[1]} 个模组。切换到其他加载器后它们可能无法使用，Frees Craft 不会自动删除模组。请确认继续。`
    } else {
      loaderError.value = formatLoaderError(raw)
    }
  } finally {
    loaderBusy.value = false
  }
}
const logNames = ref<string[]>([])
const logName = ref('latest.log')
const logContent = ref('')
const logLoading = ref(false)
let logRequest = 0
let logListRequest = 0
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
  const parts: string[] = []
  if (runtime.forge) parts.push(`Forge ${runtime.forge}`)
  else if (runtime.neoForged) parts.push(`NeoForge ${runtime.neoForged}`)
  else if (runtime.fabricLoader) parts.push(`Fabric ${runtime.fabricLoader}`)
  else if (runtime.quiltLoader) parts.push(`Quilt ${runtime.quiltLoader}`)
  if (runtime.optifine) parts.push(`OptiFine ${runtime.optifine}`)
  return parts.length ? parts.join(' + ') : '原版'
})
function relativeTime(value: number) {
  const delta = Date.now() - value
  if (delta < 86_400_000) return `${Math.max(1, Math.floor(delta / 3_600_000))} 小时前`
  return `${Math.floor(delta / 86_400_000)} 天前`
}

function formatPlaytime(ms: number) {
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  if (h > 0) return `${h} 小时 ${m} 分`
  if (m > 0) return `${m} 分钟`
  return '< 1 分钟'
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
type ExportFormat = 'modrinth' | 'curseforge' | 'offline' | 'packwiz'
const exportOpen = ref(false)
const exportBusy = ref(false)
const exportError = ref('')
const exportName = ref('')
const exportAuthor = ref('')
const exportVersion = ref('')
const exportDescription = ref('')
const exportDirectory = ref('')
const exportSide = ref<'client' | 'server'>('client')
const exportFormats = ref<ExportFormat[]>(['modrinth'])
const exportInclude = ref({ mods: true, config: true, resourcepacks: true, shaderpacks: true, datapacks: true, scripts: true, structures: true })

function openExportWizard() {
  if (!instance.value) return
  exportName.value = instance.value.name || 'Frees Craft Instance'
  exportAuthor.value = ''
  exportVersion.value = instance.value.version || '1.0.0'
  exportDescription.value = ''
  exportDirectory.value = ''
  exportSide.value = 'client'
  exportFormats.value = ['modrinth']
  exportInclude.value = { mods: true, config: true, resourcepacks: true, shaderpacks: true, datapacks: true, scripts: true, structures: true }
  exportError.value = ''
  exportOpen.value = true
}

async function chooseExportDirectory() {
  const result = await windowController.showOpenDialog({ title: '选择导出位置', properties: ['openDirectory', 'createDirectory'] })
  if (result.canceled || !result.filePaths[0]) return
  exportDirectory.value = result.filePaths[0]
}

async function applyExport() {
  if (!instance.value || exportBusy.value) return
  if (!exportFormats.value.length) {
    exportError.value = '请至少选择一种导出格式。'
    return
  }
  exportBusy.value = true
  exportError.value = ''
  try {
    const result = await frees.exportModpack(instance.value.path, {
      name: exportName.value,
      author: exportAuthor.value || undefined,
      version: exportVersion.value,
      description: exportDescription.value,
      destinationDirectory: exportDirectory.value || undefined,
      side: exportSide.value,
      formats: exportFormats.value,
      include: exportInclude.value,
    })
    exportOpen.value = false
    if (result.path) {
      message.value = `已导出 ${result.paths.length} 个文件：${result.paths.join('、')}${result.skipped ? `；跳过 ${result.skipped} 个文件` : ''}${result.descriptionPath ? `；说明写入 ${result.descriptionPath}` : ''}`
    } else {
      message.value = `没有生成导出文件${result.skipped ? `；跳过 ${result.skipped} 个文件` : ''}。`
    }
  } catch (e: any) {
    const raw = e?.message ?? String(e)
    exportError.value =
      raw.includes('modpack_export_empty') ? '按当前文件范围没有可导出的内容。'
        : raw.includes('modpack_version_invalid') ? '版本号只能包含字母、数字和 . _ + -。'
          : raw.includes('modpack_name_invalid') ? '名称过长。'
            : raw.includes('modpack_description_too_long') ? '描述过长（最多 4000 字）。'
              : raw
  } finally {
    exportBusy.value = false
  }
}
async function loadLogs() {
  const target = instance.value?.path
  const generation = routeGeneration
  if (!target) return
  const request = ++logListRequest
  try {
    const names = await logService.listLogs(target)
    if (request !== logListRequest || path.value !== target || routeGeneration !== generation) return
    logNames.value = names.length ? names : ['latest.log']
    if (!logNames.value.includes(logName.value)) logName.value = logNames.value[0]
    await loadLog()
  } catch (e: any) {
    if (request === logListRequest && path.value === target && routeGeneration === generation) logError.value = e?.message ?? String(e)
  }
}
async function loadLog() {
  const target = instance.value?.path
  const generation = routeGeneration
  const selectedLog = logName.value
  if (!target) return
  const request = ++logRequest
  const current = () => request === logRequest && instance.value?.path === target && routeGeneration === generation && logName.value === selectedLog
  logError.value = ''; logContent.value = ''; logLoading.value = true
  try {
    const content = await logService.getLogContent(target, selectedLog)
    if (current()) logContent.value = content.slice(-400_000)
  } catch (e: any) {
    if (current()) logError.value = e?.message ?? String(e)
  } finally {
    if (current()) logLoading.value = false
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
  menuOpen.value = false
  error.value = ''; message.value = ''; launching.value = false
  ++logRequest; ++logListRequest; logLoading.value = false
  logNames.value = []; logName.value = 'latest.log'; logContent.value = ''; logError.value = ''
  if (!target) return
  await loadLogs()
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
.logs-bar { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.log-view { margin: 0; padding: 14px; min-height: 340px; max-height: 60vh; overflow: auto; border: 1px solid var(--border-soft); border-radius: var(--radius-lg); background: var(--bg-window); color: var(--text-2); font: 11.5px/1.6 ui-monospace, Menlo, monospace; white-space: pre-wrap; word-break: break-word; }
.export-dialog { width: min(640px, calc(100vw - 32px)); }
.export-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; }
.export-checks { display: flex; flex-wrap: wrap; gap: 8px 16px; font-size: 12.5px; color: var(--text-2); }
.export-checks label { display: inline-flex; align-items: center; gap: 6px; }
.export-dialog textarea.ui-input { resize: vertical; min-height: 68px; font: inherit; padding: 8px 10px; }
@media (max-width: 760px) { .detail-hero { grid-template-columns: 1fr; } .detail-art { min-height: 150px; } }
</style>
