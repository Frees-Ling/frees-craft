<template>
  <div>
    <div class="ui-page-head">
      <div>
        <h1>{{ kind === 'mod' ? '模组市场' : kind === 'shader' ? '光影' : '资源包' }}</h1>
        <p>浏览并安装到当前游戏实例；搜索与版本兼容由 Modrinth 提供。</p>
      </div>
      <div class="ui-page-actions">
        <select v-model="instancePath" class="ui-select" style="max-width: 300px">
          <option v-for="instance in instances" :key="instance.path" :value="instance.path">{{ instance.name || instance.path }}</option>
        </select>
      </div>
    </div>

    <div class="resource-layout">
      <aside class="resource-side">
        <button class="resource-tab" :class="{ active: kind === 'mod' }" @click="switchKind('mod')">
          <FcIcon name="box" :size="16" />模组
        </button>
        <button class="resource-tab" :class="{ active: kind === 'resourcepack' }" @click="switchKind('resourcepack')">
          <FcIcon name="archive" :size="16" />资源包
        </button>
        <button class="resource-tab" :class="{ active: kind === 'shader' }" @click="switchKind('shader')">
          <FcIcon name="sun" :size="16" />光影包
        </button>
        <div class="ui-note" style="margin-top: 14px; font-size: 11.5px">
          当前实例：{{ currentInstanceName }}<br>
          已安装 {{ local.length }} 个{{ kind === 'mod' ? '模组' : kind === 'shader' ? '光影' : '资源包' }}
        </div>
      </aside>

      <section style="min-width: 0">
        <div class="ui-card pad" style="margin-bottom: 16px">
          <div style="display: flex; gap: 8px">
            <div class="ui-search" style="flex: 1">
              <FcIcon name="search" :size="15" />
              <input v-model="query" class="ui-input" :placeholder="kind === 'shader' ? '搜索 Modrinth 光影' : kind === 'mod' ? '搜索 Modrinth 模组' : '搜索 Modrinth 资源包'" @keyup.enter="search">
            </div>
            <button class="ui-btn primary" :disabled="busy || !query.trim() || !instancePath" @click="search">
              {{ busy ? '搜索中…' : '搜索' }}
            </button>
          </div>
          <p v-if="error" class="ui-error" style="margin: 10px 0 0">{{ error }}</p>
          <p v-if="message" class="ui-muted" style="margin: 10px 0 0; font-size: 12px">{{ message }}</p>
          <div v-if="results.length" class="market-results">
            <div v-for="hit in results" :key="hit.projectId" class="market-row">
              <div class="market-icon">
                <img v-if="hit.iconUrl" :src="hit.iconUrl" alt="" loading="lazy">
                <FcIcon v-else name="archive" :size="20" />
              </div>
              <div class="ui-grow" style="min-width: 0">
                <strong>{{ hit.title }}</strong>
                <span>{{ hit.description }}</span>
                <small>{{ hit.author }} · {{ hit.downloads }} 次下载</small>
              </div>
              <button class="ui-btn secondary" :disabled="busy" @click="install(hit.projectId)">安装</button>
            </div>
          </div>
        </div>

        <h2 style="margin: 0 0 10px; font-size: 15px">已安装</h2>
        <div v-if="local.length" class="ui-card">
          <table class="ui-table">
            <thead><tr><th>文件</th><th /></tr></thead>
            <tbody>
              <tr v-for="file in local" :key="file.path">
                <td class="ui-mono" style="font-size: 11px">{{ file.fileName }}</td>
                <td style="text-align: right"><button class="ui-btn ghost" :disabled="busy" @click="remove(file)">删除</button></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="ui-empty"><h3>还没有内容</h3><p>使用上方搜索安装到当前实例。</p></div>
      </section>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  FreesCraftServiceKey,
  InstanceModsServiceKey,
  InstanceResourcePacksServiceKey,
  InstanceServiceKey,
  InstanceShaderPacksServiceKey,
  InstanceState,
  type FreesCraftModHit,
} from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import FcIcon from '@/components/frees-craft/FcIcon.vue'

const route = useRoute()
const frees = useService(FreesCraftServiceKey)
const instanceService = useService(InstanceServiceKey)
const packService = useService(InstanceResourcePacksServiceKey)
const shaderService = useService(InstanceShaderPacksServiceKey)
const modService = useService(InstanceModsServiceKey)
const { state: instanceState } = useState(() => instanceService.getSharedInstancesState(), InstanceState)
const instances = computed(() => instanceState.value?.instances ?? [])
const instancePath = ref('')
const kind = ref<'mod' | 'resourcepack' | 'shader'>('resourcepack')
const query = ref('')
const results = ref<FreesCraftModHit[]>([])
const local = ref<Array<any>>([])
const busy = ref(false)
const error = ref('')
const message = ref('')
const currentInstanceName = computed(() => instances.value.find((item: any) => item.path === instancePath.value)?.name || '未选择')

function resourceService() {
  return kind.value === 'shader' ? shaderService : kind.value === 'mod' ? modService : packService
}

async function refreshLocal() {
  if (!instancePath.value) return
  const state = await resourceService().watch(instancePath.value)
  local.value = [...(state.files ?? [])]
}

async function switchKind(value: 'mod' | 'resourcepack' | 'shader') {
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
watch(() => route.path, (path) => {
  if (path.startsWith('/mods')) kind.value = 'mod'
  else if (path.startsWith('/resources') && kind.value === 'mod') kind.value = 'resourcepack'
  void refreshLocal()
}, { immediate: true })
onMounted(() => { void refreshLocal() })
</script>

<style scoped>
.resource-layout { display: grid; grid-template-columns: minmax(0, 180px) minmax(0, 1fr); gap: 18px; }
.resource-side { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.resource-side .ui-note { width: 100%; }
.resource-tab { display: flex; align-items: center; gap: 9px; height: 36px; padding: 0 11px; border: 0; border-radius: var(--radius-md); background: transparent; color: var(--text-2); font-size: 12.5px; text-align: left; }
.resource-tab:hover { background: var(--bg-control); color: var(--text); }
.resource-tab.active { background: var(--brand-soft); color: var(--brand); }
.market-results { display: flex; flex-direction: column; margin-top: 12px; max-height: 380px; overflow: auto; }
.market-row { display: flex; align-items: center; gap: 12px; padding: 10px 2px; }
.market-row + .market-row { border-top: 1px solid var(--border-soft); }
.market-icon { width: 40px; height: 40px; flex: none; display: grid; place-items: center; border-radius: var(--radius-md); background: var(--bg-surface-2); color: var(--text-3); overflow: hidden; }
.market-icon img { width: 100%; height: 100%; object-fit: cover; }
.market-row strong { display: block; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.market-row span { display: block; color: var(--text-2); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.market-row small { display: block; color: var(--text-3); font-size: 10.5px; margin-top: 2px; }
@media (max-width: 820px) { .resource-layout { grid-template-columns: 1fr; } .resource-side { flex-direction: row; } }
</style>
