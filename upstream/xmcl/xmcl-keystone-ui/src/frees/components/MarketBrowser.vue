<template>
  <section class="market-browser">
    <form class="market-search" @submit.prevent="search(0)">
      <input v-model="query" class="ui-input" aria-label="搜索项目" placeholder="搜索 Modrinth 项目">
      <select v-model="sort" class="ui-select" aria-label="排序"><option value="relevance">相关性</option><option value="downloads">下载量</option><option value="updated">最近更新</option><option value="newest">最新发布</option></select>
      <button class="ui-btn primary" :disabled="loading || !instancePath">搜索</button>
    </form>
    <div class="market-filters">
      <select v-model="category" class="ui-select" aria-label="分类"><option value="">所有分类</option><option v-for="tag in categories" :key="tag.name" :value="tag.name">{{ tag.name }}</option></select>
      <select v-model="side" class="ui-select" aria-label="运行范围"><option value="">所有运行范围</option><option value="client">客户端支持</option><option value="server">服务端支持</option></select>
      <span class="ui-muted">匹配当前实例的游戏版本与加载器</span>
    </div>
    <p v-if="error" class="ui-error" role="alert">{{ error }}</p><p v-if="message" class="ui-note" role="status">{{ message }}</p>
    <div v-if="loading" class="ui-empty" role="status">正在搜索…</div>
    <div v-else-if="!hits.length" class="ui-empty">没有匹配项目，请调整筛选后搜索。</div>
    <button v-for="hit in hits" v-else :key="hit.project_id" class="market-result" @click="showProject(hit)">
      <img v-if="hit.icon_url" :src="hit.icon_url" alt="" loading="lazy"><div><strong>{{ hit.title }}</strong><p>{{ hit.description }}</p><small>{{ hit.author }} · {{ hit.downloads.toLocaleString() }} 次下载</small></div><span>详情与版本 →</span>
    </button>
    <div class="market-pager"><button class="ui-btn secondary" :disabled="loading || !offset" @click="search(offset - pageSize)">上一页</button><span class="ui-muted">{{ offset + (hits.length ? 1 : 0) }}–{{ offset + hits.length }} / {{ total }}</span><button class="ui-btn secondary" :disabled="loading || offset + hits.length >= total" @click="search(offset + pageSize)">下一页</button></div>
    <p class="ui-muted">来源：Modrinth。CurseForge 在线服务等待合法 API 配置；本地导入仍可使用。</p>

    <Teleport to="body">
      <div v-if="selected" class="ui-overlay" @click.self="!installing && close()">
        <section class="ui-dialog market-dialog" role="dialog" aria-modal="true" aria-labelledby="market-title">
          <div class="ui-dialog-head"><h2 id="market-title">{{ selected.title }}</h2><button class="ui-btn ghost" :disabled="installing" @click="close">关闭</button></div>
          <div class="ui-dialog-body">
            <p>{{ selected.description }}</p><p class="ui-muted">{{ selected.author }} · {{ selected.downloads.toLocaleString() }} 次下载 · {{ project?.license?.name || selected.license }}</p>
            <a :href="`https://modrinth.com/${kind}/${selected.slug}`" target="_blank" rel="noopener noreferrer">打开项目页面 ↗</a>
            <details v-if="project"><summary>项目介绍与图片</summary><pre class="market-description">{{ project.body }}</pre><div class="market-gallery"><img v-for="image in project.gallery" :key="image.url" :src="image.url" :alt="image.title || ''" loading="lazy"></div></details>
            <p v-if="detailLoading" role="status">正在获取兼容版本…</p><p v-if="detailError" class="ui-error" role="alert">{{ detailError }}</p>
            <label>版本渠道<select v-model="channel" class="ui-select"><option value="">全部</option><option value="release">正式版</option><option value="beta">Beta</option><option value="alpha">Alpha</option></select></label>
            <label>安装版本<select v-model="versionId" class="ui-select"><option v-for="version in filteredVersions" :key="version.id" :value="version.id">{{ version.name }} · {{ version.version_type }} · {{ version.date_published.slice(0, 10) }}</option></select></label>
            <p v-if="!detailLoading && !versions.length" class="ui-muted">当前实例没有兼容版本。</p>
            <template v-if="chosen">
              <label>版本文件<select v-model="filename" class="ui-select"><option v-for="file in chosen.files" :key="file.filename" :value="file.filename">{{ file.filename }}{{ file.primary ? '（主文件）' : '' }} · {{ Math.ceil(file.size / 1024) }} KB</option></select></label>
              <details><summary>更新说明</summary><pre class="market-description">{{ chosen.changelog || '作者未提供更新说明。' }}</pre></details>
              <button class="ui-btn secondary" :disabled="planning || installing" @click="previewPlan">{{ planning ? '解析依赖中…' : '解析安装计划' }}</button>
            </template>
            <section v-if="plan" class="market-plan"><h3>安装计划</h3><ul><li v-for="file in plan.files" :key="file.versionId">{{ file.name }} · {{ file.filename }}{{ file.reused ? '（复用已安装版本）' : '' }}</li></ul>
              <label v-for="optional in plan.optional" :key="optional.projectId" class="market-optional"><input v-model="optionalProjects" type="checkbox" :value="optional.projectId" @change="plan = undefined">可选依赖 {{ optional.projectId }}（勾选后重新解析）</label>
              <p class="ui-note">依赖信息来自 Modrinth；未声明的兼容关系仍属未知。下载、进度与文件校验使用现有启动器服务。</p>
            </section>
          </div>
          <div class="ui-dialog-actions"><button class="ui-btn secondary" :disabled="installing" @click="close">返回</button><button class="ui-btn primary" :disabled="!plan || planning || installing" @click="install">{{ installing ? '安装中…' : '确认安装' }}</button></div>
        </section>
      </div>
    </Teleport>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { Project, ProjectVersion } from '@xmcl/modrinth'
import type { RuntimeVersions } from '@xmcl/instance'
import { getModrinthModLoaders } from '@/util/modrinth'
import { FreesCraftServiceKey, getModrinthPrimaryFile } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { clientModrinthV2 as client } from '@/util/clients'
const props = defineProps<{ kind: 'mod' | 'resourcepack' | 'shader'; instancePath: string; runtime: RuntimeVersions }>()
const emit = defineEmits<{ installed: [] }>()
const frees = useService(FreesCraftServiceKey)
type Hit = Awaited<ReturnType<typeof client.searchProjects>>['hits'][number]
type Plan = Awaited<ReturnType<typeof frees.getMarketInstallPlan>>
const query = ref(''), sort = ref<'relevance' | 'downloads' | 'updated' | 'newest'>('relevance'), category = ref(''), side = ref('')
const tags = ref<Awaited<ReturnType<typeof client.getCategoryTags>>>([])
const categories = computed(() => tags.value.filter(tag => tag.project_type === props.kind))
const hits = ref<Hit[]>([]), total = ref(0), offset = ref(0), pageSize = 20
const loading = ref(false), error = ref(''), message = ref('')
const selected = ref<Hit>(), project = ref<Project>(), versions = ref<ProjectVersion[]>([]), versionId = ref(''), filename = ref(''), channel = ref('')
const optionalProjects = ref<string[]>([]), plan = ref<Plan>(), detailLoading = ref(false), planning = ref(false), installing = ref(false), detailError = ref('')
const filteredVersions = computed(() => versions.value.filter(version => !channel.value || version.version_type === channel.value))
const chosen = computed(() => filteredVersions.value.find(version => version.id === versionId.value))
let searchGeneration = 0, detailGeneration = 0, planGeneration = 0
async function search(next = 0) {
  const generation = ++searchGeneration
  loading.value = true; error.value = ''
  try {
    const facets = [[`project_type:${props.kind}`]]
    if (props.runtime.minecraft) facets.push([`versions:${props.runtime.minecraft}`])
    if (props.kind === 'mod') {
      const loaders = getModrinthModLoaders(props.runtime).map(name => `categories:${name}`)
      if (loaders.length) facets.push(loaders)
    }
    if (category.value) facets.push([`categories:${category.value}`])
    if (side.value) facets.push([`${side.value}_side:required`, `${side.value}_side:optional`])
    const result = await client.searchProjects({ query: query.value.trim(), index: sort.value, limit: pageSize, offset: Math.max(0, next), facets: JSON.stringify(facets) })
    if (generation !== searchGeneration) return
    hits.value = result.hits; total.value = result.total_hits; offset.value = result.offset
  } catch (e: any) { if (generation === searchGeneration) error.value = e?.message || String(e) } finally { if (generation === searchGeneration) loading.value = false }
}
async function showProject(hit: Hit) {
  const generation = ++detailGeneration
  selected.value = hit; project.value = undefined; versions.value = []; plan.value = undefined; optionalProjects.value = []; detailLoading.value = true; detailError.value = ''; channel.value = ''
  try {
    const [info, list] = await Promise.all([client.getProject(hit.project_id), frees.getMarketVersions(props.kind, props.instancePath, hit.project_id)])
    if (generation !== detailGeneration) return
    project.value = info; versions.value = list; versionId.value = (list.find(item => item.version_type === 'release') || list[0])?.id || ''
  } catch (e: any) { if (generation === detailGeneration) detailError.value = e?.message || String(e) } finally { if (generation === detailGeneration) detailLoading.value = false }
}
function close() { ++detailGeneration; ++planGeneration; selected.value = undefined; plan.value = undefined; planning.value = false }
async function previewPlan() {
  if (!selected.value || !chosen.value) return
  const generation = ++planGeneration
  planning.value = true; detailError.value = ''; plan.value = undefined
  try {
    const result = await frees.getMarketInstallPlan(props.kind, props.instancePath, selected.value.project_id, { versionId: versionId.value, filename: filename.value, optionalProjects: optionalProjects.value })
    if (generation === planGeneration) plan.value = result
  } catch (e: any) { if (generation === planGeneration) detailError.value = e?.message || String(e) } finally { if (generation === planGeneration) planning.value = false }
}
async function install() {
  if (!selected.value || !plan.value) return
  installing.value = true; detailError.value = ''
  try {
    const files = await frees.installMarket(props.kind, props.instancePath, selected.value.project_id, { versionId: versionId.value, filename: filename.value, optionalProjects: optionalProjects.value })
    message.value = files.length ? `已完成 ${files.length} 个文件的安装。` : '此计划中的版本均已安装。'; emit('installed'); close()
  } catch (e: any) { detailError.value = e?.message || String(e) } finally { installing.value = false }
}
watch(chosen, value => { filename.value = value ? getModrinthPrimaryFile(value)?.filename || '' : ''; plan.value = undefined; ++planGeneration; planning.value = false })
watch(filename, () => { plan.value = undefined; ++planGeneration; planning.value = false })
watch(channel, () => { if (!chosen.value) versionId.value = filteredVersions.value[0]?.id || '' })
watch(() => [props.kind, props.instancePath], () => { close(); void search(0) })
onMounted(() => { void search(0); void client.getCategoryTags().then(result => { tags.value = result }).catch(() => {}) })
</script>

<style scoped>
.market-search,.market-filters,.market-pager { display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-bottom:14px; }
.market-search input { flex:1; min-width:180px; }.market-search select,.market-filters select { width:auto; }.market-pager { justify-content:center; margin-top:18px; }
.market-result { display:flex; align-items:center; gap:14px; width:100%; border:0; border-bottom:1px solid var(--border-soft); padding:16px 4px; background:transparent; color:var(--text); text-align:left; }.market-result:hover { background:var(--bg-control); }.market-result img { width:48px; height:48px; border-radius:var(--radius-md); object-fit:cover; }.market-result div { flex:1; min-width:0; }.market-result p { margin:5px 0; color:var(--text-2); }.market-result small,.market-result>span { color:var(--text-3); }
.market-dialog { width:min(780px,calc(100vw - 32px)); }.market-dialog label { display:block; margin:14px 0; }.market-dialog label select { margin-top:6px; }.market-description { white-space:pre-wrap; overflow-wrap:anywhere; font:inherit; max-height:250px; overflow:auto; color:var(--text-2); }.market-gallery { display:flex; gap:10px; overflow:auto; }.market-gallery img { max-height:150px; max-width:90%; object-fit:contain; }.market-plan { margin-top:18px; border-top:1px solid var(--border-soft); }.market-optional input { margin-right:8px; }
</style>
