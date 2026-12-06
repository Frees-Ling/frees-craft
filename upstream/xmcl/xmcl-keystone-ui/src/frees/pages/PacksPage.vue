<template>
  <div>
    <div class="ui-page-head">
      <div><h1>整合包</h1><p>发现新的玩法，导入已有整合包，或管理自己的游戏集合。</p></div>
      <div class="ui-page-actions">
        <button class="ui-btn secondary" :disabled="importBusy" @click="chooseDirectory">导入游戏目录</button>
        <button class="ui-btn primary" :disabled="importBusy" @click="chooseArchive">导入整合包</button>
      </div>
    </div>
    <div v-if="error || stateError" class="ui-compact-error" role="alert">{{ error || stateError?.message }}</div>
    <p v-if="message" class="ui-note" role="status">{{ message }}</p>
    <div class="ui-tabs pack-tabs">
      <button :class="{ active: tab === 'discover' }" @click="tab = 'discover'">发现整合包</button>
      <button :class="{ active: tab === 'installed' }" @click="tab = 'installed'">本地整合包与实例</button>
    </div>

    <section v-if="tab === 'discover'">
      <form class="pack-search" @submit.prevent="search(0)">
        <input v-model="query" class="ui-input" aria-label="搜索 Modrinth 整合包" placeholder="搜索 Modrinth 整合包">
        <select v-model="sort" class="ui-select" aria-label="排序"><option value="relevance">相关性</option><option value="downloads">下载量</option><option value="updated">最近更新</option><option value="newest">最新发布</option></select>
        <button class="ui-btn primary" :disabled="searching">{{ searching ? '搜索中…' : '搜索' }}</button>
      </form>
      <p class="ui-muted pack-source">来源：Modrinth。CurseForge 和 FTB 尚未接入；下载、文件校验和安装使用现有启动器服务。</p>
      <div v-if="searching" class="ui-empty" role="status"><h3>正在获取整合包…</h3></div>
      <div v-else-if="!hits.length" class="ui-empty"><h3>没有找到整合包</h3><p>换一个关键词，或导入本地 MRPACK / ZIP。</p><button class="ui-btn secondary" @click="search(0)">重新搜索</button></div>
      <div v-else class="pack-grid">
        <button v-for="hit in hits" :key="hit.project_id" class="ui-card pad pack-card" @click="showProject(hit)">
          <div class="pack-project-head"><img v-if="hit.icon_url" class="pack-icon" :src="hit.icon_url" alt="" loading="lazy"><div><strong>{{ hit.title }}</strong><p class="ui-muted">{{ hit.author }} · {{ compact(hit.downloads) }} 次下载</p></div></div>
          <p class="pack-description">{{ hit.description }}</p>
          <span class="ui-muted">查看详情与版本 →</span>
        </button>
      </div>
      <div class="pack-pagination"><button class="ui-btn secondary" :disabled="searching || offset === 0" @click="search(Math.max(0, offset - pageSize))">上一页</button><span class="ui-muted">{{ offset + (hits.length ? 1 : 0) }}–{{ offset + hits.length }} / {{ total }}</span><button class="ui-btn secondary" :disabled="searching || offset + hits.length >= total" @click="search(offset + pageSize)">下一页</button></div>
    </section>

    <section v-else>
      <p class="ui-muted">所有本地实例都可以制作整合包。在线安装与文件导入的实例统一在这里管理；私人世界的强制同步包仍在房间中管理。</p>
      <div v-if="installed.length" class="ui-card">
        <table class="ui-table"><thead><tr><th>整合包</th><th>Minecraft</th><th>操作</th></tr></thead><tbody><tr v-for="instance in installed" :key="instance.path"><td>{{ instance.name }}</td><td>{{ instance.runtime?.minecraft || instance.version }}</td><td><div class="pack-actions"><button class="ui-btn secondary" @click="openInstance(instance.path)">管理实例</button><button class="ui-btn ghost" :disabled="exporting" @click="exportPack(instance.path)">导出 MRPACK</button></div></td></tr></tbody></table>
      </div>
      <div v-else class="ui-empty"><h3>尚未安装整合包</h3><p>在线安装或导入文件后，整合包会成为独立游戏实例。</p><button class="ui-btn primary" @click="tab = 'discover'">发现整合包</button></div>
      <button class="ui-btn ghost" @click="router.push('/worlds')">管理私人世界的整合包</button>
    </section>

    <div v-if="selected" class="ui-overlay" @click.self="selected = undefined">
      <section class="ui-dialog pack-dialog" role="dialog" aria-modal="true" aria-labelledby="pack-project-title">
        <div class="ui-dialog-head"><h2 id="pack-project-title">{{ selected.title }}</h2><button class="ui-btn ghost" aria-label="关闭详情" @click="selected = undefined">关闭</button></div>
        <div class="ui-dialog-body"><p>{{ selected.description }}</p><p class="ui-muted">{{ selected.author }} · {{ compact(selected.downloads) }} 次下载</p>
        <p v-if="detailsLoading" role="status">正在加载版本…</p>
        <p v-if="detailsError" class="ui-error">{{ detailsError }} <button class="ui-btn ghost" @click="showProject(selected)">重试</button></p>
        <label class="pack-version-label">安装版本<select v-model="versionId" class="ui-select" :disabled="detailsLoading || !projectVersions.length"><option v-for="version in projectVersions" :key="version.id" :value="version.id">{{ version.name }} · {{ version.game_versions.join(', ') }} · {{ version.loaders.join(', ') }}</option></select></label>
        <p v-if="!detailsLoading && !detailsError && !projectVersions.length" class="ui-muted">这个项目没有可安装的版本。</p>
        <div v-if="chosenVersion" class="pack-version-info"><span class="ui-chip">{{ chosenVersion.version_type }}</span><span class="ui-muted">{{ chosenVersion.date_published.slice(0, 10) }}</span><h3>更新说明</h3><pre class="pack-changelog">{{ chosenVersion.changelog || '作者未提供更新说明。' }}</pre></div>
        <p class="ui-note">按照作者提供的 Minecraft / 加载器组合创建独立实例。不会覆盖已有实例；安装过程可在下载中心查看。</p>
        </div><div class="ui-dialog-actions"><button class="ui-btn secondary" @click="selected = undefined">返回</button><button class="ui-btn primary" :disabled="!chosenVersion || installing.has(versionId)" @click="installOnline">{{ installing.has(versionId) ? '安装中…' : '安装此版本' }}</button></div>
      </section>
    </div>

    <div v-if="preview" class="ui-overlay" @click.self="!importBusy && (preview = undefined)">
      <section class="ui-dialog pack-dialog" role="dialog" aria-modal="true" aria-labelledby="pack-import-title">
        <div class="ui-dialog-head"><h2 id="pack-import-title">导入预览</h2><button class="ui-btn ghost" :disabled="importBusy" @click="preview = undefined">关闭</button></div>
        <div class="ui-dialog-body"><p class="pack-path ui-mono">{{ preview.source }}</p>
        <p v-if="preview.loading" role="status">正在读取整合包内容…</p>
        <p v-if="preview.error" class="ui-error">{{ preview.error }}</p>
        <template v-if="!preview.loading && !preview.error">
          <h3>{{ preview.name }}</h3><p class="ui-muted">{{ preview.description }}</p>
          <p v-if="preview.truncated" class="ui-muted">以下只展示前 60 个条目；安装将处理整个清单。</p>
          <ul class="pack-files"><li v-for="file in preview.files" :key="file">{{ file }}</li></ul>
          <p class="ui-note">将通过上游导入器创建游戏实例，不替换当前实例。请只导入可信来源；目录导入的具体格式以解析结果为准。</p>
        </template>
        </div><div class="ui-dialog-actions"><button class="ui-btn secondary" :disabled="importBusy" @click="preview = undefined">取消</button><button class="ui-btn primary" :disabled="preview.loading || !!preview.error || importBusy" @click="confirmImport">{{ importBusy ? '正在导入…' : '确认导入' }}</button></div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { ProjectVersion } from '@xmcl/modrinth'
import type { ThirdPartyLauncherManifest } from '@xmcl/runtime-api'
import { FreesCraftServiceKey, InstanceIOServiceKey, InstanceServiceKey, InstanceState, MarketType, ModpackServiceKey, VersionInstallServiceKey, waitModpackFiles } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import { clientModrinthV2 } from '@/util/clients'
import { installPackArchive } from '../composables/packInstall'

type Hit = Awaited<ReturnType<typeof clientModrinthV2.searchProjects>>['hits'][number]
type Preview = { source: string; loading: boolean; error: string; name: string; description: string; files: string[]; truncated: boolean; directory?: ThirdPartyLauncherManifest }
const router = useRouter()
const packs = useService(ModpackServiceKey)
const versions = useService(VersionInstallServiceKey)
const instanceIO = useService(InstanceIOServiceKey)
const instancesService = useService(InstanceServiceKey)
const frees = useService(FreesCraftServiceKey)
const { state, error: stateError } = useState(() => instancesService.getSharedInstancesState(), InstanceState)
const installed = computed(() => state.value?.instances ?? [])
const tab = ref<'discover' | 'installed'>('discover')
const query = ref(''), sort = ref<'relevance' | 'downloads' | 'updated' | 'newest'>('relevance')
const hits = ref<Hit[]>([]), total = ref(0), offset = ref(0), pageSize = 12
const searching = ref(false), error = ref(''), message = ref('')
const selected = ref<Hit>(), projectVersions = ref<ProjectVersion[]>([]), versionId = ref('')
const detailsLoading = ref(false), detailsError = ref(''), installing = ref(new Set<string>())
const chosenVersion = computed(() => projectVersions.value.find(version => version.id === versionId.value))
const preview = ref<Preview>(), importBusy = ref(false), exporting = ref(false)
const explain = (e: unknown) => e instanceof Error ? e.message : String(e)
const compact = (n: number) => Intl.NumberFormat('zh-CN', { notation: 'compact' }).format(n)
let searchGeneration = 0, detailGeneration = 0
async function search(nextOffset: number) {
  const generation = ++searchGeneration
  searching.value = true; error.value = ''
  try {
    const result = await clientModrinthV2.searchProjects({ query: query.value.trim(), facets: JSON.stringify([['project_type:modpack']]), index: sort.value, limit: pageSize, offset: nextOffset })
    if (generation !== searchGeneration) return
    hits.value = result.hits; total.value = result.total_hits; offset.value = result.offset
  } catch (e) { if (generation === searchGeneration) error.value = `无法获取整合包：${explain(e)}` }
  finally { if (generation === searchGeneration) searching.value = false }
}
async function showProject(hit: Hit) {
  const generation = ++detailGeneration
  selected.value = hit; projectVersions.value = []; versionId.value = ''; detailsError.value = ''; detailsLoading.value = true
  try {
    const result = await clientModrinthV2.getProjectVersions(hit.project_id)
    if (generation !== detailGeneration) return
    projectVersions.value = result.filter(version => version.files.some(file => file.filename.endsWith('.mrpack')))
    versionId.value = projectVersions.value[0]?.id ?? ''
  } catch (e) { if (generation === detailGeneration) detailsError.value = explain(e) }
  finally { if (generation === detailGeneration) detailsLoading.value = false }
}
function openInstance(path: string) { void router.push(`/instance/${encodeURIComponent(path)}`) }
async function installOnline() {
  const hit = selected.value, version = chosenVersion.value
  if (!hit || !version || installing.value.has(version.id)) return
  installing.value = new Set(installing.value).add(version.id); error.value = ''; message.value = ''
  try {
    const files = await packs.installModapckFromMarket({ market: MarketType.Modrinth, version: { versionId: version.id, icon: hit.icon_url || undefined } })
    if (!files[0]) throw new Error('下载服务未返回整合包文件。')
    const path = await installPackArchive(packs, versions, files[0], hit.icon_url || undefined, { type: 'modrinth-modpack', projectId: hit.project_id, versionId: version.id })
    message.value = `${hit.title} 已安装并补全游戏运行环境。`; selected.value = undefined; tab.value = 'installed'; openInstance(path)
  } catch (e) { error.value = `整合包安装未完成：${explain(e)}。已导入的实例会保留，可在游戏库校验修复。` }
  finally { const next = new Set(installing.value); next.delete(version.id); installing.value = next }
}
async function chooseArchive() {
  error.value = ''
  try {
    const result = await windowController.showOpenDialog({ title: '选择整合包', properties: ['openFile'], filters: [{ name: 'Minecraft 整合包', extensions: ['mrpack', 'zip'] }] })
    if (result.canceled || !result.filePaths[0]) return
    const next: Preview = { source: result.filePaths[0], loading: true, error: '', name: '', description: '', files: [], truncated: false }
    preview.value = next
    try {
      const pack = await packs.openModpack(next.source)
      const files = await waitModpackFiles(pack)
      if (preview.value?.source !== next.source) return
      preview.value = { ...next, loading: false, name: pack.config.name || '本地整合包', description: `Minecraft ${pack.config.runtime?.minecraft || pack.config.version || '版本待解析'} · ${files.length} 个清单文件`, files: files.slice(0, 60).map(file => file.path), truncated: files.length > 60 }
    } catch (e) { if (preview.value?.source === next.source) preview.value = { ...next, loading: false, error: explain(e) } }
  } catch (e) { error.value = explain(e) }
}
async function chooseDirectory() {
  error.value = ''
  try {
    const result = await windowController.showOpenDialog({ title: '选择已有启动器或游戏数据目录', properties: ['openDirectory'] })
    if (result.canceled || !result.filePaths[0]) return
    const next: Preview = { source: result.filePaths[0], loading: true, error: '', name: '游戏目录', description: '', files: [], truncated: false }
    preview.value = next
    try {
      const data = await instanceIO.parseLauncherData(next.source)
      if (!data.instances.length) throw new Error('未识别到可导入实例，请选择包含游戏版本或实例配置的目录。')
      if (preview.value?.source !== next.source) return
      preview.value = { ...next, loading: false, directory: data, description: `识别到 ${data.instances.length} 个实例`, files: data.instances.slice(0, 60).map(instance => `${instance.options.name || '未命名游戏'} · ${instance.path}`), truncated: data.instances.length > 60 }
    } catch (e) { if (preview.value?.source === next.source) preview.value = { ...next, loading: false, error: explain(e) } }
  } catch (e) { error.value = explain(e) }
}
async function confirmImport() {
  const current = preview.value
  if (!current || current.loading || current.error || importBusy.value) return
  importBusy.value = true; error.value = ''; message.value = ''
  try {
    if (current.directory) {
      await instanceIO.importLauncherData(current.directory)
      message.value = `已导入 ${current.directory.instances.length} 个实例，请在游戏库检查并启动。`
      preview.value = undefined; void router.push('/instances')
    } else {
      const path = await installPackArchive(packs, versions, current.source)
      message.value = '整合包已导入并补全游戏运行环境。'; preview.value = undefined; openInstance(path)
    }
  } catch (e) { error.value = `导入未完成：${explain(e)}。请检查游戏库中的保留实例。` }
  finally { importBusy.value = false }
}
async function exportPack(path: string) {
  exporting.value = true; error.value = ''; message.value = ''
  try { const result = await frees.exportModpack(path); message.value = result.path ? `已导出：${result.path}；跳过 ${result.skipped} 个文件。` : `未生成导出文件；跳过 ${result.skipped} 个文件。` }
  catch (e) { error.value = explain(e) }
  finally { exporting.value = false }
}
onMounted(() => { void search(0) })
</script>

<style scoped>
.pack-tabs { margin-bottom: 18px; }
.pack-search { display: flex; gap: 10px; }
.pack-search .ui-input { flex: 1; min-width: 0; }
.pack-search .ui-select { width: 150px; }
.pack-source { font-size: 12px; margin: 12px 0 20px; }
.pack-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }
.pack-card { text-align: left; color: var(--text); cursor: pointer; }
.pack-card:hover { border-color: var(--brand); }
.pack-project-head { display: flex; gap: 12px; align-items: center; min-width: 0; }
.pack-project-head strong { font-size: 15px; overflow-wrap: anywhere; }
.pack-project-head p { margin: 5px 0 0; font-size: 12px; }
.pack-icon { width: 48px; height: 48px; object-fit: cover; border-radius: var(--radius-md); flex: none; }
.pack-description { font-size: 13px; color: var(--text-2); line-height: 1.6; min-height: 62px; overflow-wrap: anywhere; }
.pack-pagination, .pack-actions { display: flex; align-items: center; gap: 10px; }
.pack-pagination { justify-content: center; margin: 22px 0; }
.pack-dialog .ui-dialog-head { justify-content: space-between; }
.pack-dialog { width: min(720px, calc(100vw - 40px)); max-height: calc(100vh - 60px); overflow-y: auto; }
.pack-version-label { display: grid; gap: 8px; margin: 18px 0; }
.pack-version-info { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.pack-version-info h3 { flex-basis: 100%; margin-bottom: 0; }
.pack-changelog { width: 100%; max-height: 180px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; color: var(--text-2); font-size: 12px; }
.pack-path { overflow-wrap: anywhere; font-size: 11px; }
.pack-files { max-height: 220px; overflow: auto; padding-left: 20px; font-size: 12px; color: var(--text-2); line-height: 1.8; overflow-wrap: anywhere; }
@media (max-width: 760px) { .pack-search { flex-wrap: wrap; } .pack-search .ui-input { flex-basis: 100%; } .pack-dialog { max-height: calc(100vh - 24px); } }
</style>
