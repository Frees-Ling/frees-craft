<template>
  <div>
    <div class="fc-page-head">
      <div>
        <h1>资源中心</h1>
        <p>从 Modrinth 安装资源包与光影，或管理本机已有文件；全部通过实例资源服务写入。</p>
      </div>
      <div class="fc-head-actions">
        <select v-model="instancePath" class="fc-select" style="max-width: 320px">
          <option v-for="instance in instances" :key="instance.path" :value="instance.path">{{ instance.name || instance.path }}</option>
        </select>
      </div>
    </div>

    <div class="fc-toolbar" style="margin-bottom: 12px">
      <div style="display: flex; gap: 8px">
        <button class="fc-btn" :class="kind === 'resourcepack' ? '' : 'secondary'" @click="switchKind('resourcepack')">资源包</button>
        <button class="fc-btn" :class="kind === 'shader' ? '' : 'secondary'" @click="switchKind('shader')">光影包</button>
      </div>
      <span class="fc-chip plain">{{ local.length }} 个本地文件</span>
    </div>

    <div class="fc-card">
      <div style="display: flex; gap: 8px">
        <input v-model="query" class="fc-input" :placeholder="kind === 'shader' ? '搜索 Modrinth 光影' : '搜索 Modrinth 资源包'" @keyup.enter="search">
        <button class="fc-btn" :disabled="busy || !query.trim() || !instancePath" @click="search">
          <FcIcon name="search" :size="16" />
          {{ busy ? '搜索中…' : '搜索' }}
        </button>
      </div>
      <p v-if="error" class="fc-error">{{ error }}</p>
      <p v-if="message" class="fc-muted" style="margin-top: 8px">{{ message }}</p>
      <div v-if="results.length" class="fc-list" style="max-height: 280px; overflow: auto; margin-top: 10px">
        <div v-for="hit in results" :key="hit.projectId" class="fc-list-item">
          <div class="fc-grow">
            <strong>{{ hit.title }}</strong>
            <span>{{ hit.description }} · {{ hit.author }} · {{ hit.downloads }} 次下载</span>
          </div>
          <button class="fc-btn ghost" :disabled="busy" @click="install(hit.projectId)">安装</button>
        </div>
      </div>
    </div>

    <div class="fc-card" style="margin-top: 16px">
      <h2 class="fc-panel-title">已安装</h2>
      <p v-if="!local.length" class="fc-muted">这个实例还没有{{ kind === 'shader' ? '光影包' : '资源包' }}。</p>
      <table v-else class="fc-table">
        <thead><tr><th>文件</th><th /></tr></thead>
        <tbody>
          <tr v-for="file in local" :key="file.path">
            <td class="fc-mono" style="font-size: 11px">{{ file.fileName }}</td>
            <td>
              <button class="fc-btn ghost" :disabled="busy" @click="remove(file)">删除</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue'
import {
  FreesCraftServiceKey,
  InstanceResourcePacksServiceKey,
  InstanceServiceKey,
  InstanceShaderPacksServiceKey,
  InstanceState,
  type FreesCraftModHit,
} from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import FcIcon from '@/components/frees-craft/FcIcon.vue'

const frees = useService(FreesCraftServiceKey)
const instanceService = useService(InstanceServiceKey)
const packService = useService(InstanceResourcePacksServiceKey)
const shaderService = useService(InstanceShaderPacksServiceKey)
const { state: instanceState } = useState(() => instanceService.getSharedInstancesState(), InstanceState)
const instances = computed(() => instanceState.value?.instances ?? [])
const instancePath = ref('')
const kind = ref<'resourcepack' | 'shader'>('resourcepack')
const query = ref('')
const results = ref<FreesCraftModHit[]>([])
const local = ref<Array<any>>([])
const busy = ref(false)
const error = ref('')
const message = ref('')

function resourceService() {
  return kind.value === 'shader' ? shaderService : packService
}

async function refreshLocal() {
  if (!instancePath.value) return
  const state = await resourceService().watch(instancePath.value)
  local.value = [...(state.files ?? [])]
}

async function switchKind(value: 'resourcepack' | 'shader') {
  if (kind.value === value) return
  kind.value = value
  results.value = []
  await refreshLocal()
}

async function search() {
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    results.value = await frees.searchMarket(kind.value, query.value.trim(), instancePath.value, 10)
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  } finally {
    busy.value = false
  }
}

async function install(projectId: string) {
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    const files = await frees.installMarket(kind.value, instancePath.value, projectId)
    message.value = `已安装 ${files.length} 个文件。`
    await refreshLocal()
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  } finally {
    busy.value = false
  }
}

async function remove(file: any) {
  if (!window.confirm(`删除 ${file.fileName}？`)) return
  busy.value = true
  error.value = ''
  try {
    await resourceService().uninstall({ path: instancePath.value, files: [file.path] })
    await refreshLocal()
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  } finally {
    busy.value = false
  }
}

watch(instances, (list) => {
  if (!instancePath.value && list[0]) instancePath.value = list[0].path
}, { immediate: true })
watch(instancePath, () => void refreshLocal())
onMounted(() => { void refreshLocal() })
</script>
