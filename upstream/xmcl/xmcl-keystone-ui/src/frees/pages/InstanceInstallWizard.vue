<template>
  <div class="ui-overlay" @keydown.esc.prevent="!installing && emit('close')" @click.self="!installing && emit('close')">
    <div class="ui-dialog wide" role="dialog" aria-modal="true" aria-labelledby="wizard-title">
      <div class="ui-dialog-head">
        <div>
          <h2 id="wizard-title">安装游戏</h2>
          <p>{{ stepLabel }}</p>
        </div>
        <button class="ui-icon-btn" :disabled="installing" aria-label="关闭" @click="emit('close')"><FcIcon name="close" /></button>
      </div>

      <div class="wizard-steps">
        <span v-for="(label, index) in ['游戏版本', '加载器', '实例设置', '安装']" :key="label" :class="{ active: index + 1 === step, done: index + 1 < step }">
          <i>{{ index + 1 }}</i>{{ label }}
        </span>
      </div>

      <div class="ui-dialog-body">
        <template v-if="step === 1">
          <div style="display: flex; gap: 8px">
            <select v-model="versionType" aria-label="游戏版本类型" class="ui-select" style="width: 120px">
              <option value="release">正式版</option>
              <option value="snapshot">快照</option>
              <option value="all">全部版本</option>
            </select>
            <div class="ui-search" style="flex: 1">
              <FcIcon name="search" :size="15" />
              <input v-model="versionQuery" aria-label="搜索 Minecraft 版本" class="ui-input" placeholder="搜索 Minecraft 版本">
            </div>
          </div>
          <p v-if="loadingVersions" role="status">正在读取游戏版本…</p>
          <div v-else-if="versionError" role="alert">
            <p class="ui-error">{{ versionError }}</p>
            <button class="ui-btn secondary" @click="loadVersions(true)">重新加载版本</button>
          </div>
          <p v-else-if="!filteredVersions.length" role="status">没有匹配的版本，请调整筛选或搜索词。</p>
          <div v-else class="version-grid">
            <button
              v-for="version in filteredVersions.slice(0, shown)"
              :key="version.id"
              class="version-option" :aria-pressed="version.id === minecraft"
              :class="{ selected: version.id === minecraft }"
              @click="selectVersion(version.id)"
            >
              <strong>{{ version.id }}</strong>
              <span>{{ version.type === 'release' ? '正式版' : version.type === 'snapshot' ? '快照' : '历史' }}</span>
            </button>
            <button v-if="shown < filteredVersions.length" class="ui-btn secondary" @click="shown += 120">显示更多</button>
          </div>
          <span v-if="!loadingVersions && !versionError && filteredVersions.length" class="ui-muted" role="status">
            共 {{ filteredVersions.length }} 个版本 · {{ minecraft ? '已选 ' + minecraft : '请选择一个版本' }}
          </span>
        </template>

        <template v-else-if="step === 2">
          <div class="loader-grid">
            <button
              v-for="loader in loaders"
              :key="loader.id"
              class="loader-option" :aria-pressed="loaderType === loader.id"
              :class="{ selected: loaderType === loader.id }"
              @click="selectLoader(loader.id)"
            >
              <strong>{{ loader.label }}</strong>
              <span>{{ loader.hint }}</span>
            </button>
          </div>
          <div v-if="loaderType !== 'vanilla'" class="ui-field">
            <label>加载器版本</label>
            <select v-if="loaderVersions.length" v-model="loaderVersion" aria-label="加载器版本" class="ui-select">
              <option v-for="version in loaderVersions" :key="version" :value="version">{{ version }}</option>
            </select>
            <p v-else-if="!loaderError" role="status" class="ui-muted">{{ loaderLoading ? '正在读取兼容版本…' : '此 Minecraft 版本没有可用的兼容版本。' }}</p>
            <small v-if="loaderError" role="alert" class="ui-error">{{ loaderError }}</small>
            <button v-if="!loaderLoading" class="ui-btn ghost" @click="loadLoaderVersions">重新加载</button>
            <small v-if="loaderType === 'optifine'" class="ui-muted">OptiFine 作为独立组件安装，不与其他加载器混装。目录受当前镜像源设置影响。</small>
          </div>
        </template>

        <template v-else-if="step === 3">
          <div class="ui-field">
            <label for="wizard-name">实例名称</label>
            <input id="wizard-name" v-model="name" class="ui-input" maxlength="60">
          </div>
          <dl class="ui-kv">
            <dt>Minecraft</dt>
            <dd>{{ minecraft }}</dd>
            <dt>加载器</dt>
            <dd>{{ loaderLabel }}</dd>
            <dt>Java</dt>
            <dd>自动选择兼容版本</dd>
          </dl>
          <div class="ui-note">安装文件会显示在下载中心；切换页面不会中断安装。</div>
        </template>

        <template v-else>
          <div v-if="installing" style="display: flex; flex-direction: column; gap: 12px; padding: 12px 0">
            <div class="ui-progress wizard-progress" role="progressbar" aria-label="游戏安装中，详细进度见下载中心"><span /></div>
            <p class="ui-muted" style="margin: 0">正在安装 {{ minecraft }} · {{ loaderLabel }}。你可以在下载中心查看进度。</p>
          </div>
          <template v-else-if="createdPath">
            <div class="ui-note" style="display: flex; align-items: center; gap: 10px">
              <FcIcon name="check" :size="18" style="color: var(--success)" />
              游戏已安装完成。
            </div>
            <p class="ui-dim" style="font-size: 12px">{{ createdPath }}</p>
          </template>
          <p v-if="installError" role="alert" class="ui-error">{{ installError }}</p>
        </template>
      </div>

      <div class="ui-dialog-actions">
        <button v-if="step > 1 && step < 4" class="ui-btn secondary" @click="step--">上一步</button>
        <button v-if="step === 4 && installError && !installing" class="ui-btn secondary" @click="step = 3">修改设置</button>
        <span style="flex: 1" />
        <button v-if="step === 4 && createdPath" class="ui-btn primary" @click="emit('created', createdPath)">完成</button>
        <button v-else-if="step === 4 && installError" class="ui-btn primary" @click="install">重试安装</button>
        <button v-else-if="step === 4 && !installing" class="ui-btn secondary" @click="emit('close')">关闭</button>
        <button v-else-if="step < 4" class="ui-btn primary" :disabled="!canContinue" @click="next">{{ step === 3 ? '开始安装' : '下一步' }}</button>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue'
import { FreesCraftServiceKey, VersionMetadataServiceKey } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import FcIcon from '@/components/frees-craft/FcIcon.vue'

const emit = defineEmits<{ close: []; created: [path: string] }>()
const frees = useService(FreesCraftServiceKey)
const metadata = useService(VersionMetadataServiceKey)
const step = ref(1)
const mcVersions = ref<Array<{ id: string; type: string }>>([])
const versionQuery = ref('')
const versionType = ref<'release' | 'snapshot' | 'all'>('release')
const minecraft = ref('')
const versionError = ref('')
const loadingVersions = ref(true)
const shown = ref(120)
const loaderType = ref<'vanilla' | 'fabric' | 'forge' | 'neoforge' | 'quilt' | 'optifine'>('vanilla')
const loaderVersions = ref<string[]>([])
const loaderVersion = ref('')
const loaderLoading = ref(false)
const loaderError = ref('')
const name = ref('')
const installing = ref(false)
const installError = ref('')
const createdPath = ref('')

const loaders = [
  { id: 'vanilla', label: '原版', hint: 'Vanilla · 最稳定' },
  { id: 'fabric', label: 'Fabric', hint: '轻量模组生态' },
  { id: 'forge', label: 'Forge', hint: '大型整合包' },
  { id: 'neoforge', label: 'NeoForge', hint: '新一代 Forge' },
  { id: 'quilt', label: 'Quilt', hint: 'Quilt 模组生态' },
  { id: 'optifine', label: 'OptiFine', hint: '独立画面优化组件' },
] as const

const filteredVersions = computed(() => {
  const query = versionQuery.value.trim().toLowerCase()
  return mcVersions.value
    .filter((version) => versionType.value === 'all' || version.type === versionType.value)
    .filter((version) => !query || version.id.toLowerCase().includes(query))
})
const loaderLabel = computed(() => {
  if (loaderType.value === 'vanilla') return '原版'
  return `${loaderType.value} ${loaderVersion.value || ''}`.trim()
})
const stepLabel = computed(() => ({
  1: '选择要安装的 Minecraft 版本',
  2: '选择模组加载器',
  3: '给这个实例起个名字',
  4: installing.value ? '正在安装，请稍候' : '安装结果',
}[step.value as 1 | 2 | 3 | 4]))
const canContinue = computed(() => {
  if (step.value === 1) return !loadingVersions.value && !versionError.value && filteredVersions.value.some(v => v.id === minecraft.value)
  if (step.value === 2) return loaderType.value === 'vanilla' || (!loaderLoading.value && loaderVersions.value.includes(loaderVersion.value))
  if (step.value === 3) return Boolean(name.value.trim())
  return true
})

function selectVersion(id: string) {
  if (!name.value || name.value === `Frees ${minecraft.value}`) name.value = id ? `Frees ${id}` : ''
  minecraft.value = id
}
function selectLoader(id: typeof loaders[number]['id']) {
  loaderType.value = id
  loaderVersion.value = ''
  void loadLoaderVersions()
}

watch([versionQuery, versionType], () => {
  shown.value = 120
  if (!filteredVersions.value.slice(0, shown.value).some(v => v.id === minecraft.value)) selectVersion('')
}, { flush: 'sync' })

async function loadVersions(force = false) {
  loadingVersions.value = true
  versionError.value = ''
  try {
    const data = await metadata.getMinecraftVersions(force)
    mcVersions.value = (data.versions ?? []).map((version) => ({ id: version.id, type: version.type }))
    if (!mcVersions.value.length) versionError.value = '没有获取到游戏版本。请检查网络后重试。'
    const latest = data.latest?.release
    if (latest && filteredVersions.value.slice(0, shown.value).some(v => v.id === latest)) selectVersion(latest)
  } catch {
    versionError.value = '读取游戏版本失败。请检查网络或下载源后重试。'
  } finally {
    loadingVersions.value = false
  }
}

let loaderGeneration = 0
async function loadLoaderVersions() {
  const generation = ++loaderGeneration
  const selectedLoader = loaderType.value
  const selectedMinecraft = minecraft.value
  loaderError.value = ''
  loaderVersions.value = []
  loaderVersion.value = ''
  loaderLoading.value = false
  if (selectedLoader === 'vanilla' || !selectedMinecraft) return
  loaderLoading.value = true
  try {
    const choices = await frees.getInstanceLoaderVersions(selectedMinecraft, selectedLoader)
    if (generation !== loaderGeneration) return
    loaderVersions.value = choices
    loaderVersion.value = loaderVersions.value[0] ?? ''
  } catch (e: any) {
    if (generation === loaderGeneration) loaderError.value = e?.message ?? String(e)
  } finally {
    if (generation === loaderGeneration) loaderLoading.value = false
  }
}

async function next() {
  if (!canContinue.value || step.value >= 4) return
  if (step.value === 1 && loaderType.value !== 'vanilla' && !loaderVersion.value && !loaderLoading.value) {
    void loadLoaderVersions()
  }
  if (step.value === 3) {
    step.value = 4
    await install()
    return
  }
  step.value++
}

async function install() {
  if (installing.value || createdPath.value) return
  installing.value = true
  installError.value = ''
  createdPath.value = ''
  try {
    createdPath.value = await frees.createInstance(name.value.trim(), minecraft.value, {
      name: loaderType.value,
      version: loaderType.value === 'vanilla' ? undefined : loaderVersion.value,
    })
  } catch (e: any) {
    installError.value = e?.message ?? String(e)
  } finally {
    installing.value = false
  }
}

watch(minecraft, () => {
  loaderGeneration++
  loaderLoading.value = false
  loaderVersion.value = ''
  loaderVersions.value = []
  loaderError.value = ''
}, { flush: 'sync' })
onMounted(() => void loadVersions())
</script>

<style scoped>
.wizard-steps { display: flex; gap: 6px; padding: 0 20px 12px; border-bottom: 1px solid var(--border-soft); }
.wizard-steps span { display: flex; align-items: center; gap: 6px; color: var(--text-3); font-size: 11.5px; }
.wizard-steps span + span { margin-left: 14px; }
.wizard-steps i { width: 20px; height: 20px; display: grid; place-items: center; border-radius: 50%; background: var(--bg-control); color: var(--text-3); font-style: normal; font-size: 10.5px; }
.wizard-steps span.active { color: var(--text); }
.wizard-steps span.active i { background: var(--brand); color: var(--on-brand); }
.wizard-steps span.done i { background: var(--success-soft); color: var(--success); }
.version-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 6px; max-height: 320px; overflow: auto; padding-right: 4px; }
.version-option, .loader-option { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius-md); background: transparent; color: var(--text); text-align: left; }
.version-option:hover, .loader-option:hover { background: var(--bg-control); }
.version-option.selected, .loader-option.selected { border-color: var(--brand); background: var(--brand-soft); }
.version-option span, .loader-option span { color: var(--text-3); font-size: 10.5px; }
.loader-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
.loader-option { padding: 14px; }
.wizard-progress { overflow: hidden; }
.wizard-progress span { width: 30%; animation: wizard-pulse 1.4s ease-in-out infinite; }
@keyframes wizard-pulse { from { transform: translateX(-100%); } to { transform: translateX(350%); } }
@media (prefers-reduced-motion: reduce) { .wizard-progress span { animation: none; } }
</style>
