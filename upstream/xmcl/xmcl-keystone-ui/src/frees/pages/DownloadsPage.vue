<template>
  <div>
    <div class="fc-page-head">
      <div>
        <h1>下载中心</h1>
        <p>显示启动器底层任务系统中当前运行的任务；安装、下载与校验不会因切换页面而停止。</p>
      </div>
      <span class="fc-chip plain">{{ task ? taskStateLabel : '空闲' }}</span>
    </div>

    <div v-if="task" class="fc-card">
      <div class="fc-toolbar">
        <h2 class="fc-panel-title" style="margin: 0">{{ task.type }}</h2>
        <span class="fc-chip" :class="task.state === 'running' ? 'success' : task.state === 'failed' ? 'danger' : 'plain'">
          {{ taskStateLabel }}
        </span>
      </div>
      <div v-if="task.total > 0" class="fc-progress" style="margin: 14px 0">
        <span :style="{ width: `${percent}%` }" />
      </div>
      <p class="fc-muted" style="font-size: 12px">
        <template v-if="task.total > 0">{{ formatBytes(task.progress ?? 0) }} / {{ formatBytes(task.total) }} · {{ percent.toFixed(1) }}%</template>
        <template v-else>进度不可用（任务未报告总量）。</template>
      </p>
      <p v-if="task.file" class="fc-mono" style="font-size: 11px; overflow-wrap: anywhere">{{ task.file }}</p>
      <p v-if="task.error" class="fc-error">{{ task.error }}</p>
    </div>
    <div v-else class="fc-empty">
      <FcIcon name="download" :size="32" />
      <h3>当前没有运行中的任务</h3>
      <p>实例安装、模组下载、整合包同步与服务端准备会在运行时出现在这里。</p>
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
  running: '运行中',
  cancelled: '已取消',
  succeeded: '已完成',
  failed: '失败',
}[task.value?.state ?? ''] ?? task.value?.state ?? '空闲'))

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

onMounted(() => {
  void poll()
  timer = setInterval(poll, 1000)
})
onUnmounted(() => { if (timer) clearInterval(timer) })
</script>
