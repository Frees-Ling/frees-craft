<template>
  <div>
    <div class="ui-page-head">
      <div><h1>下载中心</h1><p>任务在后台持续运行；记录保留至本次启动器退出。</p></div>
      <span class="ui-chip" :class="running.length ? 'success' : 'plain'">{{ running.length }} 个进行中</span>
    </div>
    <div class="task-toolbar">
      <div class="ui-tabs">
        <button v-for="option in filters" :key="option.value" :class="{ active: filter === option.value }" @click="filter = option.value">{{ option.label }}</button>
      </div>
      <button class="ui-btn secondary" @click="act(center.refresh)">刷新</button>
      <button class="ui-btn ghost" :disabled="!tasks.some(t => t.state !== TaskState.Running)" @click="act(center.clear)">清除已结束记录</button>
    </div>
    <p v-if="error || operationError" class="ui-error" role="alert">{{ error || operationError }}</p>
    <p v-if="loading" class="ui-dim" role="status">正在读取任务记录…</p>
    <div v-else-if="!visible.length" class="ui-empty">
      <FcIcon name="download" :size="28" /><h3>这里还没有任务</h3>
      <p>安装游戏、Java、模组或整合包后，可以在这里查看下载与校验状态。</p>
    </div>
    <div v-for="task in visible" :key="task.id" class="ui-card pad task-row">
      <div class="task-heading">
        <strong>{{ title(task) }}</strong>
        <span class="ui-chip" :class="task.state === TaskState.Failed ? 'danger' : task.state === TaskState.Running ? 'success' : 'plain'">{{ states[task.state] }}</span>
        <button v-if="task.state === TaskState.Running" class="ui-btn ghost" :disabled="cancelling.has(task.id)" @click="cancel(task.id)">{{ cancelling.has(task.id) ? '正在取消…' : '取消' }}</button>
      </div>
      <div v-if="taskProgress(task.progress).percent !== undefined" class="ui-progress task-bar" role="progressbar" :aria-valuenow="taskProgress(task.progress).percent" aria-valuemin="0" aria-valuemax="100" :aria-label="title(task)">
        <span :style="{ width: `${taskProgress(task.progress).percent}%` }" />
      </div>
      <p class="task-detail">
        <template v-if="task.progress && taskProgress(task.progress).percent !== undefined">
          <span v-if="taskProgress(task.progress).bytes">{{ bytes(task.progress.progress) }} / {{ bytes(task.progress.total) }}</span>
          <span v-else>{{ task.progress.progress }} / {{ task.progress.total }}</span>
          <span>{{ taskProgress(task.progress).percent?.toFixed(1) }}%</span>
        </template>
        <span v-else-if="task.state === TaskState.Running">正在处理，暂未报告总量</span>
        <span v-if="taskProgress(task.progress).speed">{{ bytes(taskProgress(task.progress).speed!) }}/s</span>
        <span v-if="taskProgress(task.progress).seconds !== undefined">预计剩余 {{ duration(taskProgress(task.progress).seconds!) }}</span>
      </p>
      <p v-if="task.progress && 'url' in task.progress" class="task-source ui-dim">{{ safeTaskSource(task.progress.url) }}</p>
      <p v-if="task.error" class="ui-error" role="alert">{{ safeTaskError(task.error) }}</p>
      <p v-if="task.state === TaskState.Failed || task.state === TaskState.Cancelled" class="ui-dim task-detail">请返回原操作页面重试。已校验的缓存文件会由安装服务复用。</p>
    </div>
    <p class="ui-dim task-note">当前任务接口支持取消，不支持通用暂停或恢复；进度与速度仅在底层报告时显示。</p>
  </div>
</template>

<script lang="ts" setup>
import { computed, inject, ref } from 'vue'
import { TaskState, type Tasks } from '@xmcl/runtime-api'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import { kDownloadCenter } from '../composables/downloadCenter'
import { safeTaskError, safeTaskSource, taskProgress } from '../composables/taskPresentation'

const center = inject(kDownloadCenter)!
const { tasks, running, error, loading } = center
const operationError = ref('')
const cancelling = ref(new Set<string>())
const filter = ref('all')
const filters = [{ value: 'all', label: '全部' }, { value: 'running', label: '进行中' }, { value: 'finished', label: '已结束' }, { value: 'failed', label: '失败' }]
const states = { [TaskState.Running]: '进行中', [TaskState.Succeed]: '已完成', [TaskState.Failed]: '失败', [TaskState.Cancelled]: '已取消' }
const visible = computed(() => tasks.value.filter(task => filter.value === 'all' || (filter.value === 'running' ? task.state === TaskState.Running : filter.value === 'failed' ? task.state === TaskState.Failed : task.state !== TaskState.Running)))
const names: Record<string, string> = { installVersion: '游戏文件', installAssets: '游戏资源', installLibraries: '依赖库', installJre: 'Java 安装', installFabric: 'Fabric', installForge: 'Forge', installNeoForge: 'NeoForge', installQuilt: 'Quilt', installOptifine: 'OptiFine', installInstance: '整合包安装', installModrinthFile: 'Modrinth 下载', installCurseforgeFile: 'CurseForge 下载', exportModpack: '整合包导出', duplicateInstance: '复制实例', downloaUpdate: '软件更新' }
function title(task: Tasks) { return names[task.type] ?? '后台任务' }
function bytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const index = Math.min(3, Math.floor(Math.log(value) / Math.log(1024)))
  return `${(value / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`
}
function duration(seconds: number) { return seconds >= 60 ? `${Math.ceil(seconds / 60)} 分钟` : `${Math.ceil(seconds)} 秒` }
async function act(action: () => Promise<unknown>) {
  operationError.value = ''
  try { await action() } catch { operationError.value = '操作失败，请重试。' }
}
async function cancel(id: string) {
  cancelling.value = new Set([...cancelling.value, id])
  await act(() => center.cancel(id))
  cancelling.value = new Set([...cancelling.value].filter(value => value !== id))
}
</script>

<style scoped>
.task-toolbar, .task-heading, .task-detail { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.task-toolbar { margin-bottom: 18px; }
.task-toolbar .ui-tabs { margin-right: auto; }
.task-row { margin-bottom: 12px; }
.task-heading strong { margin-right: auto; }
.task-bar { margin-top: 14px; }
.task-detail { font-size: 12px; color: var(--text-2); margin: 10px 0 0; }
.task-source { overflow-wrap: anywhere; font-size: 11px; margin: 8px 0 0; }
.task-note { font-size: 12px; margin-top: 20px; }
</style>
