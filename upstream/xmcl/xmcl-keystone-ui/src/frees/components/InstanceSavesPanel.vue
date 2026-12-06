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
      </article>
    </div>
    <p v-if="backupProgress" class="ui-muted" role="status">{{ backupProgress.message }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { BackupServiceKey, InstanceSavesServiceKey, LaunchServiceKey, Saves, type BackupProgress } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'

const props = defineProps<{ instancePath: string; gameVersion?: string }>()
const savesService = useService(InstanceSavesServiceKey)
const launchService = useService(LaunchServiceKey)
const backupService = useService(BackupServiceKey)
const { state, error: stateError, isValidating, revalidate } = useState(() => savesService.watch(props.instancePath), Saves)
const query = ref(''), error = ref(''), message = ref(''), busy = ref(false)
const backupProgress = ref<BackupProgress>()
const worlds = computed(() => [...(state.value?.saves ?? [])].filter(world => `${world.levelName} ${world.name}`.toLowerCase().includes(query.value.trim().toLowerCase())).sort((a, b) => b.lastPlayed - a.lastPlayed))
const played = (value: number) => value ? new Date(value).toLocaleString('zh-CN') : '游玩时间未知'
const mode = (value: number) => ['生存', '创造', '冒险', '旁观'][value] || '模式未知'
const onBackup = (progress: BackupProgress) => { if (busy.value) backupProgress.value = progress }
backupService.on('backup-progress', onBackup)
onUnmounted(() => backupService.removeListener('backup-progress', onBackup))
async function run(action: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true; error.value = ''; message.value = ''; backupProgress.value = undefined
  try { await action() } catch (e) { error.value = e instanceof Error ? e.message : String(e) }
  finally { busy.value = false }
}
async function ensureStopped() {
  const processes = await launchService.getGameProcesses()
  if (processes.some(process => process.options.gameDirectory === props.instancePath)) throw new Error('游戏仍在运行，请保存并退出后再操作存档。')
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
@media (max-width: 760px) { .save-row { flex-wrap: wrap; } .save-actions { flex-basis: 100%; justify-content: flex-end; } }
</style>
