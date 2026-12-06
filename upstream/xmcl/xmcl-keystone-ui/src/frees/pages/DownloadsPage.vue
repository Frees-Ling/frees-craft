<template>
  <div>
    <div class="ui-page-head">
      <div>
        <h1>下载中心</h1>
        <p>安装、下载与校验会持续在后台运行，切换页面不会中断。</p>
      </div>
      <span class="ui-chip" :class="task ? (task.state === 'running' ? 'success' : task.state === 'failed' ? 'danger' : 'plain') : 'plain'">
        {{ task ? taskStateLabel : '空闲' }}
      </span>
    </div>

    <div v-if="task" class="ui-card pad">
      <div style="display: flex; align-items: flex-start; gap: 12px">
        <div class="task-mark"><FcIcon name="download" :size="20" /></div>
        <div style="flex: 1; min-width: 0">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
            <strong style="font-size: 14px">{{ taskTitle }}</strong>
            <span class="ui-chip" :class="task.state === 'running' ? 'success' : task.state === 'failed' ? 'danger' : 'plain'">{{ taskStateLabel }}</span>
          </div>
          <div v-if="task.total > 0" class="ui-progress" style="margin: 14px 0 8px">
            <span :style="{ width: `${percent}%` }" />
          </div>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 12px; color: var(--text-2)">
            <span v-if="task.total > 0">{{ formatBytes(task.progress ?? 0) }} / {{ formatBytes(task.total) }} · {{ percent.toFixed(1) }}%</span>
            <span v-else>进度不可用（任务未报告总量）</span>
            <span class="ui-dim">{{ task.type }}</span>
          </div>
          <p v-if="task.file" class="ui-mono ui-dim" style="margin: 10px 0 0; font-size: 10.5px; overflow-wrap: anywhere">{{ task.file }}</p>
          <p v-if="task.error" class="ui-error" style="margin: 10px 0 0">{{ task.error }}</p>
        </div>
      </div>
    </div>

    <div v-else class="ui-empty">
      <div class="ui-fatal-mark" style="background: var(--brand-soft); color: var(--brand)"><FcIcon name="download" :size="24" /></div>
      <h3>当前没有运行中的任务</h3>
      <p>安装游戏、下载模组、同步整合包或准备服务端时，任务会出现在这里。</p>
    </div>

    <div class="ui-section"><h2>任务说明</h2></div>
    <div class="ui-card pad" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px">
      <div>
        <strong style="font-size: 13px">后台持续运行</strong>
        <p class="ui-dim" style="margin: 4px 0 0; font-size: 12px; line-height: 1.6">任务由启动器底层任务系统管理，不依赖当前页面。</p>
      </div>
      <div>
        <strong style="font-size: 13px">真实进度</strong>
        <p class="ui-dim" style="margin: 4px 0 0; font-size: 12px; line-height: 1.6">只显示底层报告的数据；没有总量时不伪造百分比。</p>
      </div>
      <div>
        <strong style="font-size: 13px">校验优先</strong>
        <p class="ui-dim" style="margin: 4px 0 0; font-size: 12px; line-height: 1.6">已通过校验的文件会被复用，不重复下载。</p>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { FreesCraftServiceKey, type FreesCraftTaskSummary } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import FcIcon from '@/components/frees-craft/FcIcon.vue'

const service = useService(FreesCraftServiceKey)
const task = ref<FreesCraftTaskSummary | null>(null)
let timer: ReturnType<typeof setInterval> | undefined

const percent = computed(() => {
  if (!task.value?.total) return 0
  return Math.min(100, ((task.value.progress ?? 0) / task.value.total) * 100)
})
const taskStateLabel = computed(() => ({
  running: '进行中',
  cancelled: '已取消',
  succeeded: '已完成',
  failed: '失败',
}[task.value?.state ?? ''] ?? task.value?.state ?? '空闲'))
const taskTitle = computed(() => ({
  installVersion: '正在安装游戏文件',
  installAssets: '正在下载游戏资源',
  installLibraries: '正在下载依赖库',
  installJava: '正在安装 Java',
  installFabric: '正在安装 Fabric',
  installForge: '正在安装 Forge',
  installNeoForged: '正在安装 NeoForge',
  installModpack: '正在导入整合包',
}[task.value?.type ?? ''] ?? '正在处理任务'))

const formatBytes = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let index = 0
  let n = value
  while (n >= 1024 && index < units.length - 1) { n /= 1024; index++ }
  return `${n.toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}
async function poll() {
  try {
    task.value = await service.getActiveTask()
  } catch {
    task.value = null
  }
}
onMounted(() => { void poll(); timer = setInterval(poll, 1200) })
onUnmounted(() => { if (timer) clearInterval(timer) })
</script>

<style scoped>
.task-mark { width: 42px; height: 42px; flex: none; display: grid; place-items: center; border-radius: 10px; background: var(--brand-soft); color: var(--brand); }
</style>
