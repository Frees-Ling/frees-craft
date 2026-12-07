<template>
  <section>
    <div class="saves-toolbar">
      <input v-model="query" class="ui-input" aria-label="搜索本地世界" placeholder="搜索世界名称">
      <button class="ui-btn secondary" :disabled="busy" @click="run(() => savesService.showDirectory(instancePath))">打开存档目录</button>
      <button class="ui-btn secondary" :disabled="busy" @click="run(importWorld)">导入世界</button>
      <button class="ui-btn secondary" :disabled="busy" @click="run(backupInstance)">备份实例</button>
      <button class="ui-btn ghost" :disabled="isValidating" @click="revalidate()">刷新</button>
    </div>
    <p class="ui-note">这里管理本机单人存档。私人世界的权威存档和托管快照请在私人世界中管理。导入、导出与备份前请退出游戏；启动器不能检测从其他程序运行的游戏。</p>
    <p v-if="error || stateError" class="ui-compact-error" role="alert">{{ error || stateError?.message }}</p>
    <p v-if="message" class="ui-note" role="status">{{ message }}</p>
    <p v-if="isValidating" class="ui-muted" role="status">正在读取存档信息…</p>
    <div v-if="!isValidating && !worlds.length" class="ui-empty"><h3>{{ query ? '没有匹配的世界' : '还没有本地世界' }}</h3><p>在单人游戏中创建世界，或导入可信的世界 ZIP / 文件夹。</p></div>
    <div v-else class="save-list">
      <article v-for="world in worlds" :key="world.path" class="ui-card pad save-row">
        <img v-if="world.icon" class="save-icon" :src="world.icon" alt="" loading="lazy">
        <div class="save-info"><h3>{{ world.levelName || world.name }}</h3><p class="ui-muted">{{ world.gameVersion || '版本未知' }} · {{ mode(world.mode) }} · {{ played(world.lastPlayed) }}</p><p v-if="world.linkTo" class="ui-error">此世界使用链接目录；请在原始位置备份，不在这里导出。</p><p v-else-if="gameVersion && world.gameVersion && world.gameVersion !== gameVersion" class="ui-muted">此存档记录的版本与当前游戏不同。打开前先备份，避免版本升级影响存档。</p></div>
        <div class="save-actions"><button class="ui-btn secondary" :disabled="busy || !!world.linkTo" @click="run(() => exportWorld(world.name))">导出世界</button></div>
        <div class="save-datapacks">
          <button class="ui-btn ghost save-datapacks-toggle" :aria-expanded="isExpanded(world.path)" @click="toggleExpanded(world.path)">数据包<span v-if="datapacksOf(world.path).length">（{{ datapacksOf(world.path).length }}）</span> {{ isExpanded(world.path) ? '收起' : '展开' }}</button>
          <div v-if="isExpanded(world.path)" class="datapack-panel">
            <div class="datapack-toolbar"><button class="ui-btn secondary" :disabled="busy" @click="run(() => importDatapack(world))">导入数据包</button><button class="ui-btn ghost" :disabled="busy || datapacksLoading" @click="run(loadDatapacks)">刷新数据包</button></div>
            <p v-if="datapacksLoading" class="ui-muted" role="status">正在读取数据包…</p>
            <p v-else-if="datapacksError" class="ui-compact-error" role="alert">{{ datapacksError }}</p>
            <p v-else-if="!datapacksOf(world.path).length" class="ui-muted">此世界还没有数据包。</p>
            <div v-else class="datapack-list">
              <article v-for="dp in datapacksOf(world.path)" :key="dp.path" class="datapack-row">
                <img v-if="dp.icon" class="datapack-icon" :src="dp.icon" alt="" loading="lazy">
                <div v-else class="datapack-icon datapack-placeholder">D</div>
                <div class="datapack-info"><strong>{{ dp.name || dp.fileName }}</strong><p class="ui-muted">{{ dp.fileName }} · pack_format {{ dp.packFormat > 0 ? dp.packFormat : '未知' }}</p><p v-if="dp.description" class="ui-muted">{{ dp.description }}</p></div>
                <span class="ui-chip" :class="datapackEnabled(dp) === true ? 'success' : 'plain'">{{ datapackEnabled(dp) === true ? '已启用' : datapackEnabled(dp) === false ? '已禁用' : '状态未知' }}</span>
                <div class="datapack-actions"><button class="ui-btn ghost" :disabled="busy" @click="run(() => toggleDatapack(world, dp, datapackEnabled(dp) !== true))">{{ datapackEnabled(dp) === true ? '禁用' : '启用' }}</button><button class="ui-btn ghost" :disabled="busy" @click="base.showItemInDirectory(dp.path)">显示位置</button><button class="ui-btn danger" :disabled="busy" @click="run(() => deleteDatapack(world, dp))">删除</button></div>
              </article>
            </div>
            <p v-if="!datapacksLoading && datapacksOf(world.path).length && !datapackStateKnown(world.path)" class="ui-note">无法读取该世界的 level.dat，启用状态未知，不会伪造状态。真实错误：{{ enabledBySave[world.path]?.error || '未知错误' }}。退出游戏并刷新后重试。</p>
          </div>
        </div>
      </article>
    </div>
    <p v-if="backupProgress" class="ui-muted" role="status">{{ backupProgress.message }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { BackupServiceKey, BaseServiceKey, InstanceSavesServiceKey, LaunchServiceKey, Saves, type BackupProgress, type InstanceDatapack, type InstanceSave, type SaveDatapackEnabledStatus } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'

const props = defineProps<{ instancePath: string; gameVersion?: string }>()
const savesService = useService(InstanceSavesServiceKey)
const launchService = useService(LaunchServiceKey)
const backupService = useService(BackupServiceKey)
const base = useService(BaseServiceKey)
const { state, error: stateError, isValidating, revalidate } = useState(() => savesService.watch(props.instancePath), Saves)
const query = ref(''), error = ref(''), message = ref(''), busy = ref(false)
const backupProgress = ref<BackupProgress>()
const worlds = computed(() => [...(state.value?.saves ?? [])].filter(world => `${world.levelName} ${world.name}`.toLowerCase().includes(query.value.trim().toLowerCase())).sort((a, b) => b.lastPlayed - a.lastPlayed))
const datapacks = ref<InstanceDatapack[]>([]), datapacksLoading = ref(false), datapacksError = ref(''), expandedWorlds = ref<string[]>([])
const enabledBySave = ref<Record<string, SaveDatapackEnabledStatus>>({})
const datapacksOf = (savePath: string) => datapacks.value.filter(dp => dp.savePath === savePath)
const datapackEnabled = (dp: InstanceDatapack) => {
  const status = enabledBySave.value[dp.savePath]
  return status?.known ? status.enabled[dp.fileName] : undefined
}
const datapackStateKnown = (savePath: string) => enabledBySave.value[savePath]?.known === true
const isExpanded = (savePath: string) => expandedWorlds.value.includes(savePath)
const played = (value: number) => value ? new Date(value).toLocaleString('zh-CN') : '游玩时间未知'
const mode = (value: number) => ['生存', '创造', '冒险', '旁观'][value] || '模式未知'
const onBackup = (progress: BackupProgress) => { if (busy.value) backupProgress.value = progress }
backupService.on('backup-progress', onBackup)
onUnmounted(() => backupService.removeListener('backup-progress', onBackup))
watch(state, () => { void loadDatapacks() }, { immediate: true })
function toggleExpanded(savePath: string) {
  expandedWorlds.value = isExpanded(savePath) ? expandedWorlds.value.filter(path => path !== savePath) : [...expandedWorlds.value, savePath]
}
let datapackLoadId = 0
async function loadDatapacks() {
  const loadId = ++datapackLoadId
  datapacksLoading.value = true; datapacksError.value = ''
  try {
    const list = await savesService.getInstanceSaveDatapacks(props.instancePath)
    const savePaths = [...new Set(list.map(dp => dp.savePath))]
    const statuses = await Promise.all(savePaths.map(async savePath => [savePath, await savesService.getSaveDatapackEnabled(savePath)] as const))
    if (loadId !== datapackLoadId) return
    datapacks.value = list
    enabledBySave.value = Object.fromEntries(statuses)
  } catch (e) {
    if (loadId === datapackLoadId) datapacksError.value = e instanceof Error ? e.message : String(e)
  } finally {
    if (loadId === datapackLoadId) datapacksLoading.value = false
  }
}
async function run(action: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true; error.value = ''; message.value = ''; backupProgress.value = undefined
  try { await action() } catch (e) { error.value = e instanceof Error ? e.message : String(e) }
  finally { busy.value = false }
}
async function ensureStopped() {
  const processes = await launchService.getGameProcesses()
  if (processes.some(process => process.options.gameDirectory === props.instancePath)) throw new Error('游戏仍在运行，请保存并退出后再操作存档或数据包。')
}
async function importDatapack(world: InstanceSave) {
  const result = await windowController.showOpenDialog({ title: '选择数据包 ZIP 或文件夹', properties: ['openFile', 'openDirectory'], filters: [{ name: '数据包', extensions: ['zip'] }] })
  if (result.canceled || !result.filePaths[0]) return
  await ensureStopped()
  await savesService.importDatapack({ savePath: world.path, path: result.filePaths[0] })
  await loadDatapacks()
  message.value = `已导入数据包到“${world.levelName || world.name}”；启用状态以世界 level.dat 为准。`
}
async function toggleDatapack(world: InstanceSave, dp: InstanceDatapack, enabled: boolean) {
  await ensureStopped()
  await savesService.setDatapackEnabled({ savePath: world.path, fileName: dp.fileName, enabled })
  await loadDatapacks()
  message.value = `${enabled ? '已启用' : '已禁用'}数据包“${dp.name || dp.fileName}”；修改前的 level.dat 已自动备份。`
}
async function deleteDatapack(world: InstanceSave, dp: InstanceDatapack) {
  const name = dp.name || dp.fileName
  if (!window.confirm(`删除数据包“${name}”？文件将从世界目录中移除，此操作无法直接撤销。`)) return
  await ensureStopped()
  await savesService.deleteDatapack({ savePath: world.path, fileName: dp.fileName })
  await loadDatapacks()
  message.value = `已删除数据包“${name}”。`
}
async function importWorld() {
  const result = await windowController.showOpenDialog({ title: '选择世界 ZIP 或存档文件夹', properties: ['openFile', 'openDirectory'], filters: [{ name: '世界存档', extensions: ['zip'] }] })
  if (result.canceled || !result.filePaths[0]) return
  await ensureStopped()
  await savesService.importSave({ instancePath: props.instancePath, path: result.filePaths[0] })
  message.value = '世界已导入；同名目录由导入器自动区分。'; await revalidate()
}
async function exportWorld(saveName: string) {
  const result = await windowController.showSaveDialog({ title: '导出本地世界（请选择新文件名）', defaultPath: `${saveName}.zip`, filters: [{ name: 'ZIP 世界存档', extensions: ['zip'] }] })
  if (result.canceled || !result.filePath) return
  await ensureStopped()
  await savesService.exportSave({ instancePath: props.instancePath, saveName, destination: result.filePath, zip: true })
  message.value = `世界已导出：${result.filePath}`
}
async function backupInstance() {
  const result = await windowController.showSaveDialog({ title: '创建本地实例备份', defaultPath: `frees-instance-${new Date().toISOString().replace(/[:.]/g, '-')}.zip`, filters: [{ name: 'ZIP 备份', extensions: ['zip'] }] })
  if (result.canceled || !result.filePath) return
  await ensureStopped()
  if (!window.confirm('确认当前实例及关联世界已在所有程序中停止？备份包含存档和实例配置，排除模组、资源包和光影文件。')) return
  const path = await backupService.createBackup({ destinationPath: result.filePath, includeSettings: false, includeCollections: false, includeThemes: false, instances: [{ instancePath: props.instancePath, includeSaves: true, includeConfigs: true, includeMods: false, includeResourcePacks: false, includeShaderPacks: false }] })
  message.value = `实例备份已创建：${path}`
}
</script>

<style scoped>
.saves-toolbar { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.saves-toolbar .ui-input { flex: 1; min-width: 180px; }
.save-list { display: flex; flex-direction: column; gap: 10px; }
.save-row { display: flex; align-items: center; gap: 14px; }
.save-icon { width: 64px; height: 64px; border-radius: var(--radius-md); flex: none; }
.save-info { min-width: 0; flex: 1; }
.save-info h3 { margin: 0; font-size: 15px; overflow-wrap: anywhere; }
.save-info p { margin: 6px 0 0; font-size: 12px; }
.save-actions { display: flex; gap: 8px; }
.save-datapacks { flex-basis: 100%; min-width: 0; border-top: 1px solid var(--border-soft); padding-top: 8px; }
.save-datapacks-toggle { padding-left: 0; }
.datapack-panel { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
.datapack-toolbar { display: flex; flex-wrap: wrap; gap: 8px; }
.datapack-list { display: flex; flex-direction: column; gap: 8px; }
.datapack-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid var(--border-soft); border-radius: var(--radius-md); }
.datapack-icon { width: 36px; height: 36px; border-radius: var(--radius-sm); flex: none; }
.datapack-placeholder { display: grid; place-items: center; background: var(--surface-2, rgba(127, 127, 127, 0.15)); font-weight: 700; }
.datapack-info { flex: 1; min-width: 0; }
.datapack-info p { margin: 4px 0 0; font-size: 12px; overflow-wrap: anywhere; }
.datapack-actions { display: flex; flex-wrap: wrap; gap: 6px; }
@media (max-width: 760px) { .save-row { flex-wrap: wrap; } .save-actions { flex-basis: 100%; justify-content: flex-end; } .datapack-row { flex-wrap: wrap; } .datapack-actions { flex-basis: 100%; justify-content: flex-end; } }
</style>
