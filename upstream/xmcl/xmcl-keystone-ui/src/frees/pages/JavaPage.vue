<template>
  <div>
    <div class="ui-page-head">
      <div><h1>Java 管理</h1><p>扫描本机运行环境，或从可信元数据目录安装适合当前设备的 Java。卸载前会检查实例引用与运行中的游戏。</p></div>
      <div class="ui-page-actions">
        <button class="ui-btn secondary" :disabled="busy" @click="run(scan)">扫描本机</button>
        <button class="ui-btn secondary" :disabled="busy" @click="run(browse)">添加 Java</button>
        <button class="ui-btn primary" :disabled="catalog.loading.value" @click="loadCatalog">下载 Java</button>
      </div>
    </div>
    <div v-if="error || stateError" class="ui-compact-error" role="alert">{{ error || stateError?.message }}</div>
    <p v-if="message" class="ui-note" role="status">{{ message }}</p>

    <section class="ui-card pad java-selection">
      <h2>游戏使用的 Java</h2>
      <label>配置范围<select v-model="scope" class="ui-select" :disabled="busy || !instanceState"><option value="">全局默认</option><option v-for="instance in instances" :key="instance.path" :value="instance.path">{{ instance.name }}</option></select></label>
      <label>运行环境<select :value="selectedPath" class="ui-select" :disabled="busy" @change="setPreference(($event.target as HTMLSelectElement).value)"><option value="">{{ scope ? '自动选择（优先全局默认）' : '按游戏兼容性自动选择' }}</option><option v-for="java in all.filter(j => j.valid)" :key="java.path" :value="java.path">Java {{ java.version }} · {{ java.path }}</option></select></label>
      <p class="ui-muted">{{ scope ? (selectedPath ? '此实例使用独立配置。' : '此实例没有独立覆盖，使用兼容的全局偏好或自动选择。') : '全局偏好只有兼容当前游戏时才会被自动选用。' }}</p>
      <p v-if="diagnosing" class="ui-muted">正在读取游戏元数据…</p>
      <p v-else-if="diagnostic">{{ diagnostic }}</p>
      <p v-if="diagnosticError" class="ui-error">{{ diagnosticError }}</p>
    </section>

    <h2 class="java-heading">本机运行环境</h2>
    <p v-if="loading" class="ui-muted">正在读取 Java 列表…</p>
    <div v-else-if="!all.length" class="ui-empty"><h3>尚未发现 Java</h3><p>扫描本机、手动选择 java 可执行文件，或打开下载目录。</p></div>
    <div v-else class="java-list">
      <article v-for="java in all" :key="java.path" class="ui-card pad java-runtime">
        <div class="java-info">
          <div class="java-title">
            <strong>Java {{ java.version }}</strong>
            <span class="ui-chip" :class="{ brand: java.valid }">{{ java.valid ? '可用' : '路径无效' }}</span>
            <span class="ui-chip" :class="{ brand: java.isInternal }">{{ describeJavaOrigin(java) }}</span>
            <span v-if="usageOf(java.path)?.globalDefault" class="ui-chip brand">全局默认</span>
            <span v-if="usageOf(java.path)?.running" class="ui-chip warning">游戏运行中</span>
          </div>
          <p class="ui-muted">架构：{{ java.arch || '未知' }} · 供应商：{{ java.installVendor || (java.isInternal ? 'Frees Craft' : '未知') }}</p>
          <p class="java-path ui-mono">{{ java.path }}</p>
          <p class="ui-muted">占用空间：{{ formatJavaSize(usageOf(java.path)?.size) }}<span v-if="recommendedFor(java.path).length"> · 推荐给 {{ recommendedFor(java.path).join('、') }}</span><span v-else> · 暂无推荐</span></p>
          <p class="ui-muted">实例引用：{{ referencesOf(java.path) }}</p>
          <p v-if="usageErrors[java.path]" class="ui-error">无法读取使用状态：{{ usageErrors[java.path] }}</p>
        </div>
        <div class="java-actions">
          <button class="ui-btn ghost" :disabled="busy" @click="run(() => validate(java.path))">验证路径</button>
          <button class="ui-btn ghost" :disabled="busy || !java.valid || usageOf(java.path)?.globalDefault" @click="run(() => setDefault(java))">设为默认</button>
          <button v-if="java.isInternal" class="ui-btn ghost" :disabled="busy" @click="run(() => checkUpdate(java))">检查更新</button>
          <button class="ui-btn ghost danger" :disabled="busy" @click="requestRemove(java)">{{ java.isInternal ? '卸载' : '移除' }}</button>
        </div>
      </article>
    </div>

    <section v-if="showCatalog" class="java-catalog">
      <div class="ui-page-head"><div><h2>安装 Java</h2><p>目录按当前系统和架构筛选；安装任务在切换页面后继续运行。</p></div><button class="ui-btn secondary" :disabled="catalog.loading.value" @click="loadCatalog">刷新目录</button></div>
      <div v-if="catalog.error.value" class="ui-compact-error" role="alert">{{ catalog.error.value }}</div>
      <p v-if="catalog.loading.value" class="ui-muted">正在加载供应商与运行环境…</p>
      <div v-for="vendor in catalog.vendors.value" :key="vendor.id" class="ui-card pad java-vendor">
        <h3>{{ vendor.title }}</h3><p v-if="vendor.error" class="ui-error">{{ vendor.error }} <button class="ui-btn ghost" @click="catalog.loadVendor(vendor, true)">重试</button></p>
        <p v-if="!vendor.loading && !vendor.error && !vendor.versions.length" class="ui-muted">此供应商没有适用于当前设备的运行环境。</p>
        <div v-for="runtime in vendor.versions" :key="runtime.runtimeUrl" class="java-build"><div><strong>{{ runtime.displayVersion }}</strong><span class="ui-muted"> {{ runtime.name }} · {{ runtime.releaseTime?.slice(0, 10) }}</span></div><button class="ui-btn secondary" :disabled="installing.has(runtime.runtimeUrl)" @click="install(vendor.id, runtime)">{{ installing.has(runtime.runtimeUrl) ? '安装中…' : '安装' }}</button></div>
      </div>
    </section>

    <div v-if="removal" class="ui-overlay" @click.self="!busy && (removal = undefined)">
      <div class="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="java-removal-title">
        <div class="ui-dialog-head"><h2 id="java-removal-title">{{ removal.kind === 'delete-managed' ? '卸载受管 Java？' : '从列表移除 Java？' }}</h2></div>
        <div class="ui-dialog-body">
          <p>Java {{ removal.java.version }} · {{ removal.java.path }}</p>
          <p v-if="removal.kind === 'delete-managed'" class="ui-muted">将从磁盘删除 Frees Craft 管理的运行环境目录（占用 {{ formatJavaSize(usageOf(removal.java.path)?.size) }}）。此操作无法撤销，但不会影响本机其他 Java。</p>
          <p v-else class="ui-muted">仅从管理列表移除，不会删除磁盘上的 Java。本机安装或手动添加的 Java 保持原样。</p>
        </div>
        <div class="ui-dialog-actions">
          <button class="ui-btn secondary" :disabled="busy" @click="removal = undefined">取消</button>
          <button class="ui-btn primary" :disabled="busy" @click="run(confirmRemove)">{{ busy ? '处理中…' : (removal.kind === 'delete-managed' ? '确认卸载' : '确认移除') }}</button>
        </div>
      </div>
    </div>

    <div v-if="updateTarget" class="ui-overlay" @click.self="!busy && (updateTarget = undefined)">
      <div class="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="java-update-title">
        <div class="ui-dialog-head"><h2 id="java-update-title">更新 Java？</h2></div>
        <div class="ui-dialog-body">
          <p>Java {{ updateTarget.java.version }} 可更新至 {{ updateTarget.update.displayVersion }}。</p>
          <p class="ui-muted">安装并验证成功后会切换全局默认 Java；旧版本会保留，不会自动删除，仍引用旧版本的实例不受影响。</p>
        </div>
        <div class="ui-dialog-actions">
          <button class="ui-btn secondary" :disabled="busy" @click="updateTarget = undefined">取消</button>
          <button class="ui-btn primary" :disabled="busy" @click="run(confirmUpdate)">{{ busy ? '正在更新…' : '下载并切换' }}</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { BaseServiceKey, InstanceServiceKey, InstanceState, JavaServiceKey, JavaState, LocalVersions, Settings, VersionInstallServiceKey, VersionServiceKey, findMatchedVersion, getAutoSelectedJava, javaCatalogMajor, type JavaRecord, type JavaUsage } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import { useJavaInstallerCatalog, type JavaInstallerRuntime } from '@/composables/javaInstallerCatalog'
import { applyJavaRuntimeUpdate, findJavaRuntimeUpdate, type JavaRuntimeUpdate } from '@/composables/javaUpdate'
import { decideJavaRemoval, describeJavaCompatibility, describeJavaOrigin, formatJavaSize, removeJavaWithDecision } from '../composables/javaManagement'

const javaService = useService(JavaServiceKey)
const installer = useService(VersionInstallServiceKey)
const instancesService = useService(InstanceServiceKey)
const versionsService = useService(VersionServiceKey)
const base = useService(BaseServiceKey)
const { state, error: stateError, isValidating: loading } = useState(() => javaService.getJavaState(), JavaState)
const { state: instanceState } = useState(() => instancesService.getSharedInstancesState(), InstanceState)
const { state: settings } = useState(() => base.getSettings(), Settings)
const { state: versions } = useState(() => versionsService.getLocalVersions(), LocalVersions)
const all = computed(() => [...(state.value?.all ?? [])].sort((a, b) => b.majorVersion - a.majorVersion))
const instances = computed(() => [...(instanceState.value?.instances ?? [])])
const scope = ref('')
const instance = computed(() => instances.value.find(instance => instance.path === scope.value))
const selectedPath = computed(() => scope.value ? instance.value?.java || '' : settings.value?.globalJava || '')
const error = ref(''), message = ref(''), busy = ref(false)
watch([scope, instances], ([path, available]) => {
  if (!instanceState.value || !path || available.some(item => item.path === path)) return
  scope.value = ''
  message.value = '所选实例已移除，已切换到全局配置。'
})
const showCatalog = ref(false)
const installing = ref(new Set<string>())
const diagnostic = ref(''), diagnosticError = ref(''), diagnosing = ref(false)
const usage = ref<Record<string, JavaUsage>>({})
const usageErrors = ref<Record<string, string>>({})
const removal = ref<{ java: JavaRecord; kind: 'delete-managed' | 'remove-record' }>()
const updateTarget = ref<{ java: JavaRecord; update: JavaRuntimeUpdate }>()
const javaVendors = ['net.minecraft.java', 'net.adoptium.java', 'com.azul.java', 'com.ibm.java']
const catalog = useJavaInstallerCatalog(installer, [
  { uid: 'net.minecraft.java', title: 'Mojang', icon: '' },
  { uid: 'net.adoptium.java', title: 'Adoptium', icon: '' },
  { uid: 'com.azul.java', title: 'Azul Zulu', icon: '' },
  { uid: 'com.ibm.java', title: 'IBM Semeru', icon: '' },
])
const describeError = (e: unknown) => e instanceof Error ? e.message : String(e)
const usageOf = (path: string) => usage.value[path]
const instanceLabel = (path: string) => instances.value.find(target => target.path === path)?.name || path
const referencesOf = (path: string) => {
  const references = usage.value[path]?.referencedBy ?? []
  if (!references.length) return '无'
  return references.map(instanceLabel).join('、')
}
const recommendations = computed(() => {
  const result = new Map<string, string[]>()
  for (const target of instances.value) {
    const auto = getAutoSelectedJava(all.value, target.runtime?.minecraft || target.version, target.runtime?.forge, undefined, target.java || settings.value?.globalJava || '')
    if (!auto.java?.path) continue
    const names = result.get(auto.java.path) ?? []
    names.push(target.name)
    result.set(auto.java.path, names)
  }
  return result
})
const recommendedFor = (path: string) => recommendations.value.get(path) ?? []
let usageRequest = 0
async function loadUsages() {
  const request = ++usageRequest
  const entries = await Promise.all(all.value.map(async (java) => {
    try {
      return [java.path, await javaService.getJavaUsage(java.path)] as const
    } catch (e) {
      return [java.path, describeError(e)] as const
    }
  }))
  const next: Record<string, JavaUsage> = {}
  const nextErrors: Record<string, string> = {}
  for (const [path, value] of entries) {
    if (typeof value === 'string') nextErrors[path] = value
    else next[path] = value
  }
  if (request !== usageRequest) return
  usage.value = next
  usageErrors.value = nextErrors
}
async function run(action: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true; error.value = ''; message.value = ''
  try { await action() } catch (e) { error.value = describeError(e) } finally { busy.value = false }
}
async function scan() { await javaService.refreshLocalJava(true); message.value = '本机扫描完成。'; await loadUsages() }
async function validate(path: string) {
  const java = await javaService.resolveJava(path)
  if (!java) throw new Error('无法运行此 Java，请检查可执行文件、权限和系统架构。')
  message.value = `已验证 Java ${java.version}`
  return java
}
async function browse() {
  const result = await windowController.showOpenDialog({ title: '选择 Java 可执行文件（java 或 java.exe）', properties: ['openFile'] })
  if (!result.canceled && result.filePaths[0]) await validate(result.filePaths[0])
}
async function setPreference(path: string) {
  const target = scope.value
  await run(async () => {
    if (path) await validate(path)
    if (target && !instances.value.some(item => item.path === target)) throw new Error('所选实例已移除，未保存此设置。')
    if (target) await instancesService.editInstance({ instancePath: target, java: path })
    else if (settings.value) await settings.value.globalJavaSet(path)
    else throw new Error('全局配置尚未加载，请稍后重试。')
    message.value = 'Java 偏好已保存。'
    await loadUsages()
  })
}
async function setDefault(java: JavaRecord) {
  if (!settings.value) throw new Error('全局配置尚未加载，请稍后重试。')
  await validate(java.path)
  await settings.value.globalJavaSet(java.path)
  message.value = `已将 Java ${java.version} 设为全局默认。`
  await loadUsages()
}
async function loadCatalog() { showCatalog.value = true; await catalog.reload(true, true) }
async function install(vendor: string, runtime: JavaInstallerRuntime) {
  if (installing.value.has(runtime.runtimeUrl)) return
  installing.value = new Set([...installing.value, runtime.runtimeUrl]); error.value = ''
  try {
    const majorVersion = javaCatalogMajor(runtime.version)
    if (majorVersion === undefined) throw new Error('无法识别目录中的 Java 主版本，请刷新下载列表。')
    const java = await installer.install({ type: 'java', vendor, majorVersion, version: runtime.version, metadataSha256: runtime.sha256, runtimeUrl: runtime.runtimeUrl })
    message.value = `Java ${java.version} 安装完成。现有游戏配置保持不变，可在上方选择运行环境。`
    await loadUsages()
  } catch (e) { error.value = describeError(e) } finally {
    const pending = new Set(installing.value); pending.delete(runtime.runtimeUrl); installing.value = pending
  }
}
async function checkUpdate(java: JavaRecord) {
  const update = await findJavaRuntimeUpdate(java, javaVendors, installer.getJavaRuntimes)
  if (!update) {
    message.value = `Java ${java.version} 未发现同供应商的更新。`
    return
  }
  updateTarget.value = { java, update }
}
async function confirmUpdate() {
  const target = updateTarget.value
  if (!target) return
  await applyJavaRuntimeUpdate(
    target.update,
    request => installer.install(request),
    async (path) => {
      const resolved = await javaService.resolveJava(path)
      return resolved ? { majorVersion: resolved.majorVersion } : undefined
    },
    async (path) => {
      if (!settings.value) throw new Error('全局配置尚未加载，请稍后重试。')
      await settings.value.globalJavaSet(path)
    },
  )
  updateTarget.value = undefined
  message.value = `Java ${target.java.version} 已更新至 ${target.update.displayVersion} 并设为全局默认；旧版本已保留。`
  await javaService.refreshLocalJava(true)
  await loadUsages()
}
async function requestRemove(java: JavaRecord) {
  error.value = ''; message.value = ''
  try {
    const info = await javaService.getJavaUsage(java.path)
    usage.value = { ...usage.value, [java.path]: info }
    const decision = decideJavaRemoval(java, {
      ...info,
      referencedBy: info.referencedBy.map(instanceLabel),
    })
    if (decision.kind === 'blocked') {
      error.value = decision.reason
      return
    }
    removal.value = { java, kind: decision.kind }
  } catch (e) { error.value = describeError(e) }
}
async function confirmRemove() {
  const target = removal.value
  if (!target) return
  const info = usage.value[target.java.path]
  await removeJavaWithDecision(target.java, info ?? { unavailable: true }, (path, uninstall) => javaService.removeJava(path, uninstall))
  removal.value = undefined
  message.value = target.kind === 'delete-managed'
    ? '已删除 Frees Craft 管理的 Java 目录并从列表移除。'
    : '已从管理列表移除，磁盘上的 Java 未被删除。'
  if (target.kind === 'delete-managed') await javaService.refreshLocalJava(true)
  await loadUsages()
}
let diagnosisGeneration = 0
watch([instance, selectedPath, all, () => settings.value?.globalJava, () => versions.value?.local], async () => {
  const generation = ++diagnosisGeneration, target = instance.value
  diagnostic.value = ''; diagnosticError.value = ''; diagnosing.value = !!target
  if (!target) return
  try {
    const header = findMatchedVersion(versions.value?.local ?? [], target.version, target.runtime)
    const resolved = header ? await versionsService.resolveLocalVersion(header.id) : undefined
    if (generation !== diagnosisGeneration) return
    const result = describeJavaCompatibility(all.value, target.runtime.minecraft, target.runtime.forge, resolved, target.java || settings.value?.globalJava || '', !!target.java)
    diagnostic.value = `Java 要求：${result.requirement}；${result.selected ? `当前选择 ${result.selected.version}，${result.compatible ? '符合要求' : '不符合要求，请切换或安装'}` : '没有可用运行环境，请安装'}。${result.approximate ? '游戏版本尚未安装，诊断为预估。' : ''}`
  } catch (e) { if (generation === diagnosisGeneration) diagnosticError.value = describeError(e) }
  finally { if (generation === diagnosisGeneration) diagnosing.value = false }
}, { immediate: true })
watch(() => all.value.map(java => java.path).join('\n'), () => { void loadUsages() }, { immediate: true })
</script>

<style scoped>
.java-selection { display: grid; gap: 12px; }
.java-selection h2, .java-vendor h3 { margin: 0; }
.java-selection label { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 12px; align-items: center; }
.java-selection p { margin: 0; }
.java-heading { font-size: 16px; margin: 24px 0 12px; }
.java-list { display: grid; gap: 10px; }
.java-runtime, .java-build { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.java-runtime > div:first-child { min-width: 0; }
.java-runtime p { margin: 8px 0 0; }
.java-title { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.java-path { overflow-wrap: anywhere; font-size: 12px; }
.java-actions { display: flex; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end; }
.java-catalog { margin-top: 28px; }
.java-vendor { margin-bottom: 12px; }
.java-build { padding: 12px 0; border-bottom: 1px solid var(--border); }
.java-build:last-child { border: 0; }
@media (max-width: 1000px) { .java-runtime { align-items: flex-start; flex-direction: column; } .java-actions { justify-content: flex-start; } }
</style>
