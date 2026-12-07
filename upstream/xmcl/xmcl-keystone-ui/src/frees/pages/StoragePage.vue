<template>
  <div>
    <div class="ui-page-head">
      <div>
        <h1>备份与存储</h1>
        <p>自动备份、手动恢复与真实磁盘占用清理。权威数据与用户存档不参与缓存清理。</p>
      </div>
      <div class="ui-page-actions">
        <button class="ui-btn secondary" :disabled="usageBusy" @click="loadUsage">{{ usageBusy ? '统计中…' : '重新统计' }}</button>
      </div>
    </div>

    <p v-if="message" class="ui-note info">{{ message }}</p>
    <p v-if="error || operationError" class="ui-error" role="alert">{{ error || operationError }}</p>

    <section class="ui-card pad storage-section">
      <div class="storage-head">
        <div>
          <h2>自动备份</h2>
          <p class="ui-dim">应用运行期间按间隔执行；应用完全退出后不会假装继续备份。备份文件可在下方恢复或删除。</p>
        </div>
        <span class="ui-chip" :class="config?.enabled ? 'success' : 'plain'">{{ config?.enabled ? '已启用' : '未启用' }}</span>
      </div>
      <div v-if="config" class="settings-grid">
        <label class="storage-check"><input v-model="config.enabled" type="checkbox">启用自动备份</label>
        <label class="storage-field">间隔（分钟）
          <input v-model.number="config.intervalMinutes" class="ui-input" type="number" min="5" step="5">
        </label>
        <label class="storage-field">保留数量
          <input v-model.number="config.maxBackups" class="ui-input" type="number" min="1" step="1">
        </label>
        <label class="storage-field">保留天数（0 不限）
          <input v-model.number="config.maxAgeDays" class="ui-input" type="number" min="0" step="1">
        </label>
        <label class="storage-field">容量上限（MB，0 不限）
          <input v-model.number="maxSizeMb" class="ui-input" type="number" min="0" step="100">
        </label>
        <div class="storage-field">
          <span>备份目标</span>
          <div class="storage-inline">
            <input :value="config.destinationDir" class="ui-input" readonly>
            <button class="ui-btn secondary" type="button" @click="chooseBackupDir">选择</button>
          </div>
        </div>
      </div>
      <div v-if="config" class="settings-grid">
        <label class="storage-check"><input v-model="config.includeSaves" type="checkbox">存档</label>
        <label class="storage-check"><input v-model="config.includeConfigs" type="checkbox">配置</label>
        <label class="storage-check"><input v-model="config.includeMods" type="checkbox">模组文件</label>
        <label class="storage-check"><input v-model="config.modListOnly" type="checkbox">仅记录模组清单</label>
        <label class="storage-check"><input v-model="config.includeResourcePacks" type="checkbox">资源包</label>
        <label class="storage-check"><input v-model="config.includeShaderPacks" type="checkbox">光影</label>
        <label class="storage-check"><input v-model="config.includeSettings" type="checkbox">启动器设置</label>
      </div>
      <div v-if="config" class="storage-instances">
        <div class="storage-inline">
          <strong>备份的实例</strong>
          <span class="ui-dim">{{ backupInstancePaths.length }} / {{ instances.length }}</span>
          <button class="ui-btn ghost" type="button" @click="selectAllInstances">全选</button>
          <button class="ui-btn ghost" type="button" @click="backupInstancePaths = []">全不选</button>
        </div>
        <div class="storage-check-list">
          <label v-for="instance in instances" :key="instance.path" class="storage-check">
            <input v-model="backupInstancePaths" type="checkbox" :value="instance.path">{{ instance.name || instance.path }}
          </label>
          <span v-if="!instances.length" class="ui-dim">当前没有可备份的实例。</span>
        </div>
      </div>
      <p v-if="config?.lastError" class="ui-error">上次自动备份失败：{{ config.lastError }}</p>
      <p v-else-if="config?.lastBackupAt" class="ui-dim" style="font-size: 12px">上次自动备份：{{ formatTime(config.lastBackupAt) }}</p>
      <div class="storage-actions">
        <button class="ui-btn primary" :disabled="backupBusy" @click="saveConfig">{{ backupBusy ? '保存中…' : '保存设置' }}</button>
        <button class="ui-btn secondary" :disabled="backupBusy" @click="runBackupNow">{{ backupBusy ? '执行中…' : '立即备份' }}</button>
      </div>
    </section>

    <section class="ui-card pad storage-section">
      <div class="storage-head">
        <div>
          <h2>备份文件</h2>
          <p class="ui-dim">恢复会经过备份事务与回滚保护；恢复前请退出游戏。</p>
        </div>
        <button class="ui-btn secondary" :disabled="backupBusy" @click="loadBackups">刷新列表</button>
      </div>
      <div v-if="!backups.length" class="ui-empty" style="padding: 20px 0">
        <FcIcon name="archive" :size="24" /><h3>还没有备份</h3><p>可以立即备份，或启用自动备份。</p>
      </div>
      <div v-for="backup in backups" :key="backup.filePath" class="backup-row">
        <div class="ui-grow" style="min-width: 0">
          <strong class="storage-name">{{ backup.fileName }}</strong>
          <span class="ui-dim" style="font-size: 11.5px">{{ formatTime(backup.createdAt) }} · {{ formatBytes(backup.sizeBytes) }}</span>
        </div>
        <button class="ui-btn secondary" :disabled="backupBusy" @click="openRestore(backup)">恢复</button>
        <button class="ui-btn danger" :disabled="backupBusy" @click="removeBackup(backup)">删除</button>
      </div>
    </section>

    <section class="ui-card pad storage-section">
      <div class="storage-head">
        <div>
          <h2>磁盘占用</h2>
          <p class="ui-dim">总占用 {{ formatBytes(usage?.totalBytes ?? 0) }}，可安全释放约 {{ formatBytes(usage?.cleanableBytes ?? 0) }}。统计依据真实目录。</p>
        </div>
        <span v-if="usageBusy" class="ui-dim">正在统计…</span>
      </div>
      <div class="storage-categories">
        <article v-for="category in usage?.categories ?? []" :key="category.id + category.path" class="storage-category" :class="{ selected: selectedStores.includes(category.id) }">
          <label v-if="category.cleanableBytes > 0" class="storage-check">
            <input v-model="selectedStores" type="checkbox" :value="category.id">
          </label>
          <div class="ui-grow" style="min-width: 0">
            <div class="storage-inline">
              <strong>{{ category.label }}</strong>
              <span class="ui-chip" :class="modeClass(category.mode)">{{ modeLabel(category.mode) }}</span>
              <span class="ui-dim">{{ formatBytes(category.bytes) }} · {{ category.files }} 个文件</span>
            </div>
            <p class="ui-dim storage-path">{{ category.path }}</p>
            <p class="ui-dim" style="font-size: 11.5px; margin: 4px 0 0">{{ category.description }}</p>
            <p v-if="category.cleanableBytes > 0" class="ui-note" style="font-size: 11.5px; margin-top: 4px">可释放 {{ formatBytes(category.cleanableBytes) }}</p>
          </div>
        </article>
      </div>
      <div class="storage-actions">
        <button class="ui-btn danger" :disabled="!selectedStores.length || cleanupBusy" @click="confirmCleanup = true">{{ cleanupBusy ? '清理中…' : '清理选中缓存' }}</button>
        <span class="ui-dim" style="font-size: 12px">权威数据、私人世界、存档、截图与用户模组不会出现在可清理项中。</span>
      </div>
    </section>

    <div v-if="confirmCleanup" class="ui-overlay" @click.self="confirmCleanup = false">
      <div class="ui-dialog" role="dialog" aria-modal="true">
        <div class="ui-dialog-head">
          <div><h2>确认清理缓存</h2><p>将释放约 {{ formatBytes(selectedCleanableBytes) }}。此操作不涉及存档、世界快照、设备身份或实例配置。</p></div>
        </div>
        <div class="ui-dialog-body">
          <ul class="storage-list"><li v-for="category in selectedCategories" :key="category.id">{{ category.label }}：{{ formatBytes(category.cleanableBytes) }}</li></ul>
        </div>
        <div class="ui-dialog-actions">
          <button class="ui-btn secondary" :disabled="cleanupBusy" @click="confirmCleanup = false">取消</button>
          <button class="ui-btn danger" :disabled="cleanupBusy" @click="runCleanup">{{ cleanupBusy ? '清理中…' : '确认清理' }}</button>
        </div>
      </div>
    </div>

    <div v-if="restoreTarget && restoreManifest" class="ui-overlay" @click.self="closeRestore">
      <div class="ui-dialog" role="dialog" aria-modal="true">
        <div class="ui-dialog-head">
          <div><h2>恢复备份</h2><p>{{ restoreTarget.fileName }} · 创建于 {{ formatTime(restoreManifest.createdAt) }}</p></div>
        </div>
        <div class="ui-dialog-body">
          <p class="ui-note">恢复期间会进入维护状态；失败时按事务回滚。若目标实例已存在，按下方策略处理。</p>
          <div class="ui-field">
            <label>冲突策略</label>
            <select v-model="restoreConflict" class="ui-select">
              <option value="rename">保留现有实例并恢复为副本</option>
              <option value="skip">跳过已存在的实例</option>
              <option value="overwrite">覆盖已存在的实例</option>
            </select>
          </div>
          <div v-if="restoreManifest.includes.instances.length" class="storage-check-list" style="margin-top: 10px">
            <strong style="font-size: 12px">选择实例</strong>
            <label v-for="item in restoreManifest.includes.instances" :key="item.folderName" class="storage-check">
              <input v-model="restoreInstances" type="checkbox" :value="item.folderName">{{ item.name }} · {{ item.mcVersion || '版本未知' }}
            </label>
          </div>
          <div class="storage-check-list" style="margin-top: 10px">
            <label class="storage-check"><input v-model="restoreSettings" type="checkbox" :disabled="!restoreManifest.includes.settings">启动器设置</label>
            <label class="storage-check"><input v-model="restoreThemes" type="checkbox" :disabled="!restoreManifest.includes.themes">主题与背景</label>
            <label class="storage-check"><input v-model="restoreCollections" type="checkbox" :disabled="!restoreManifest.includes.collections">收藏集合</label>
          </div>
          <p v-if="restoreError" class="ui-error">{{ restoreError }}</p>
        </div>
        <div class="ui-dialog-actions">
          <button class="ui-btn secondary" :disabled="backupBusy" @click="closeRestore">取消</button>
          <button class="ui-btn primary" :disabled="backupBusy || (!restoreInstances.length && !restoreSettings && !restoreThemes && !restoreCollections)" @click="runRestore">{{ backupBusy ? '恢复中…' : '开始恢复' }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import {
  BackupServiceKey,
  FreesCraftServiceKey,
  InstanceServiceKey,
  InstanceState,
  LaunchServiceKey,
  type AutoBackupConfig,
  type AutoBackupFileEntry,
  type BackupManifest,
  type FreesCraftStorageUsage,
} from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import FcIcon from '@/components/frees-craft/FcIcon.vue'

const frees = useService(FreesCraftServiceKey)
const backupsService = useService(BackupServiceKey)
const launchService = useService(LaunchServiceKey)
const instanceService = useService(InstanceServiceKey)
const { state } = useState(() => instanceService.getSharedInstancesState(), InstanceState)
const instances = computed(() => state.value?.instances ?? [])

const usage = ref<FreesCraftStorageUsage>()
const usageBusy = ref(false)
const cleanupBusy = ref(false)
const confirmCleanup = ref(false)
const selectedStores = ref<string[]>([])
const backupBusy = ref(false)
const config = ref<AutoBackupConfig>()
const backupInstancePaths = ref<string[]>([])
const maxSizeMb = ref(0)
const backups = ref<AutoBackupFileEntry[]>([])
const restoreTarget = ref<AutoBackupFileEntry>()
const restoreManifest = ref<BackupManifest>()
const restoreInstances = ref<string[]>([])
const restoreSettings = ref(false)
const restoreThemes = ref(false)
const restoreCollections = ref(false)
const restoreConflict = ref<'rename' | 'skip' | 'overwrite'>('rename')
const restoreError = ref('')
const message = ref('')
const error = ref('')
const operationError = ref('')

const selectedCategories = computed(() => (usage.value?.categories ?? []).filter(category => selectedStores.value.includes(category.id)))
const selectedCleanableBytes = computed(() => selectedCategories.value.reduce((sum, category) => sum + category.cleanableBytes, 0))

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)))
  return `${(value / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`
}
const formatTime = (value: number) => value ? new Date(value).toLocaleString('zh-CN') : '未知'
const modeLabels = { safe: '可清理', shared: '共享资源', user: '用户数据', authority: '权威数据', review: '需人工检查' }
const modeLabel = (mode: keyof typeof modeLabels) => modeLabels[mode]
const modeClass = (mode: string) => mode === 'safe' ? 'success' : mode === 'authority' ? 'danger' : 'plain'

async function loadUsage() {
  if (usageBusy.value) return
  usageBusy.value = true
  error.value = ''
  try {
    usage.value = await frees.getStorageUsage()
    selectedStores.value = selectedStores.value.filter(id => usage.value!.categories.some(category => category.id === id && category.cleanableBytes > 0))
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  } finally {
    usageBusy.value = false
  }
}

async function loadConfig() {
  try {
    config.value = await backupsService.getAutoBackupConfig()
    backupInstancePaths.value = [...config.value.instancePaths]
    maxSizeMb.value = Math.round(config.value.maxSizeBytes / 1024 / 1024)
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  }
}

async function loadBackups() {
  try {
    backups.value = await backupsService.listAutoBackups()
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  }
}

function selectAllInstances() {
  backupInstancePaths.value = instances.value.map(instance => instance.path)
}
watch(instances, (list) => {
  // A newly enabled config with no explicit selection would never run; seed all.
  if (config.value && !backupInstancePaths.value.length && list.length) backupInstancePaths.value = list.map(instance => instance.path)
})

async function chooseBackupDir() {
  const result = await windowController.showOpenDialog({ title: '选择自动备份目录', properties: ['openDirectory', 'createDirectory'] })
  if (result.canceled || !result.filePaths[0] || !config.value) return
  config.value.destinationDir = result.filePaths[0]
}

async function saveConfig() {
  if (!config.value || backupBusy.value) return
  backupBusy.value = true
  operationError.value = ''
  try {
    const saved = await backupsService.setAutoBackupConfig({
      enabled: config.value.enabled,
      intervalMinutes: config.value.intervalMinutes,
      maxBackups: config.value.maxBackups,
      maxAgeDays: config.value.maxAgeDays,
      maxSizeBytes: Math.max(0, Number(maxSizeMb.value) || 0) * 1024 * 1024,
      destinationDir: config.value.destinationDir,
      instancePaths: backupInstancePaths.value,
      includeSaves: config.value.includeSaves,
      includeConfigs: config.value.includeConfigs,
      includeMods: config.value.includeMods,
      modListOnly: config.value.modListOnly,
      includeResourcePacks: config.value.includeResourcePacks,
      includeShaderPacks: config.value.includeShaderPacks,
      includeSettings: config.value.includeSettings,
    })
    config.value = saved
    message.value = '自动备份设置已保存。'
    await loadBackups()
    await loadUsage()
  } catch (e: any) {
    operationError.value = e?.message ?? String(e)
  } finally {
    backupBusy.value = false
  }
}

async function runBackupNow() {
  if (backupBusy.value) return
  backupBusy.value = true
  operationError.value = ''
  try {
    if (!backupInstancePaths.value.length && !config.value?.includeSettings) {
      throw new Error('请至少选择一个实例，或启用启动器设置备份。')
    }
    // Persist the current selection first so the manual run matches the UI.
    await backupsService.setAutoBackupConfig({ instancePaths: backupInstancePaths.value })
    const path = await backupsService.runAutoBackupNow()
    message.value = path ? `备份已创建：${path}` : '没有可备份的内容或备份正在进行。'
    await loadConfig(); await loadBackups(); await loadUsage()
  } catch (e: any) {
    operationError.value = e?.message ?? String(e)
  } finally {
    backupBusy.value = false
  }
}

async function removeBackup(backup: AutoBackupFileEntry) {
  if (!window.confirm(`删除备份 ${backup.fileName}？此操作无法撤销。`)) return
  backupBusy.value = true
  operationError.value = ''
  try {
    await backupsService.deleteAutoBackup(backup.filePath)
    await loadBackups(); await loadUsage()
    message.value = '备份已删除。'
  } catch (e: any) {
    operationError.value = e?.message ?? String(e)
  } finally {
    backupBusy.value = false
  }
}

async function openRestore(backup: AutoBackupFileEntry) {
  backupBusy.value = true
  operationError.value = ''
  restoreError.value = ''
  try {
    const manifest = await backupsService.loadBackupManifest(backup.filePath)
    restoreTarget.value = backup
    restoreManifest.value = manifest
    restoreInstances.value = manifest.includes.instances.map(item => item.folderName)
    restoreSettings.value = false
    restoreThemes.value = false
    restoreCollections.value = false
    restoreConflict.value = 'rename'
  } catch (e: any) {
    operationError.value = e?.message ?? String(e)
  } finally {
    backupBusy.value = false
  }
}

function closeRestore() {
  restoreTarget.value = undefined
  restoreManifest.value = undefined
  restoreError.value = ''
}

async function runRestore() {
  if (!restoreTarget.value || backupBusy.value) return
  backupBusy.value = true
  restoreError.value = ''
  try {
    const processes = await launchService.getGameProcesses()
    if (processes.length) throw new Error('游戏仍在运行。请保存并退出后再恢复备份。')
    if (restoreConflict.value === 'overwrite' && !window.confirm('覆盖已存在的实例会替换其文件。确认继续？')) {
      backupBusy.value = false
      return
    }
    const result = await backupsService.restoreBackup({
      backupPath: restoreTarget.value.filePath,
      restoreSettings: restoreSettings.value,
      restoreCollections: restoreCollections.value,
      restoreThemes: restoreThemes.value,
      instances: restoreInstances.value,
      instanceConflictStrategy: restoreConflict.value,
    })
    closeRestore()
    message.value = `恢复完成：${result.restoredInstances.length} 个实例${result.restoredSettings ? '、启动器设置' : ''}${result.skippedInstances?.length ? `；跳过 ${result.skippedInstances.length} 个` : ''}。`
    await loadConfig(); await loadUsage()
  } catch (e: any) {
    restoreError.value = e?.message ?? String(e)
  } finally {
    backupBusy.value = false
  }
}

async function runCleanup() {
  if (cleanupBusy.value || !selectedStores.value.length) return
  cleanupBusy.value = true
  operationError.value = ''
  try {
    const result = await frees.cleanStorage(selectedStores.value)
    confirmCleanup.value = false
    selectedStores.value = []
    message.value = `已清理约 ${formatBytes(result.removedBytes)}，移除 ${result.removedFiles} 个文件${result.orphanVersions.length ? `；未使用版本：${result.orphanVersions.join('、')}` : ''}${result.skipped.length ? `；跳过：${result.skipped.join('、')}` : ''}。`
    await loadUsage()
  } catch (e: any) {
    const raw = e?.message ?? String(e)
    operationError.value = raw.includes('storage_cleanup_task_active')
      ? '有下载或安装任务正在运行，请等待结束后再清理。'
      : raw.includes('storage_cleanup_game_running')
        ? '游戏正在运行，请退出后再清理缓存。'
        : raw
  } finally {
    cleanupBusy.value = false
  }
}

const onAutoBackup = () => { void loadConfig(); void loadBackups() }
backupsService.on('auto-backup-status', onAutoBackup)
onUnmounted(() => backupsService.removeListener('auto-backup-status', onAutoBackup))

void loadUsage()
void loadConfig()
void loadBackups()
</script>

<style scoped>
.storage-section { margin-bottom: 16px; }
.storage-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.storage-head h2 { margin: 0 0 4px; font-size: 16px; }
.storage-head p { margin: 0; font-size: 12px; }
.settings-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px 16px; margin-bottom: 12px; }
.storage-field { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: var(--text-2); }
.storage-inline { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.storage-instances { border-top: 1px solid var(--border-soft); padding-top: 12px; margin-top: 4px; }
.storage-check-list { display: flex; flex-direction: column; gap: 6px; max-height: 180px; overflow: auto; padding: 8px 0; }
.storage-check { display: inline-flex; align-items: center; gap: 7px; font-size: 12.5px; color: var(--text-2); }
.storage-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 14px; }
.backup-row { display: flex; align-items: center; gap: 10px; padding: 10px 0; border-top: 1px solid var(--border-soft); }
.backup-row:first-of-type { border-top: 0; }
.storage-name { display: block; font-size: 13px; overflow-wrap: anywhere; }
.storage-categories { display: flex; flex-direction: column; gap: 8px; }
.storage-category { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border: 1px solid var(--border-soft); border-radius: var(--radius-md); }
.storage-category.selected { border-color: var(--brand); background: var(--brand-soft); }
.storage-path { font-size: 11px; overflow-wrap: anywhere; margin: 4px 0 0; }
.storage-list { margin: 0; padding-left: 18px; font-size: 12.5px; color: var(--text-2); }
</style>
