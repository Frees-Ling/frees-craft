<template>
  <div>
    <div class="ui-page-head">
      <div>
        <h1>{{ kind === 'mod' ? '模组市场' : kind === 'shader' ? '光影' : '资源包' }}</h1>
        <p>浏览并安装到当前游戏实例；搜索与版本兼容由 Modrinth 提供。</p>
      </div>
      <div class="ui-page-actions">
        <select v-model="instancePath" aria-label="选择游戏实例" :disabled="busy || !instances.length" class="ui-select" style="max-width: 300px">
          <option v-for="instance in instances" :key="instance.path" :value="instance.path">{{ instance.name || instance.path }}</option>
        </select>
      </div>
    </div>

    <div class="resource-layout">
      <aside class="resource-side">
        <button :disabled="busy" class="resource-tab" :class="{ active: kind === 'mod' }" @click="kind = 'mod'">
          <FcIcon name="box" :size="16" />模组
        </button>
        <button :disabled="busy" class="resource-tab" :class="{ active: kind === 'resourcepack' }" @click="kind = 'resourcepack'">
          <FcIcon name="archive" :size="16" />资源包
        </button>
        <button :disabled="busy" class="resource-tab" :class="{ active: kind === 'shader' }" @click="kind = 'shader'">
          <FcIcon name="sun" :size="16" />光影包
        </button>
        <div class="ui-note" style="margin-top: 14px; font-size: 11.5px">
          当前实例：{{ currentInstanceName }}<br>
          已安装 {{ local.length }} 个{{ kind === 'mod' ? '模组' : kind === 'shader' ? '光影' : '资源包' }}
        </div>
      </aside>

      <section style="min-width: 0">
        <p v-if="!instancePath" class="ui-note" role="status">请先在游戏库中创建或选择实例。</p>
        <MarketBrowser v-else :key="kind + ':' + instancePath" :kind="kind" :instance-path="instancePath" :runtime="currentRuntime" @installed="refreshQuietly" />

        <div class="resource-heading">
          <h2 style="margin: 0; font-size: 15px">已安装 <span class="ui-muted">{{ local.length }}</span></h2>
          <div v-if="kind !== 'mod'" class="resource-actions">
            <button class="ui-btn secondary" :disabled="busy || !instancePath" @click="run(importFiles)">导入 ZIP</button>
            <button class="ui-btn secondary" :disabled="busy || !instancePath" @click="run(checkUpdates)">检查更新</button>
            <button v-if="kind === 'shader' && activeShader" class="ui-btn ghost" :disabled="busy" @click="run(clearShader)">关闭当前光影</button>
            <button class="ui-btn ghost" :disabled="!instancePath" @click="run(() => resourceService().showDirectory(instancePath))">打开目录</button>
            <button class="ui-btn ghost" :disabled="busy || !instancePath" @click="run(refreshLocal)">刷新</button>
          </div>
        </div>

        <div class="resource-filters">
          <input v-model="query" class="ui-input" placeholder="搜索名称、文件名或描述" aria-label="搜索本地内容">
          <span class="ui-muted">显示 {{ visibleLocal.length }} 项</span>
        </div>

        <p v-if="kind === 'shader'" class="ui-note">{{ shaderBackendMessage }}</p>
        <p v-else-if="kind === 'resourcepack'" class="ui-note">启用状态与优先级会真实写入当前实例的 options.txt；资源包与加载器无关，兼容性按 pack_format 与游戏版本判断。</p>
        <p v-if="error" class="ui-error" role="alert">{{ error }}</p>
        <p v-if="message" class="ui-note" role="status">{{ message }}</p>

        <div v-if="visibleLocal.length" class="ui-card">
          <table class="ui-table">
            <thead><tr><th>名称 / 文件</th><th>来源</th><th>状态</th><th>兼容性</th><th /></tr></thead>
            <tbody>
              <tr v-for="file in visibleLocal" :key="file.path">
                <td>
                  <strong class="resource-name">{{ file.name || file.fileName }}</strong>
                  <p class="ui-mono resource-file">{{ file.fileName }}</p>
                  <p v-if="descriptionOf(file)" class="ui-note">{{ descriptionOf(file) }}</p>
                  <p class="ui-note">{{ formatSize(file.size) }}<span v-if="getPackFormat(file)"> · pack_format {{ getPackFormat(file) }}</span></p>
                </td>
                <td>{{ sourceOf(file) }}</td>
                <td>
                  <template v-if="kind === 'resourcepack'">
                    <span class="ui-chip" :class="isEnabled(file) ? 'success' : 'plain'">{{ isEnabled(file) ? '启用' : '禁用' }}</span>
                    <p v-if="isEnabled(file)" class="ui-note">优先级 {{ priorityIndexOf(file) + 1 }} / {{ enabledCount }}</p>
                  </template>
                  <template v-else-if="kind === 'shader'">
                    <span class="ui-chip" :class="isEnabled(file) ? 'success' : 'plain'">{{ isEnabled(file) ? '当前启用' : '未启用' }}</span>
                  </template>
                  <template v-else>
                    <span class="ui-chip" :class="modEnabled(file) ? 'success' : 'plain'">{{ modEnabled(file) ? '启用' : '禁用' }}</span>
                  </template>
                </td>
                <td class="resource-compat">
                  <span class="ui-chip" :class="compatClass(file)">{{ compatLabel(file) }}</span>
                  <p class="ui-note">{{ compatibilityOf(file).message }}</p>
                </td>
                <td class="resource-row-actions">
                  <template v-if="kind === 'resourcepack'">
                    <button class="ui-btn ghost" :disabled="busy" @click="run(() => setPackEnabledAction(file, !isEnabled(file)))">{{ isEnabled(file) ? '禁用' : '启用' }}</button>
                    <template v-if="isEnabled(file)">
                      <button class="ui-btn ghost" :disabled="busy || priorityIndexOf(file) === 0" title="提高优先级" @click="run(() => movePack(file, -1))">↑</button>
                      <button class="ui-btn ghost" :disabled="busy || priorityIndexOf(file) >= enabledCount - 1" title="降低优先级" @click="run(() => movePack(file, 1))">↓</button>
                    </template>
                  </template>
                  <template v-else-if="kind === 'shader'">
                    <button class="ui-btn ghost" :disabled="busy || shaderBackend === 'none' || isEnabled(file)" :title="shaderBackend === 'none' ? shaderBackendMessage : '写入当前实例的光影配置'" @click="run(() => selectShader(file))">启用</button>
                  </template>
                  <button v-if="updateFor(file)" class="ui-btn secondary" :disabled="busy" @click="run(() => installUpdate(file))">更新到 {{ updateFor(file).version_number || updateFor(file).id }}</button>
                  <button class="ui-btn ghost" :disabled="busy" @click="run(() => remove(file))">删除</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else-if="instancePath" class="ui-empty">
          <h3>{{ query ? '没有匹配的内容' : '还没有内容' }}</h3>
          <p>{{ kind === 'mod' ? '使用上方搜索安装到当前实例。' : '使用上方搜索安装，或导入本地 ZIP 文件。' }}</p>
        </div>
      </section>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { createResourceReader, missingShaderConfig, useResourceScope } from '../composables/resourceScope'
import { useRoute } from 'vue-router'
import {
  FreesCraftServiceKey,
  InstanceModsServiceKey,
  InstanceOptionsServiceKey,
  InstanceResourcePacksServiceKey,
  InstanceServiceKey,
  InstanceShaderPacksServiceKey,
  InstanceState,
  LaunchServiceKey,
} from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import MarketBrowser from '../components/MarketBrowser.vue'
import {
  checkPackUpdate,
  checkResourcePackCompatibility,
  detectShaderBackend,
  getEnabledPriority,
  getInstalledFileName,
  getPackFormat,
  getPackSourceLabel,
  getShaderCompatibility,
  isPackEnabled,
  movePackPriority,
  removePackFromOptions,
  replacePackInOptions,
  resourcePackId,
  setPackEnabled,
  type PackVersionLike,
  type ShaderBackend,
} from '../composables/resourcePackManagement'

const route = useRoute()
const instanceService = useService(InstanceServiceKey)
const packService = useService(InstanceResourcePacksServiceKey)
const shaderService = useService(InstanceShaderPacksServiceKey)
const modService = useService(InstanceModsServiceKey)
const optionsService = useService(InstanceOptionsServiceKey)
const launchService = useService(LaunchServiceKey)
const frees = useService(FreesCraftServiceKey)
const { state: instanceState } = useState(() => instanceService.getSharedInstancesState(), InstanceState)
// Shared state mutates its list in place; publish a fresh identity on triggerRef.
const instances = computed(() => [...(instanceState.value?.instances ?? [])])
const { instancePath, kind, busy } = useResourceScope(
  () => instances.value.map(item => item.path),
  () => route.query.instance,
  () => route.path,
)
const reader = createResourceReader()
const local = ref<Array<any>>([])
const error = ref('')
const message = ref('')
const query = ref('')
const resourcePacksRaw = ref<string[]>([])
const shaderMods = ref<Array<{ path: string; metadata: any }>>([])
const shaderBackend = ref<ShaderBackend>('none')
const shaderBackendMessage = ref('')
const activeShader = ref('')
const updates = ref<Record<string, PackVersionLike>>({})
const currentInstanceName = computed(() => instances.value.find((item: any) => item.path === instancePath.value)?.name || '未选择')

const currentRuntime = computed(() => {
  const rt = instances.value.find(item => item.path === instancePath.value)?.runtime
  return {
    minecraft: rt?.minecraft ?? '',
    forge: rt?.forge ?? '',
    neoForged: rt?.neoForged ?? '',
    fabricLoader: rt?.fabricLoader ?? '',
    quiltLoader: rt?.quiltLoader ?? '',
    optifine: rt?.optifine ?? '',
    labyMod: rt?.labyMod ?? '',
  }
})

const shaderCompatibility = computed(() => getShaderCompatibility(
  currentRuntime.value,
  shaderMods.value.map(mod => ({ enabled: !mod.path.endsWith('.disabled'), metadata: mod.metadata })),
))
const packPriority = computed(() => getEnabledPriority(resourcePacksRaw.value))
const knownPackIds = computed(() => {
  const known = new Set(local.value.map(file => resourcePackId(file.fileName)))
  return packPriority.value.filter(id => known.has(id))
})
const enabledCount = computed(() => knownPackIds.value.length)
const orderedLocal = computed(() => {
  const list = [...local.value]
  if (kind.value === 'resourcepack') {
    const byId = new Map(list.map(file => [resourcePackId(file.fileName), file]))
    const enabled = packPriority.value.map(id => byId.get(id)).filter(Boolean) as any[]
    const enabledPaths = new Set(enabled.map(file => file.path))
    return [...enabled, ...list.filter(file => !enabledPaths.has(file.path)).sort((a, b) => a.fileName.localeCompare(b.fileName))]
  }
  if (kind.value === 'shader') {
    return list.sort((a, b) => Number(activeShader.value === b.fileName) - Number(activeShader.value === a.fileName) || a.fileName.localeCompare(b.fileName))
  }
  return list.sort((a, b) => a.fileName.localeCompare(b.fileName))
})
const visibleLocal = computed(() => {
  const text = query.value.trim().toLowerCase()
  if (!text) return orderedLocal.value
  return orderedLocal.value.filter(file => [file.fileName, file.name, descriptionOf(file)]
    .some(value => typeof value === 'string' && value.toLowerCase().includes(text)))
})

function resourceService() {
  return kind.value === 'shader' ? shaderService : kind.value === 'mod' ? modService : packService
}
function errorText(value: unknown) {
  return value instanceof Error ? value.message : String(value)
}
function formatSize(value?: number) {
  if (!value) return '大小未知'
  return value > 1048576 ? `${(value / 1048576).toFixed(1)} MB` : `${Math.ceil(value / 1024)} KB`
}
function descriptionOf(file: any) {
  const description = file.metadata?.resourcepack?.description
  return typeof description === 'string' ? description : ''
}
function sourceOf(file: any) {
  return getPackSourceLabel(file)
}
function modEnabled(file: any) {
  return !file.path.endsWith('.disabled')
}
function isEnabled(file: any) {
  if (kind.value === 'resourcepack') return isPackEnabled(resourcePacksRaw.value, file.fileName)
  if (kind.value === 'shader') return !!activeShader.value && activeShader.value === file.fileName
  return modEnabled(file)
}
function priorityIndexOf(file: any) {
  return knownPackIds.value.indexOf(resourcePackId(file.fileName))
}
function compatibilityOf(file: any) {
  if (kind.value === 'resourcepack') return checkResourcePackCompatibility(file, currentRuntime.value.minecraft)
  if (kind.value === 'shader') return shaderCompatibility.value
  return { status: 'unknown' as const, message: '模组兼容性请在模组页检查。' }
}
function compatClass(file: any) {
  const status = compatibilityOf(file).status
  return status === 'compatible' ? 'success' : status === 'incompatible' ? 'warning' : 'plain'
}
function compatLabel(file: any) {
  const status = compatibilityOf(file).status
  return status === 'compatible' ? '兼容' : status === 'incompatible' ? '可能不兼容' : '未知'
}
function updateFor(file: any) {
  return updates.value[file.path]
}

async function run(action: () => Promise<unknown>) {
  if (busy.value || !instancePath.value) return
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    await action()
  } catch (e) {
    error.value = errorText(e)
  } finally {
    busy.value = false
  }
}

async function ensureStopped() {
  const processes = await launchService.getGameProcesses()
  if (processes.some(process => process.options.gameDirectory === instancePath.value)) {
    throw new Error('游戏仍在运行，请保存并退出后再修改资源包或光影。')
  }
}

async function refreshLocal() {
  const path = instancePath.value
  const tab = kind.value
  const runtime = currentRuntime.value
  if (!path) return
  const service = resourceService()
  await reader.read(async () => {
    const state = await service.watch(path)
    const files = [...(state.files ?? [])]
    if (tab === 'resourcepack') {
      const options = await optionsService.getGameOptions(path)
      return { files, packs: Array.isArray(options.resourcePacks) ? [...options.resourcePacks] : [] }
    }
    if (tab === 'shader') {
      const modsState = await modService.watch(path)
      const mods = [...(modsState.files ?? [])].map(({ path, metadata }) => ({
        path,
        metadata: { fabric: metadata.fabric, forge: metadata.forge, neoforge: metadata.neoforge },
      }))
      const detection = detectShaderBackend(
        runtime,
        mods.map(mod => ({ enabled: !mod.path.endsWith('.disabled'), metadata: mod.metadata })),
      )
      const active = detection.backend === 'none' ? '' : await readActiveShader(detection.backend, path)
      return { files, mods, detection, active }
    }
    return { files }
  }, (snapshot) => {
    local.value = snapshot.files
    resourcePacksRaw.value = snapshot.packs ?? []
    shaderMods.value = snapshot.mods ?? []
    shaderBackend.value = snapshot.detection?.backend ?? 'none'
    shaderBackendMessage.value = snapshot.detection?.message ?? ''
    activeShader.value = snapshot.active ?? ''
  })
}

function refreshQuietly() {
  void refreshLocal().catch((e) => {
    error.value = errorText(e)
  })
}

function normalizeShaderPack(value: string | undefined) {
  // OptiFine and Iris both use an "off" sentinel; never present it as enabled.
  return !value || /^off$/i.test(value) ? '' : value
}

async function readActiveShader(backend: ShaderBackend, path = instancePath.value) {
  if (backend === 'optifine') {
    return normalizeShaderPack((await optionsService.getShaderOptions(path)).shaderPack)
  }
  if (backend === 'iris') {
    const options = await optionsService.getIrisShaderOptions(path)
    return options.enableShaders === 'false' ? '' : normalizeShaderPack(options.shaderPack)
  }
  if (backend === 'oculus') {
    const options = await optionsService.getOculusShaderOptions(path)
    return options.enableShaders === 'false' ? '' : normalizeShaderPack(options.shaderPack)
  }
  return ''
}

async function importFiles() {
  const result = await windowController.showOpenDialog({
    title: kind.value === 'shader' ? '导入本地光影包' : '导入本地资源包',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'ZIP 文件', extensions: ['zip'] }],
  })
  if (result.canceled) return
  await ensureStopped()
  const installed = await resourceService().install({ path: instancePath.value, files: result.filePaths })
  await refreshLocal()
  message.value = `已导入 ${installed.length} 个文件。${
    kind.value === 'resourcepack' ? '资源包默认未启用，可在列表中启用并调整优先级。' : '光影包需要实例已安装 OptiFine、Iris 或 Oculus 才能切换。'
  }`
}

async function writeResourcePacks(next: string[]) {
  await optionsService.editGameSetting({ instancePath: instancePath.value, resourcePacks: next })
  const verified = await optionsService.getGameOptions(instancePath.value)
  resourcePacksRaw.value = Array.isArray(verified.resourcePacks) ? [...verified.resourcePacks] : []
}

async function setPackEnabledAction(file: any, enabled: boolean) {
  await ensureStopped()
  const current = await optionsService.getGameOptions(instancePath.value)
  const raw = Array.isArray(current.resourcePacks) ? [...current.resourcePacks] : []
  await writeResourcePacks(setPackEnabled(raw, file.fileName, enabled))
  if (isPackEnabled(resourcePacksRaw.value, file.fileName) !== enabled) {
    throw new Error('options.txt 写入后状态未生效，请检查文件是否被其他程序占用。')
  }
  message.value = enabled ? `已启用 ${file.fileName}，位于优先级顶部。` : `已禁用 ${file.fileName}。`
}

async function movePack(file: any, direction: -1 | 1) {
  await ensureStopped()
  const current = await optionsService.getGameOptions(instancePath.value)
  const raw = Array.isArray(current.resourcePacks) ? [...current.resourcePacks] : []
  const knownIds = new Set(local.value.map(item => resourcePackId(item.fileName)))
  const next = movePackPriority(raw, file.fileName, direction, knownIds)
  if (JSON.stringify(next) === JSON.stringify(raw)) return
  await writeResourcePacks(next)
  if (JSON.stringify(resourcePacksRaw.value) !== JSON.stringify(next)) {
    throw new Error('优先级写入后顺序不一致，请刷新后重试或检查 options.txt。')
  }
  message.value = `已调整 ${file.fileName} 的优先级。`
}

/** Back up the active shader config so a failed write can be rolled back. */
interface ShaderConfigBackup {
  text?: string
  options?: { shaderPack: string; [key: string]: string }
}
async function backupShaderConfig(backend: ShaderBackend): Promise<ShaderConfigBackup> {
  if (backend === 'optifine') {
    return { options: { ...(await optionsService.getShaderOptions(instancePath.value)) } }
  }
  const name = backend === 'iris' ? 'iris.properties' : 'oculus.properties'
  const text = await optionsService.getInstanceConfig(instancePath.value, name).catch(missingShaderConfig)
  return { text }
}
async function restoreShaderConfig(backend: ShaderBackend, backup: ShaderConfigBackup) {
  if (backend === 'optifine') {
    if (backup.options) await optionsService.editShaderOptions({ instancePath: instancePath.value, ...backup.options })
    return
  }
  const name = backend === 'iris' ? 'iris.properties' : 'oculus.properties'
  if (typeof backup.text === 'string') await optionsService.setInstanceConfig(instancePath.value, name, backup.text)
  else await optionsService.removeInstanceConfig(instancePath.value, name).catch(() => undefined)
}

async function writeShaderSelection(packName: string) {
  const backend = shaderBackend.value
  if (backend === 'none') {
    throw new Error('未检测到 OptiFine 或 Iris/Oculus，启动器不会自动切换光影，请在游戏内设置。')
  }
  const backup = await backupShaderConfig(backend)
  try {
    if (backend === 'optifine') {
      await optionsService.editShaderOptions({ instancePath: instancePath.value, shaderPack: packName })
    } else if (backend === 'iris') {
      await optionsService.editIrisShaderOptions({ instancePath: instancePath.value, shaderPack: packName })
    } else {
      await optionsService.editOculusShaderOptions({ instancePath: instancePath.value, shaderPack: packName })
    }
    const actual = await readActiveShader(backend)
    if (actual !== packName) throw new Error(`配置写入后读取到“${actual || '空'}”，未达到预期。`)
    activeShader.value = actual
  } catch (e) {
    await restoreShaderConfig(backend, backup).catch(() => undefined)
    throw new Error(`切换光影失败：${errorText(e)}。已尝试恢复原配置。`)
  }
}

async function selectShader(file: any) {
  await ensureStopped()
  await writeShaderSelection(file.fileName)
  message.value = `已启用光影 ${file.fileName}。`
}

async function clearShader() {
  await ensureStopped()
  await writeShaderSelection('')
  message.value = '已关闭当前光影。'
}

async function checkUpdates() {
  if (kind.value === 'mod') return
  await ensureStopped()
  const found: Record<string, PackVersionLike> = {}
  const failures: string[] = []
  let checked = 0
  for (const file of local.value) {
    const modrinth = file.metadata?.modrinth
    if (!modrinth) continue
    checked++
    try {
      const versions = await frees.getMarketVersions(kind.value as 'resourcepack' | 'shader', instancePath.value, modrinth.projectId)
      const result = checkPackUpdate(modrinth.versionId, versions as PackVersionLike[], true)
      if (result.status === 'update' && result.version) found[file.path] = result.version
      else if (result.status === 'not-found' || result.status === 'no-release') failures.push(`${file.fileName}：${result.message}`)
    } catch (e) {
      failures.push(`${file.fileName}：查询失败（${errorText(e)}）`)
    }
  }
  updates.value = found
  const count = Object.keys(found).length
  message.value = checked
    ? `已检查 ${checked} 个带 Modrinth 来源的文件，发现 ${count} 个更新。`
    : '没有带 Modrinth 来源的文件；本地导入的文件无法自动检查更新。'
  if (failures.length) error.value = `更新检查未全部成功：${failures.join('；')}`
}

async function installUpdate(file: any) {
  const version = updateFor(file)
  const modrinth = file.metadata?.modrinth
  if (!version || !modrinth || kind.value === 'mod') return
  const currentKind = kind.value
  await ensureStopped()
  const plan = await frees.getMarketInstallPlan(currentKind, instancePath.value, modrinth.projectId, { versionId: version.id })
  const newFileName = getInstalledFileName(plan.files, modrinth.projectId, version.id)
  if (!newFileName) throw new Error('安装计划没有可安装的文件，已停止更新。')
  const wasEnabled = currentKind === 'resourcepack'
    ? isPackEnabled(resourcePacksRaw.value, file.fileName)
    : activeShader.value === file.fileName
  const installed = await frees.installMarket(currentKind, instancePath.value, modrinth.projectId, { versionId: version.id })
  if (!installed.length) throw new Error('市场安装未返回文件，旧文件尚未删除。')
  await refreshLocal()
  if (!local.value.some(item => item.fileName === newFileName)) {
    throw new Error(`安装完成但本地列表中未找到 ${newFileName}，旧文件保留。`)
  }
  if (newFileName !== file.fileName) {
    if (currentKind === 'resourcepack' && wasEnabled) {
      const current = await optionsService.getGameOptions(instancePath.value)
      const raw = Array.isArray(current.resourcePacks) ? [...current.resourcePacks] : []
      await writeResourcePacks(replacePackInOptions(raw, file.fileName, newFileName))
      if (!isPackEnabled(resourcePacksRaw.value, newFileName)) {
        throw new Error('新资源包尚未启用，保留原文件。请刷新后检查配置。')
      }
    } else if (currentKind === 'shader' && wasEnabled) {
      await writeShaderSelection(newFileName)
    }
    await resourceService().uninstall({ path: instancePath.value, files: [file.path] })
  }
  const nextUpdates = { ...updates.value }
  delete nextUpdates[file.path]
  updates.value = nextUpdates
  await refreshLocal()
  message.value = `已更新 ${file.fileName} → ${newFileName}${newFileName !== file.fileName ? '，旧文件已删除' : ''}。`
}

async function remove(file: any) {
  if (!window.confirm(`删除 ${file.fileName}？此操作无法直接撤销。`)) return
  await ensureStopped()
  if (kind.value === 'resourcepack') {
    const current = await optionsService.getGameOptions(instancePath.value)
    const raw = Array.isArray(current.resourcePacks) ? [...current.resourcePacks] : []
    if (isPackEnabled(raw, file.fileName)) await writeResourcePacks(removePackFromOptions(raw, file.fileName))
  }
  if (kind.value === 'shader' && activeShader.value === file.fileName) {
    await writeShaderSelection('')
  }
  await resourceService().uninstall({ path: instancePath.value, files: [file.path] })
  const nextUpdates = { ...updates.value }
  delete nextUpdates[file.path]
  updates.value = nextUpdates
  await refreshLocal()
  message.value = `已删除 ${file.fileName}。`
}

watch([instancePath, kind], () => {
  reader.invalidate()
  local.value = []
  query.value = ''
  error.value = ''
  message.value = ''
  resourcePacksRaw.value = []
  shaderMods.value = []
  shaderBackend.value = 'none'
  shaderBackendMessage.value = ''
  activeShader.value = ''
  updates.value = {}
  refreshQuietly()
}, { immediate: true })
</script>

<style scoped>
.resource-layout { display: grid; grid-template-columns: minmax(0, 180px) minmax(0, 1fr); gap: 18px; }
.resource-side { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.resource-side .ui-note { width: 100%; }
.resource-tab { display: flex; align-items: center; gap: 9px; height: 36px; padding: 0 11px; border: 0; border-radius: var(--radius-md); background: transparent; color: var(--text-2); font-size: 12.5px; text-align: left; }
.resource-tab:hover { background: var(--bg-control); color: var(--text); }
.resource-tab.active { background: var(--brand-soft); color: var(--brand); }
.resource-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; margin: 18px 0 10px; }
.resource-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.resource-filters { display: flex; align-items: center; gap: 10px; margin: 0 0 12px; }
.resource-filters .ui-input { flex: 1; min-width: 180px; }
.resource-name { font-size: 13px; overflow-wrap: anywhere; }
.resource-file { margin: 4px 0 0; font-size: 11px; color: var(--text-3); overflow-wrap: anywhere; }
.resource-compat { min-width: 180px; }
.resource-compat .ui-note { margin-top: 4px; }
.resource-row-actions { display: flex; align-items: flex-start; justify-content: flex-end; flex-wrap: wrap; gap: 4px; min-width: 170px; }
@media (max-width: 820px) { .resource-layout { grid-template-columns: 1fr; } .resource-side { flex-direction: row; } }
</style>
