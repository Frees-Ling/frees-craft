<template>
  <Teleport to="body"><div class="ui-overlay" @click.self="!busy && emit('close')"><div class="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="instance-delete-title"><div class="ui-dialog-head"><div><h2 id="instance-delete-title">删除实例</h2><p>{{ instance.name || '未命名游戏' }}</p></div></div><div class="ui-dialog-body"><p>对于启动器管理的实例，本地单人存档将移到共享存档目录，模组、配置和截图将被删除。删除无法撤销，建议先备份。</p><p v-if="error" class="ui-error" role="alert">{{ error }}</p></div><div class="ui-dialog-actions"><button class="ui-btn secondary" :disabled="busy" @click="emit('close')">取消</button><button class="ui-btn danger" :disabled="busy" @click="remove">{{ busy ? '删除中…' : '删除实例' }}</button></div></div></div></Teleport>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { InstanceServiceKey } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
const props = defineProps<{ instance: { path: string; name?: string } }>()
const emit = defineEmits<{ close: []; deleted: [] }>()
const service = useService(InstanceServiceKey)
const busy = ref(false), error = ref('')
async function remove() {
  if (busy.value) return
  busy.value = true; error.value = ''
  try { await service.deleteInstance(props.instance.path, true); emit('deleted'); emit('close') }
  catch (e) { error.value = e instanceof Error ? e.message : '无法删除实例，请重试。' }
  finally { busy.value = false }
}
</script>
