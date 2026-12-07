<template>
  <section class="mods-panel" @dragover.prevent="dragging = true" @dragleave.self="dragging = false" @drop.prevent="dropFiles">
    <div class="mods-heading"><div><h2>本地模组 <span class="ui-muted">{{ mods.length }}</span></h2><p class="ui-note">可拖入多个 JAR。修改前请退出游戏，启用时会一并启用已安装的必需依赖。</p></div><div class="mods-actions"><button class="ui-btn secondary" :disabled="busy" @click="run(importFiles)">导入 JAR</button><button class="ui-btn secondary" :disabled="busy" @click="run(checkUpdates)">检查更新</button><button class="ui-btn ghost" @click="run(() => modsService.showDirectory(instancePath))">打开目录</button><button class="ui-btn ghost" :disabled="busy" @click="run(refresh)">刷新</button><button class="ui-btn secondary" @click="router.push({ path: '/mods', query: { instance: instancePath } })">浏览模组市场</button></div></div>
    <p v-if="dragging" class="mods-drop">放开以导入 JAR 文件</p>
    <p v-if="error || stateError" class="ui-error" role="alert">{{ error || stateError }}</p>
    <p v-for="item in parseErrors" :key="item.path" class="ui-error">无法解析 {{ item.path }}：{{ item.code }}</p>
    <p v-if="message" class="ui-note" role="status">{{ message }}</p>
    <details v-if="issueCount" class="mods-issues"><summary>发现 {{ issueCount }} 项兼容性问题，启动前请检查</summary><p v-for="[id, items] in duplicateGroups" :key="id">重复 Mod ID：{{ id }}（{{ items.map(item => item.fileName).join('、') }}）</p><p v-for="item in loaderIncompatibilities" :key="item.mod">{{ item.mod }}：加载器不兼容</p><template v-for="(items, id) in compatibility" :key="id"><p v-for="(item, index) in items.filter(detail => detail.compatible !== true)" :key="index">{{ id }} → {{ item.modId }}：{{ item.compatible === 'maybe' ? '兼容性未知' : '缺失或版本不兼容' }}；要求 {{ item.requirements }}，当前 {{ item.version || '未安装' }}</p></template></details>
    <p v-else class="ui-note">未发现已知重复或不兼容声明。没有完整依赖元数据的文件仍属于未知；此结果不保证游戏兼容。</p>
    <div v-if="updatePlans.length" class="ui-card mods-update-plans"><h3>兼容版本更新</h3><p class="ui-note">已查询 Modrinth 来源的模组；来源未知与缺少合法 API 配置的 CurseForge 不冒充已检查。更新前保存模组备份。</p><label><input v-model="releaseOnly" type="checkbox">仅正式版</label><article v-for="plan in updatePlans" :key="plan.mod.path"><label><input v-model="plan.selected" type="checkbox">{{ plan.mod.name }}：{{ plan.mod.version }} → {{ plan.version.version_number }}</label><details><summary>更新说明</summary><pre>{{ plan.version.changelog || '没有更新说明。' }}</pre></details></article><button class="ui-btn primary" :disabled="busy || !updatePlans.some(plan => plan.selected)" @click="run(prepareUpdates)">查看更新计划</button></div>
    <p v-if="hasPendingInstall" class="ui-note">存在未完成的更新，成功恢复前不会报告完成。<button class="ui-btn secondary" :disabled="busy" @click="run(resumeUpdates)">继续安装</button></p>
    <div class="mods-filters"><input v-model="query" class="ui-input" placeholder="搜索名称、Mod ID、文件名或作者" aria-label="搜索本地模组"><select v-model="filter" class="ui-select" aria-label="模组筛选"><option value="all">全部状态与来源</option><option value="enabled">已启用</option><option value="disabled">已禁用</option><option value="modrinth">Modrinth</option><option value="curseforge">CurseForge</option><option value="local">来源未知 / 本地</option></select><select v-model="groupFilter" class="ui-select" aria-label="模组分组"><option value="">全部分组</option><option v-for="name in Object.keys(groups)" :key="name">{{ name }}</option></select><select v-model="sort" class="ui-select" aria-label="模组排序"><option value="name">名称</option><option value="id">Mod ID</option><option value="updated">最近修改</option><option value="size">文件大小</option></select></div>
    <div class="mods-selection"><label><input type="checkbox" :checked="allVisibleSelected" @change="selectVisible"> 全选当前结果</label><button class="ui-btn ghost" @click="selected = invertLocalModSelection(visibleMods, selected)">反选</button><span class="ui-muted">已选 {{ selectedMods.length }}</span><div class="mods-actions"><button class="ui-btn secondary" :disabled="busy || !selectedMods.length" @click="run(() => setEnabled(true))">批量启用</button><button class="ui-btn secondary" :disabled="busy || !selectedMods.length" @click="run(() => setEnabled(false))">批量禁用</button><button class="ui-btn ghost" :disabled="busy || !selectedMods.length" @click="groupOpen = true">分组 / 标记</button><button class="ui-btn ghost" :disabled="busy || !selectedMods.length" @click="run(() => assignGroup('收藏'))">收藏</button><button class="ui-btn danger" :disabled="busy || !selectedMods.length" @click="deleteTargets = selectedMods">删除</button></div></div>
    <div v-if="isValidating && !mods.length" class="ui-empty">正在读取模组…</div>
    <div v-else-if="!visibleMods.length" class="ui-empty"><h3>{{ mods.length ? '没有匹配的模组' : '还没有模组' }}</h3><p>导入本地 JAR，或从模组市场选择兼容版本。</p></div>
    <div v-else class="ui-card mods-list"><article v-for="mod in visibleMods" :key="mod.path" class="mod-row"><input v-model="selected" type="checkbox" :value="mod.path" :aria-label="`选择 ${mod.name}`"><img v-if="mod.icon" :src="mod.icon" alt="" class="mod-icon" loading="lazy"><div v-else class="mod-icon mod-placeholder">M</div><div class="mod-copy"><strong>{{ mod.name || mod.fileName }}</strong><p>{{ mod.modId || 'Mod ID 未知' }} · {{ mod.version || '版本未知' }} · {{ size(mod.size) }}</p><p>{{ mod.authors.join('、') || '作者未知' }} · {{ mod.modLoaders.join(' / ') || '加载器未知' }} · {{ source(mod) }}<span v-if="modGroups(mod).length"> · {{ modGroups(mod).join(' / ') }}</span></p><details><summary>文件与项目</summary><p>{{ mod.fileName }}</p><p>{{ mod.description || '没有介绍。' }}</p><p>客户端 / 服务端：{{ side(mod) }}</p><div class="mods-actions"><button class="ui-btn ghost" @click="base.showItemInDirectory(mod.path)">显示文件位置</button><a v-if="projectUrl(mod)" class="ui-btn ghost" :href="projectUrl(mod)" target="_blank" rel="noopener noreferrer">项目页面</a></div></details></div><span class="ui-chip" :class="mod.enabled ? 'success' : 'plain'">{{ mod.enabled ? '启用' : '禁用' }}</span><div class="mods-actions"><button class="ui-btn ghost" :disabled="busy" @click="run(() => setEnabled(!mod.enabled, [mod]))">{{ mod.enabled ? '禁用' : '启用' }}</button><button v-if="mod.modrinth" class="ui-btn ghost" :disabled="busy" @click="run(() => openVersions(mod))">版本</button><button class="ui-btn ghost" :disabled="busy" @click="deleteTargets = [mod]">删除</button></div></article></div>
    <div v-if="versionsFor" class="ui-overlay" @click.self="versionsFor = undefined"><div class="ui-dialog" role="dialog" aria-modal="true"><div class="ui-dialog-head"><div><h2>{{ versionsFor.name }} 的兼容版本</h2><p>更换或降级前先备份，旧存档与配置不保证兼容。</p></div></div><div class="mods-delete-list"><article v-for="version in versions" :key="version.id"><strong>{{ version.version_number }} · {{ version.version_type }}</strong><p>{{ new Date(version.date_published).toLocaleDateString() }}</p><details><summary>更新说明</summary><pre>{{ version.changelog || '没有更新说明。' }}</pre></details><button class="ui-btn secondary" :disabled="busy || version.id === versionsFor.modrinth?.versionId" @click="run(() => prepareVersion(version))">{{ version.id === versionsFor.modrinth?.versionId ? '当前版本' : '选择此版本' }}</button></article></div><div class="ui-dialog-actions"><button class="ui-btn secondary" @click="versionsFor = undefined">关闭</button></div></div></div>
    <div v-if="pendingUpdate" class="ui-overlay" @click.self="pendingUpdate = undefined"><div class="ui-dialog" role="dialog" aria-modal="true"><div class="ui-dialog-head"><div><h2>确认更新计划</h2><p>共替换 {{ pendingUpdate.oldFiles.length }} 个旧文件，安装 {{ pendingUpdate.files.length }} 个文件（包含缺失依赖）。备份保存成功后才开始修改。</p></div></div><div class="mods-delete-list"><p v-for="file in pendingUpdate.files" :key="file.path">{{ file.path }}</p></div><div class="ui-dialog-actions"><button class="ui-btn secondary" :disabled="busy" @click="pendingUpdate = undefined">取消</button><button class="ui-btn primary" :disabled="busy" @click="run(applyUpdates)">备份并更新</button></div></div></div>
    <div v-if="deleteTargets.length" class="ui-overlay" @click.self="deleteTargets = []"><div class="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-mods-title"><div class="ui-dialog-head"><div><h2 id="delete-mods-title">删除 {{ deleteTargets.length }} 个模组</h2><p>将从当前实例移除以下文件；不会自动移除其他模组的依赖。此操作无法直接撤销。</p></div></div><div class="mods-delete-list"><p v-for="mod in deleteTargets" :key="mod.path">{{ mod.name }} · {{ mod.fileName }}</p></div><div class="ui-dialog-actions"><button class="ui-btn secondary" :disabled="busy" @click="deleteTargets = []">取消</button><button class="ui-btn danger" :disabled="busy" @click="run(deleteMods)">确认删除</button></div></div></div>
    <div v-if="groupOpen" class="ui-overlay" @click.self="groupOpen = false"><div class="ui-dialog" role="dialog" aria-modal="true"><div class="ui-dialog-head"><div><h2>分组与标记</h2><p>把选择的模组加入同一个分组；可使用已有名称或新建。</p></div></div><input v-model="groupName" class="ui-input" placeholder="例如：性能优化" list="local-mod-groups"><datalist id="local-mod-groups"><option v-for="name in Object.keys(groups)" :key="name">{{ name }}</option></datalist><div class="ui-dialog-actions"><button class="ui-btn secondary" @click="groupOpen = false">取消</button><button class="ui-btn secondary" :disabled="busy || !groupName.trim()" @click="run(() => removeGroup())">移出此组</button><button class="ui-btn primary" :disabled="busy || !groupName.trim()" @click="run(() => assignGroup(groupName.trim()))">保存</button></div></div></div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, toRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { RuntimeVersions } from '@xmcl/instance'
import type { ProjectVersion } from '@xmcl/modrinth'
import { clientModrinthV2 } from '@/util/clients'
import { buildLocalModUpdateManifest } from '../composables/localModUpdates'
import { BackupServiceKey, FreesCraftServiceKey, InstanceInstallServiceKey, InstanceInstallStatus, BaseServiceKey, InstanceModsGroupServiceKey, InstanceModsGroupState, InstanceModsServiceKey, LaunchServiceKey, normalizeModFileName } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import { useInstanceMods } from '@/composables/instanceMods'
import { getModSide, type ModFile } from '@/util/mod'
import { importLocalModFiles } from '../composables/localModImport'
import { filterLocalMods, invertLocalModSelection, selectedLocalMods, type LocalModFilter, type LocalModSort } from '../composables/localMods'

const props = defineProps<{ instancePath: string; runtime: RuntimeVersions }>()
const router = useRouter()
const frees = useService(FreesCraftServiceKey), installer = useService(InstanceInstallServiceKey), backups = useService(BackupServiceKey)
const modsService = useService(InstanceModsServiceKey), groupService = useService(InstanceModsGroupServiceKey), base = useService(BaseServiceKey), launchService = useService(LaunchServiceKey)
const { mods, conflicted, compatibility, loaderIncompatibilities, error: stateError, isValidating, revalidateAndWait, enable, disable, parseErrors } = useInstanceMods(toRef(props, 'instancePath'), toRef(props, 'runtime'), ref(undefined), { notifyParseErrors: false, localizeErrors: false })
const { state: groupState, revalidate: refreshGroups } = useState(() => groupService.getGroupState(props.instancePath), InstanceModsGroupState)
const groups = computed(() => groupState.value?.groups ?? {})
const { state: installStatus } = useState(() => installer.watchInstanceInstall(props.instancePath), InstanceInstallStatus)
const query = ref(''), filter = ref<LocalModFilter>('all'), sort = ref<LocalModSort>('name'), groupFilter = ref(''), selected = ref<string[]>([])
const busy = ref(false), error = ref(''), message = ref(''), dragging = ref(false), groupOpen = ref(false), groupName = ref(''), deleteTargets = ref<ModFile[]>([])
const releaseOnly = ref(true), recoveryPending = ref(false)
const hasPendingInstall = computed(() => recoveryPending.value || !!installStatus.value?.pendingFileCount || !!installStatus.value?.unresolvedFiles.length)
const versionsFor = ref<ModFile>(), versions = ref<ProjectVersion[]>([])
const updatePlans = ref<Array<{ mod: ModFile; version: ProjectVersion; selected: boolean }>>([])
const pendingUpdate = ref<ReturnType<typeof buildLocalModUpdateManifest>>()
let disposed = false
onBeforeUnmount(() => { disposed = true })
onMounted(async () => {
  try { recoveryPending.value = !!(await installer.getInstanceInstallManifest(props.instancePath)) }
  catch (e) { if (!disposed) error.value = e instanceof Error ? e.message : String(e) }
})
const selectedMods = computed(() => selectedLocalMods(mods.value, selected.value))
const visibleMods = computed(() => filterLocalMods(mods.value, query.value, filter.value, sort.value).filter(mod => !groupFilter.value || groups.value[groupFilter.value]?.files.includes(normalizeModFileName(mod.fileName))))
const allVisibleSelected = computed(() => visibleMods.value.length > 0 && visibleMods.value.every(mod => selected.value.includes(mod.path)))
const duplicateGroups = computed(() => Object.entries(conflicted.value).filter((entry): entry is [string, ModFile[]] => Array.isArray(entry[1])))
const issueCount = computed(() => duplicateGroups.value.length + loaderIncompatibilities.value.length + Object.values(compatibility.value).flat().filter(item => item.compatible !== true).length)
const size = (value: number) => value > 1048576 ? `${(value / 1048576).toFixed(1)} MB` : `${Math.ceil(value / 1024)} KB`
const source = (mod: ModFile) => mod.modrinth ? 'Modrinth' : mod.curseforge ? 'CurseForge' : '来源未知 / 本地'
const projectUrl = (mod: ModFile) => mod.modrinth ? `https://modrinth.com/mod/${encodeURIComponent(mod.modrinth.projectId)}` : mod.curseforge ? `https://www.curseforge.com/projects/${mod.curseforge.projectId}` : /^https?:\/\//.test(mod.links.home || '') ? mod.links.home : undefined
const modGroups = (mod: ModFile) => Object.entries(groups.value).filter(([, group]) => group.files.includes(normalizeModFileName(mod.fileName))).map(([name]) => name)
function side(mod: ModFile) {
  for (const loader of ['fabric', 'forge', 'neoforge', 'quilt'] as const) {
    if (mod.modLoaders.includes(loader)) {
      const result = getModSide(mod, loader)
      return ({ BOTH: '客户端与服务端', CLIENT: '仅客户端', SERVER: '仅服务端' } as Record<string, string>)[result] || '未知'
    }
  }
  return '未知'
}
function selectVisible() { selected.value = allVisibleSelected.value ? selected.value.filter(path => !visibleMods.value.some(mod => mod.path === path)) : [...new Set([...selected.value, ...visibleMods.value.map(mod => mod.path)])] }
watch(mods, () => { selected.value = selectedLocalMods(mods.value, selected.value).map(mod => mod.path) })
async function run(action: () => Promise<unknown>) {
  if (busy.value || disposed) return
  busy.value = true; error.value = ''; message.value = ''
  try { await action() } catch (e) { if (!disposed) error.value = e instanceof Error ? e.message : String(e) }
  finally { if (!disposed) busy.value = false }
}
async function ensureStopped() {
  const processes = await launchService.getGameProcesses()
  if (disposed) throw new Error('实例页面已关闭，请重试。')
  if (processes.some(process => process.options.gameDirectory === props.instancePath)) throw new Error('游戏仍在运行，请保存并退出后再修改模组。')
}
async function refresh() {
  const updated = await revalidateAndWait()
  if (!updated) throw new Error('文件状态仍在刷新，请稍后再次检查；尚未确认操作结果。')
}
async function importFiles() {
  const result = await windowController.showOpenDialog({ title: '导入本地模组', properties: ['openFile', 'multiSelections'], filters: [{ name: 'JAR 模组', extensions: ['jar'] }] })
  if (result.canceled || disposed) return
  await installFiles(result.filePaths)
}
async function installFiles(files: string[]) {
  await ensureStopped()
  const installed = await importLocalModFiles(modsService, props.instancePath, files)
  await refresh()
  message.value = `已导入 ${installed.length} 个模组文件。请检查兼容性提示。`
}
function dropFiles(event: DragEvent) {
  dragging.value = false
  const files = [...(event.dataTransfer?.files ?? [])].map(file => windowController.getPathForFile(file))
  if (files.length) run(() => installFiles(files))
}
async function setEnabled(enabled: boolean, targets = selectedMods.value) {
  await ensureStopped()
  const files = selectedLocalMods(mods.value, targets.map(mod => mod.path)).filter(mod => mod.enabled !== enabled).map(mod => mod.path)
  if (!files.length) return
  await (enabled ? enable : disable)({ path: props.instancePath, files })
  await refresh()
  message.value = '模组状态已刷新；启用时已复用本地必需依赖。'
}
async function deleteMods() {
  await ensureStopped()
  const files = selectedLocalMods(mods.value, deleteTargets.value.map(mod => mod.path)).map(mod => mod.path)
  if (!files.length) { deleteTargets.value = []; return }
  await modsService.uninstall({ path: props.instancePath, files })
  await refresh()
  if (mods.value.some(mod => files.includes(mod.path))) throw new Error('部分文件仍然存在，请检查文件占用后重试。')
  deleteTargets.value = []; message.value = `已移除 ${files.length} 个文件；请重新检查依赖。`
}
async function openVersions(mod: ModFile) {
  if (!mod.modrinth) return
  const list = await frees.getMarketVersions('mod', props.instancePath, mod.modrinth.projectId)
  if (disposed) return
  versionsFor.value = mod; versions.value = list
}
async function checkUpdates() {
  await ensureStopped()
  updatePlans.value = []
  const targets = selectedMods.value.length ? selectedMods.value : mods.value
  const failures: string[] = []
  for (const mod of targets) {
    if (!mod.modrinth) continue
    try {
      const list = await frees.getMarketVersions('mod', props.instancePath, mod.modrinth.projectId)
      const latest = list.filter(version => !releaseOnly.value || version.version_type === 'release').sort((a, b) => Date.parse(b.date_published) - Date.parse(a.date_published))[0]
      const current = list.find(version => version.id === mod.modrinth?.versionId)
      if (!current) { failures.push(`${mod.name}（当前版本记录未知）`); continue }
      if (latest && latest.id !== mod.modrinth.versionId && Date.parse(latest.date_published) > Date.parse(current.date_published)) updatePlans.value.push({ mod, version: latest, selected: true })
    } catch { failures.push(mod.name) }
    if (disposed) return
  }
  message.value = `发现 ${updatePlans.value.length} 个可更新项目。${failures.length ? `查询失败：${failures.join('、')}。` : ''}仅检查可识别的 Modrinth 来源。`
}
async function prepareVersion(version: ProjectVersion) {
  if (!versionsFor.value) return
  await prepareUpdatePlans([{ mod: versionsFor.value, version }])
  versionsFor.value = undefined
}
async function prepareUpdates() { await prepareUpdatePlans(updatePlans.value.filter(plan => plan.selected)) }
async function prepareUpdatePlans(plans: Array<{ mod: ModFile; version: ProjectVersion }>) {
  await ensureStopped()
  const dependencies: ProjectVersion[] = []
  for (const plan of plans) {
    const resolution = await frees.getMarketInstallPlan('mod', props.instancePath, plan.version.project_id, { versionId: plan.version.id, replaceProjectId: plan.version.project_id })
    const needed = resolution.files.filter(file => !file.reused && file.projectId !== plan.version.project_id)
    const resolved = await clientModrinthV2.getProjectVersionsById(needed.map(file => file.versionId))
    if (resolved.length !== needed.length) throw new Error('依赖版本解析不完整，已停止更新。')
    dependencies.push(...resolved)
  }
  pendingUpdate.value = buildLocalModUpdateManifest(plans, dependencies)
}
async function applyUpdates() {
  const plan = pendingUpdate.value
  if (!plan) return
  await ensureStopped()
  if (plan.oldFiles.some(file => !mods.value.some(mod => mod.fileName === file.path.slice(5) && mod.hash === file.hashes.sha1))) throw new Error('更新计划中的原文件已改变，请重新检查版本。')
  if (await installer.getInstanceInstallManifest(props.instancePath)) throw new Error('此实例已有待处理安装计划，请先恢复或处理后再更新。')
  const destination = await windowController.showSaveDialog({ title: '保存更新前的模组备份', defaultPath: `mods-before-update-${Date.now()}.zip`, filters: [{ name: '模组备份', extensions: ['zip'] }] })
  if (destination.canceled || !destination.filePath || disposed) return
  await ensureStopped()
  const backup = await backups.createBackup({ destinationPath: destination.filePath, includeSettings: false, includeCollections: false, includeThemes: false, instances: [{ instancePath: props.instancePath, includeMods: true, includeConfigs: false, includeSaves: false, includeResourcePacks: false, includeShaderPacks: false }] })
  await ensureStopped()
  await installer.stageInstanceFiles({ path: props.instancePath, ...plan })
  recoveryPending.value = true
  pendingUpdate.value = undefined
  try {
    await installer.applyInstanceInstallManifest(props.instancePath)
    await verifyUpdate(plan)
    updatePlans.value = []; message.value = `模组更新已完成并刷新依赖检查。备份：${backup}`
  } catch (e) { throw new Error(`更新未完成，已保留安装恢复状态及备份 ${backup}。${e instanceof Error ? e.message : String(e)}`) }
}
async function verifyUpdate(plan?: ReturnType<typeof buildLocalModUpdateManifest>) {
  await refresh()
  const status = await installer.watchInstanceInstall(props.instancePath)
  if (status.pendingFileCount || status.unresolvedFiles.length || await installer.getInstanceInstallManifest(props.instancePath)) throw new Error('仍有未安装或未解析文件，请继续恢复。')
  if (plan && plan.files.some(file => !mods.value.some(mod => mod.fileName === file.path.slice(5) && mod.hash === file.hashes.sha1))) throw new Error('更新后的文件快照尚未满足校验清单，请刷新检查。')
  recoveryPending.value = false
}
async function resumeUpdates() {
  await ensureStopped()
  await installer.applyInstanceInstallManifest(props.instancePath)
  await installer.resumeInstanceInstall(props.instancePath)
  await verifyUpdate()
  message.value = '待处理安装已恢复，文件状态已刷新。'
}
async function assignGroup(name: string) {
  const files = selectedMods.value.map(mod => normalizeModFileName(mod.fileName))
  if (!name || !files.length) return
  const current = groups.value[name]
  await groupService.updateModsGroups(props.instancePath, { ...groups.value, [name]: { ...current, color: current?.color || '', files: [...new Set([...(current?.files ?? []), ...files])] } })
  await refreshGroups(); groupOpen.value = false
}
async function removeGroup() {
  const name = groupName.value.trim(), current = groups.value[name]
  if (!current) return
  const remove = new Set(selectedMods.value.map(mod => normalizeModFileName(mod.fileName)))
  await groupService.updateModsGroups(props.instancePath, { ...groups.value, [name]: { ...current, files: current.files.filter(file => !remove.has(normalizeModFileName(file))) } })
  await refreshGroups(); groupOpen.value = false
}
</script>

<style scoped>
.mods-update-plans { padding: 14px; margin: 12px 0; }.mods-update-plans article { margin: 10px 0; font-size: 12px; }.mods-panel pre { white-space: pre-wrap; max-height: 180px; overflow: auto; font-size: 11px; }.mods-panel { position: relative; }
.mods-heading, .mods-selection, .mod-row { display: flex; align-items: center; gap: 14px; }
.mods-heading { justify-content: space-between; flex-wrap: wrap; margin-bottom: 14px; }
.mods-heading h2 { margin: 0; font-size: 17px; }.mods-heading h2 span { font-size: 13px; margin-left: 8px; }
.mods-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.mods-filters { display: flex; gap: 8px; flex-wrap: wrap; margin: 14px 0; }.mods-filters .ui-input { flex: 1; min-width: 200px; }.mods-filters .ui-select { width: auto; max-width: 200px; }
.mods-selection { flex-wrap: wrap; margin-bottom: 12px; font-size: 12px; }.mods-selection > .mods-actions { margin-left: auto; }
.mods-selection label { display: flex; align-items: center; gap: 5px; }.mods-panel input[type="checkbox"] { accent-color: var(--brand); width: 16px; height: 16px; flex: none; }
.mod-row { padding: 14px; border-bottom: 1px solid var(--border-soft); align-items: flex-start; }.mod-row:last-child { border-bottom: 0; }
.mod-icon { width: 42px; height: 42px; object-fit: contain; border-radius: var(--radius-md); flex: none; }.mod-placeholder { display: grid; place-items: center; background: var(--bg-surface-2); color: var(--text-3); }
.mod-copy { min-width: 0; flex: 1; }.mod-copy strong { font-size: 13px; overflow-wrap: anywhere; }.mod-copy p { margin: 4px 0; color: var(--text-3); font-size: 11.5px; overflow-wrap: anywhere; }.mod-copy details { margin-top: 6px; font-size: 11px; color: var(--text-2); }.mod-copy summary { cursor: pointer; }
.mods-issues { background: var(--bg-surface-2); border: 1px solid var(--border-soft); border-radius: var(--radius-md); padding: 12px; font-size: 12px; color: var(--text-2); }.mods-issues summary { cursor: pointer; color: var(--warning); }.mods-issues p { overflow-wrap: anywhere; }
.mods-drop { padding: 20px; border: 2px dashed var(--brand); border-radius: var(--radius-md); color: var(--brand); text-align: center; }.mods-delete-list { max-height: 240px; overflow: auto; padding: 0 24px; font-size: 12px; overflow-wrap: anywhere; }
@media (max-width: 900px) { .mod-row { flex-wrap: wrap; }.mod-copy { flex-basis: calc(100% - 100px); }.mod-row > .mods-actions { margin-left: auto; } }
</style>
