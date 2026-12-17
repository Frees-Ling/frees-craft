<template>
  <div class="launch-preparation" role="status">
    <strong :title="item.label">{{ item.label }}</strong>
    <span>{{ item.cancelling ? '正在取消，等待当前步骤结束。共享下载会继续。' : message || '正在准备启动' }}</span>
    <button v-if="!item.cancelling" class="ui-btn secondary" :disabled="busy" @click="cancel">取消启动准备</button>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { FreesCraftServiceKey, type FreesLaunchPreparation } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'

const props = defineProps<{ item: FreesLaunchPreparation }>()
const service = useService(FreesCraftServiceKey)
const busy = ref(false)
const message = ref('')

async function cancel() {
  if (busy.value || props.item.cancelling) return
  busy.value = true
  try {
    if (!await service.cancelLaunchPreparation(props.item.id)) message.value = '准备阶段已结束，无法再取消'
  } catch {
    message.value = '无法确认取消请求，请重试'
    busy.value = false
  }
}
</script>

<style scoped>
.launch-preparation {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 22px;
  font-size: 13px;
}
.launch-preparation strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 40%;
}
.launch-preparation button { margin-left: auto; flex: none; }
</style>
