<template>
  <div>
    <div class="fc-page-head">
      <div>
        <h1>游戏实例</h1>
        <p>复用启动器底层实例、版本与 Java 能力；实例本身仍由本机管理。</p>
      </div>
      <div class="fc-head-actions">
        <input v-model="newName" class="fc-input" style="width: 180px" maxlength="60" placeholder="实例名称">
        <select v-model="versionType" class="fc-select" style="width: 96px">
          <option value="release">正式版</option>
          <option value="snapshot">快照</option>
          <option value="all">全部</option>
        </select>
        <input v-model="versionQuery" class="fc-input" style="width: 110px" placeholder="搜索版本">
        <select v-model="newVersion" class="fc-select" style="width: 130px">
          <option v-for="version in filteredVersions" :key="version.id" :value="version.id">{{ version.id }}</option>
        </select>
        <select v-model="newLoader" class="fc-select" style="width: 118px">
          <option value="vanilla">原版</option>
          <option value="fabric">Fabric</option>
          <option value="forge">Forge</option>
          <option value="neoforge">NeoForge</option>
        </select>
        <select
          v-if="newLoader !== 'vanilla' && loaderVersions.length"
          v-model="loaderVersion"
          class="fc-select"
          style="width: 170px"
        >
          <option v-for="version in loaderVersions" :key="version" :value="version">{{ version }}</option>
        </select>
        <input
          v-else-if="newLoader !== 'vanilla'"
          v-model="loaderVersion"
          class="fc-input"
          style="width: 160px"
          maxlength="64"
          :placeholder="loaderLoading ? '读取加载器版本…' : loaderError || '加载器版本'"
        >
        <button class="fc-btn" :disabled="creating || !newVersion || !newName.trim() || (newLoader !== 'vanilla' && !loaderVersion.trim())" @click="createInstance">
          <FcIcon name="download" :size="16" />
          {{ creating ? '正在下载并安装…' : '创建实例' }}
        </button>
        <label class="fc-btn secondary" style="cursor: pointer">
          <FcIcon name="upload" :size="16" />
          导入整合包
          <input type="file" accept=".zip,.mrpack" hidden @change="importModpackFile">
        </label>
        <button class="fc-btn secondary" :disabled="creating" @click="importLauncherDirectory">
          <FcIcon name="folder" :size="16" />
          导入启动器目录
        </button>
        <input v-model="instanceQuery" class="fc-input" style="width: 150px" placeholder="搜索实例">
      </div>
    </div>
    <p v-if="message" class="fc-note info">{{ message }}</p>
    <p v-if="createError" class="fc-error">{{ createError }}</p>
    <p v-if="java.length" class="fc-muted" style="font-size: 12px">
      本机 Java：{{ java.map((record) => `${record.majorVersion ?? '?'} · ${record.path}`).join('；') }}
    </p>
    <p v-else class="fc-muted" style="font-size: 12px">
      尚未检测到可用 Java；启动游戏前需要 Java 17+，可在实例安装过程中由底层 Java 服务下载。
    </p>

    <p v-if="error" class="fc-error">{{ error.message }}</p>
    <div v-if="isValidating && !state" class="fc-loading">正在读取本机实例…</div>

    <div v-if="instances.length" class="fc-grid">
      <article v-for="instance in filteredInstances" :key="instance.path" class="fc-card">
        <div class="fc-world-top">
          <div class="fc-world-thumb" style="background: #eaf1ff; display: grid; place-items: center">
            <FcIcon name="box" :size="28" style="color: var(--fc-primary)" />
          </div>
          <div class="fc-world-title">
            <h3>{{ instance.name || '未命名实例' }}</h3>
            <p>{{ instance.version || '未知版本' }} · {{ loaderName(instance) }}</p>
          </div>
        </div>
        <div class="fc-world-meta">
          <div>实例类型<b>{{ instance.edition === 'bedrock' ? '基岩版' : 'Java 版' }}</b></div>
          <div>最近游玩<b>{{ formatTime(instance.lastPlayedDate) }}</b></div>
        </div>
        <p class="fc-mono fc-muted" style="margin: 0; overflow-wrap: anywhere">{{ instance.path }}</p>
        <div class="fc-field" style="margin-top: 12px">
          <label :for="`fc-mem-${instance.path}`">最大内存（MB）</label>
          <input
            :id="`fc-mem-${instance.path}`"
            class="fc-input"
            type="number"
            min="512"
            max="65536"
            step="256"
            :value="instance.maxMemory ?? 2048"
            :disabled="savingMemory === instance.path"
            @change="saveMemory(instance, $event)"
          >
        </div>
        <div style="display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap">
          <button class="fc-btn" :disabled="launchingPath === instance.path" @click="launchGame(instance.path)">
            <FcIcon name="play" :size="16" />
            {{ launchingPath === instance.path ? '启动中…' : '启动游戏' }}
          </button>
          <button class="fc-btn ghost" :disabled="logBusy" @click="openLog(instance.path)">
            <FcIcon name="file" :size="16" />
            {{ logBusy ? '读取中…' : '查看 latest.log' }}
          </button>
          <button class="fc-btn ghost" @click="openMods(instance.path)">
            <FcIcon name="box" :size="16" />
            模组
          </button>
          <button class="fc-btn ghost" :disabled="exportingPath === instance.path" @click="exportInstance(instance.path)">
            <FcIcon name="download" :size="16" />
            {{ exportingPath === instance.path ? '导出中…' : '导出 MRPACK' }}
          </button>
          <button class="fc-btn ghost" :disabled="repairingPath === instance.path" @click="repairInstance(instance)">
            {{ repairingPath === instance.path ? '校验中…' : '校验修复' }}
          </button>
          <button class="fc-btn ghost" @click="openInstanceDirectory(instance.path)">打开目录</button>
          <button class="fc-btn ghost" @click="renameInstance(instance)">重命名</button>
          <button class="fc-btn ghost" @click="duplicateInstance(instance.path)">复制</button>
          <button class="fc-btn ghost" @click="deleteInstance(instance)">删除</button>
        </div>
      </article>
    </div>

    <div v-else-if="!isValidating" class="fc-empty">
      <img :src="empty" alt="">
      <h3>还没有游戏实例</h3>
      <p>使用上方动态版本列表创建原版或加载器实例；安装、Java 与版本服务来自启动器底层。</p>
    </div>

    <div v-if="logOpen" class="fc-overlay" role="dialog" aria-modal="true" aria-labelledby="fc-log-title" @click.self="logOpen = false">
      <div class="fc-modal" style="max-width: 900px">
        <div class="fc-modal-head">
          <div>
            <h2 id="fc-log-title">游戏日志</h2>
            <p class="fc-mono" style="font-size: 11px; overflow-wrap: anywhere">{{ logPath }}</p>
          </div>
          <button class="fc-icon-btn" aria-label="关闭" @click="logOpen = false"><FcIcon name="close" /></button>
        </div>
        <p v-if="logError" class="fc-error">{{ logError }}</p>
        <pre v-else class="fc-log" style="max-height: 60vh">{{ logText || '日志为空。' }}</pre>
      </div>
    </div>

    <div v-if="modsOpen" class="fc-overlay" role="dialog" aria-modal="true" aria-labelledby="fc-mods-title" @click.self="modsOpen = false">
      <div class="fc-modal" style="max-width: 960px">
        <div class="fc-modal-head">
          <div>
            <h2 id="fc-mods-title">模组管理</h2>
            <p class="fc-mono" style="font-size: 11px; overflow-wrap: anywhere">{{ modsPath }}</p>
          </div>
          <button class="fc-icon-btn" aria-label="关闭" @click="modsOpen = false"><FcIcon name="close" /></button>
        </div>
        <div style="display: flex; gap: 8px; align-items: center">
          <input v-model="modsQuery" class="fc-input" placeholder="搜索 Modrinth 模组" @keyup.enter="searchMods">
          <button class="fc-btn" :disabled="modsBusy || !modsQuery.trim()" @click="searchMods">
            <FcIcon name="search" :size="16" />
            {{ modsBusy ? '搜索中…' : '搜索' }}
          </button>
        </div>
        <p v-if="modsError" class="fc-error">{{ modsError }}</p>
        <div v-if="modsResults.length" class="fc-list" style="max-height: 240px; overflow: auto; margin-top: 10px">
          <div v-for="hit in modsResults" :key="hit.projectId" class="fc-list-item">
            <div class="fc-grow">
              <strong>{{ hit.title }}</strong>
              <span>{{ hit.description }} · {{ hit.author }} · {{ hit.downloads }} 次下载</span>
            </div>
            <button class="fc-btn ghost" :disabled="modsBusy" @click="installMod(hit.projectId)">安装</button>
          </div>
        </div>
        <div class="fc-divider" />
        <div class="fc-toolbar">
          <h3 class="fc-panel-title" style="margin: 0">已安装模组</h3>
          <span class="fc-chip plain">{{ localMods.length }} 个</span>
        </div>
        <p v-if="!localMods.length" class="fc-muted">这个实例还没有本地模组。</p>
        <table v-else class="fc-table">
          <thead><tr><th>名称</th><th>ID</th><th>版本</th><th>状态</th><th /></tr></thead>
          <tbody>
            <tr v-for="mod in localMods" :key="mod.path">
              <td>{{ modName(mod) }}</td>
              <td class="fc-mono" style="font-size: 11px">{{ modId(mod) }}</td>
              <td>{{ modVersion(mod) }}</td>
              <td>{{ modEnabled(mod) ? '启用' : '禁用' }}</td>
              <td>
                <div style="display: flex; gap: 6px">
                  <button class="fc-btn ghost" :disabled="modsBusy" @click="toggleMod(mod)">{{ modEnabled(mod) ? '禁用' : '启用' }}</button>
                  <button class="fc-btn ghost" :disabled="modsBusy" @click="removeMod(mod)">删除</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="fc-note info" style="margin-top: 16px">
      创建实例会从 Mojang 下载 Minecraft 1.20.1、依赖库与资源，并写入本机实例目录。首次安装可能耗时数分钟。
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue'
import {
  BaseServiceKey,
  FreesCraftServiceKey,
  InstanceLogServiceKey,
  InstanceModsServiceKey,
  InstanceServiceKey,
  InstanceState,
  JavaServiceKey,
  JavaState,
  VersionMetadataServiceKey,
} from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import empty from '@/assets/frees-craft/illustrations/empty-world.svg'

const service = useService(InstanceServiceKey)
const frees = useService(FreesCraftServiceKey)
const { state, error, isValidating, revalidate } = useState(() => service.getSharedInstancesState(), InstanceState)
const instances = computed(() => state.value?.instances ?? [])
const instanceQuery = ref('')
const filteredInstances = computed(() => {
  const query = instanceQuery.value.trim().toLowerCase()
  if (!query) return instances.value
  return instances.value.filter((instance: any) =>
    `${instance.name} ${instance.version} ${instance.path}`.toLowerCase().includes(query))
})
const baseService = useService(BaseServiceKey)
const javaService = useService(JavaServiceKey)
const { state: javaState } = useState(() => javaService.getJavaState(), JavaState)
const java = computed(() => (javaState.value?.all ?? []).filter((record) => record.valid))
const metadata = useService(VersionMetadataServiceKey)
const mcVersions = ref<Array<{ id: string; type: string }>>([])
const versionQuery = ref('')
const versionType = ref<'release' | 'snapshot' | 'all'>('release')
const newName = ref('')
const newVersion = ref('')
const newLoader = ref<'vanilla' | 'fabric' | 'forge' | 'neoforge'>('vanilla')
const loaderVersion = ref('')
const loaderVersions = ref<string[]>([])
const loaderLoading = ref(false)
const loaderError = ref('')
const filteredVersions = computed(() => {
  const query = versionQuery.value.trim().toLowerCase()
  return mcVersions.value
    .filter((version) => versionType.value === 'all' ? true : version.type === versionType.value)
    .filter((version) => !query || version.id.toLowerCase().includes(query))
    .slice(0, 300)
})
async function loadMinecraftVersions() {
  try {
    const data = await metadata.getMinecraftVersions()
    mcVersions.value = (data.versions ?? []).map((version) => ({ id: version.id, type: version.type }))
    if (!newVersion.value || !mcVersions.value.some((version) => version.id === newVersion.value)) {
      newVersion.value = data.latest?.release ?? mcVersions.value[0]?.id ?? ''
    }
    if (!newName.value && newVersion.value) newName.value = `Frees ${newVersion.value}`
  } catch (e: any) {
    createError.value = `无法读取 Minecraft 版本列表：${e?.message ?? e}`
  }
}

async function loadLoaderVersions() {
  loaderError.value = ''
  loaderVersions.value = []
  if (newLoader.value === 'vanilla' || !newVersion.value) return
  loaderLoading.value = true
  try {
    if (newLoader.value === 'fabric') {
      const result = await metadata.getFabricVersions()
      loaderVersions.value = result.loaderVersions
        .filter((version) => !version.gameVersion || version.gameVersion === newVersion.value)
        .map((version) => version.version)
      loaderVersion.value = loaderVersion.value || loaderVersions.value[0] || ''
    } else if (newLoader.value === 'forge') {
      const result = await metadata.getForgeVersions(newVersion.value)
      loaderVersions.value = result.map((version) => version.version)
      loaderVersion.value = loaderVersion.value || loaderVersions.value[0] || ''
    } else {
      loaderVersions.value = await metadata.getNeoForgedVersions(newVersion.value)
      loaderVersion.value = loaderVersion.value || loaderVersions.value[0] || ''
    }
  } catch (e: any) {
    loaderError.value = e?.message ?? String(e)
  } finally {
    loaderLoading.value = false
  }
}

watch([newVersion, newLoader], () => void loadLoaderVersions())
onMounted(() => { void loadMinecraftVersions(); void loadLoaderVersions() })
const creating = ref(false)
const createError = ref('')
const message = ref('')
const logService = useService(InstanceLogServiceKey)
const modsService = useService(InstanceModsServiceKey)
const modsOpen = ref(false)
const modsPath = ref('')
const modsQuery = ref('')
const modsResults = ref<Array<any>>([])
const localMods = ref<Array<any>>([])
const modsBusy = ref(false)
const modsError = ref('')

let modsState: any = null

async function refreshLocalMods() {
  if (!modsPath.value) return
  const state = await modsService.watch(modsPath.value)
  if (modsState !== state) {
    modsState = state
    state.subscribeAll(() => { localMods.value = [...(state.files ?? [])] })
  }
  localMods.value = [...(state.files ?? [])]
  // The watcher may still be parsing the folder on first access.
  if (!localMods.value.length) {
    setTimeout(() => { localMods.value = [...(state.files ?? [])] }, 800)
  }
}

async function openMods(instancePath: string) {
  modsOpen.value = true
  modsPath.value = instancePath
  modsQuery.value = ''
  modsResults.value = []
  modsError.value = ''
  modsBusy.value = true
  try {
    await refreshLocalMods()
  } catch (e: any) {
    modsError.value = e?.message ?? String(e)
  } finally {
    modsBusy.value = false
  }
}

async function searchMods() {
  modsBusy.value = true
  modsError.value = ''
  try {
    modsResults.value = await frees.searchMods(modsQuery.value.trim(), modsPath.value, 10)
  } catch (e: any) {
    modsError.value = e?.message ?? String(e)
  } finally {
    modsBusy.value = false
  }
}

async function installMod(projectId: string) {
  modsBusy.value = true
  modsError.value = ''
  try {
    const files = await frees.installMod(modsPath.value, projectId)
    message.value = `已安装 ${files.length} 个模组文件。`
    await refreshLocalMods()
    await revalidate()
  } catch (e: any) {
    modsError.value = e?.message ?? String(e)
  } finally {
    modsBusy.value = false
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
  return Object.values(metadata).find((value) => value && typeof value === 'object' && !Array.isArray(value)) as any ?? {}
}

function modName(mod: any) {
  const meta = modMetadata(mod)
  return meta.name || meta.title || meta.modName || mod.fileName
}

function modId(mod: any) {
  const meta = modMetadata(mod)
  return meta.modid || meta.modId || meta.id || '—'
}

function modVersion(mod: any) {
  const meta = modMetadata(mod)
  return meta.version || '—'
}

function modEnabled(mod: any) {
  return !String(mod.fileName || '').endsWith('.disabled')
}

async function toggleMod(mod: any) {
  modsBusy.value = true
  modsError.value = ''
  try {
    if (modEnabled(mod)) {
      await modsService.disable({ path: modsPath.value, files: [mod.path] })
    } else {
      await modsService.enable({ path: modsPath.value, files: [mod.path] })
    }
    await refreshLocalMods()
  } catch (e: any) {
    modsError.value = e?.message ?? String(e)
  } finally {
    modsBusy.value = false
  }
}

async function removeMod(mod: any) {
  if (!window.confirm(`删除模组 ${mod.metadata?.name || mod.fileName}？`)) return
  modsBusy.value = true
  modsError.value = ''
  try {
    await modsService.uninstall({ path: modsPath.value, files: [mod.path] })
    await refreshLocalMods()
    await revalidate()
  } catch (e: any) {
    modsError.value = e?.message ?? String(e)
  } finally {
    modsBusy.value = false
  }
}
const logOpen = ref(false)
const logBusy = ref(false)
const logError = ref('')
const logText = ref('')
const logPath = ref('')
const savingMemory = ref('')
const launchingPath = ref('')
const exportingPath = ref('')
const repairingPath = ref('')

async function repairInstance(instance: any) {
  repairingPath.value = instance.path
  createError.value = ''
  message.value = ''
  try {
    await frees.repairInstance(instance.path)
    message.value = '实例文件校验完成。'
    await revalidate()
  } catch (e: any) {
    createError.value = e?.message ?? String(e)
  } finally {
    repairingPath.value = ''
  }
}

async function importModpackFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const filePath = (window as any).windowController?.getPathForFile?.(file)
  if (!filePath) {
    createError.value = '无法读取所选文件的本地路径。'
    return
  }
  creating.value = true
  createError.value = ''
  message.value = ''
  try {
    const result = await frees.importModpack(filePath)
    message.value = `整合包已导入：${result.instancePath}`
    await revalidate()
  } catch (e: any) {
    createError.value = e?.message ?? String(e)
  } finally {
    creating.value = false
  }
}

async function importLauncherDirectory() {
  const path = window.prompt('输入 PCL / HMCL / MultiMC / Prism 的游戏根目录或实例目录')
  if (!path?.trim()) return
  creating.value = true
  createError.value = ''
  message.value = ''
  try {
    const result = await frees.importLauncherDirectory(path.trim())
    message.value = `已从目录导入 ${result.instances} 个实例。`
    await revalidate()
  } catch (e: any) {
    createError.value = e?.message ?? String(e)
  } finally {
    creating.value = false
  }
}

async function exportInstance(instancePath: string) {
  exportingPath.value = instancePath
  createError.value = ''
  message.value = ''
  try {
    const result = await frees.exportModpack(instancePath)
    message.value = result.path
      ? `已导出 Modrinth 整合包：${result.path}${result.skipped ? `（跳过 ${result.skipped} 个文件）` : ''}`
      : '没有可导出的文件。'
  } catch (e: any) {
    createError.value = e?.message ?? String(e)
  } finally {
    exportingPath.value = ''
  }
}

async function openInstanceDirectory(instancePath: string) {
  await baseService.openDirectory(instancePath).catch((e: any) => { createError.value = e?.message ?? String(e) })
}

async function renameInstance(instance: any) {
  const name = window.prompt('新的实例名称', instance.name || '')
  if (!name?.trim()) return
  try {
    await service.editInstance({ instancePath: instance.path, name: name.trim() })
    await revalidate()
    message.value = '实例已重命名。'
  } catch (e: any) {
    createError.value = e?.message ?? String(e)
  }
}

async function duplicateInstance(instancePath: string) {
  try {
    const path = await service.duplicateInstance(instancePath)
    message.value = `实例已复制：${path}`
    await revalidate()
  } catch (e: any) {
    createError.value = e?.message ?? String(e)
  }
}

async function deleteInstance(instance: any) {
  if (!window.confirm(`删除实例 ${instance.name || instance.path} 及其文件？此操作不可撤销。`)) return
  try {
    await service.deleteInstance(instance.path, true)
    await revalidate()
    message.value = '实例已删除。'
  } catch (e: any) {
    createError.value = e?.message ?? String(e)
  }
}

async function launchGame(instancePath: string) {
  launchingPath.value = instancePath
  createError.value = ''
  message.value = ''
  try {
    const pid = await frees.launchInstance(instancePath)
    message.value = `游戏已启动，PID ${pid}。`
  } catch (e: any) {
    createError.value = e?.message ?? String(e)
  } finally {
    launchingPath.value = ''
  }
}

async function saveMemory(instance: any, event: Event) {
  const input = event.target as HTMLInputElement
  const value = Math.max(512, Math.min(65536, Math.floor(Number(input.value) || 2048)))
  input.value = String(value)
  savingMemory.value = instance.path
  createError.value = ''
  try {
    await service.editInstance({ instancePath: instance.path, maxMemory: value })
    await revalidate()
    message.value = `已将 ${instance.name || instance.path} 的最大内存设为 ${value} MB。`
  } catch (e: any) {
    createError.value = e?.message ?? String(e)
  } finally {
    savingMemory.value = ''
  }
}

async function openLog(instancePath: string) {
  logOpen.value = true
  logBusy.value = true
  logError.value = ''
  logText.value = ''
  logPath.value = `${instancePath}/logs/latest.log`
  try {
    logText.value = (await logService.getLogContent(instancePath, 'latest.log')).slice(-200_000)
  } catch (e: any) {
    logError.value = e?.message ?? String(e)
  } finally {
    logBusy.value = false
  }
}

async function createInstance() {
  creating.value = true
  createError.value = ''
  message.value = ''
  try {
    const path = await frees.createInstance(newName.value.trim(), newVersion.value, {
      name: newLoader.value,
      version: newLoader.value === 'vanilla' ? undefined : loaderVersion.value.trim(),
    })
    message.value = `实例已创建：${path}${newLoader.value === 'vanilla' ? '' : `（${newLoader.value} ${loaderVersion.value.trim()}）`}`
    await revalidate()
  } catch (e: any) {
    createError.value = e?.message ?? String(e)
  } finally {
    creating.value = false
  }
}

const loaderName = (instance: any) => {
  if (instance.forge) return `Forge ${instance.forge}`
  if (instance.neoForged) return `NeoForge ${instance.neoForged}`
  if (instance.fabricLoader) return `Fabric ${instance.fabricLoader}`
  if (instance.quiltLoader) return `Quilt ${instance.quiltLoader}`
  return '原版'
}
const formatTime = (value: number) => value ? new Date(value).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit' }) : '从未'
</script>
