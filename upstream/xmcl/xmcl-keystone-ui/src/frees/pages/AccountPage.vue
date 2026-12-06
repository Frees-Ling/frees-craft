<template>
  <div>
    <div class="ui-page-head"><div><h1>账户与皮肤</h1><p>管理 Minecraft 游戏账户、资料与本地皮肤收藏。</p></div><button class="ui-btn secondary" :disabled="busy || loading" @click="run(reload)">刷新列表</button></div>
    <p class="ui-note">私人世界始终使用本机固定设备身份。此页的资料选择用于账户和皮肤操作，不改变房间身份及玩家存档。</p>
    <div v-if="error || stateError" class="ui-compact-error" role="alert">{{ error || stateError?.message }}</div>
    <p v-if="message" class="ui-note" role="status">{{ message }}</p>
    <div class="ui-tabs" role="tablist"><button class="ui-tab" :class="{ active: tab === 'accounts' }" @click="tab = 'accounts'">Minecraft 账户</button><button class="ui-tab" :class="{ active: tab === 'skins' }" @click="tab = 'skins'">本地皮肤库</button></div>
    <section v-if="tab === 'accounts'" class="account-section">
      <div class="ui-card pad"><h2>游戏启动账户</h2><label class="ui-field">单人游戏与正版房间<select v-model="launchAccountId" class="ui-select" :disabled="busy"><option value="">本机固定离线身份（默认）</option><option v-if="launchAccountId && !users.some(user => user.id === launchAccountId)" :value="launchAccountId">所选账户暂不可用，请重新选择</option><option v-for="user in users.filter(user => user.authority === AUTHORITY_MICROSOFT)" :key="user.id" :value="user.id">{{ user.profiles[user.selectedProfile]?.name || user.username }} · {{ accountStatus(user) }}</option></select></label><p class="ui-muted">账户选择需主动更改。私人离线世界继续使用设备绑定身份；正版房间还需满足房间身份规则。</p></div>
      <div class="ui-card pad"><h2>Microsoft 正版登录</h2><p v-if="!microsoftReady" class="ui-muted">此构建未配置获授权的 Microsoft 登录客户端，新增登录与 Microsoft 凭据刷新暂不可用。已保存账户仍可查看或移除。</p><p v-else class="ui-muted">通过 Microsoft 官方设备代码授权，不在启动器中输入密码。登录不会自动切换游戏启动账户；离开页面会取消等待。</p><button class="ui-btn secondary" :disabled="busy || !microsoftReady" @click="run(loginMicrosoft)">{{ loggingIn ? '等待 Microsoft 授权…' : microsoftReady ? 'Microsoft 设备代码登录' : '登录暂不可用' }}</button><div v-if="deviceCode" class="ui-note"><p>在已打开的 Microsoft 官方页面输入：<strong class="ui-mono">{{ deviceCode.userCode }}</strong></p><p>{{ deviceCode.verificationUri }}</p></div><button v-if="loggingIn" class="ui-btn ghost" @click="cancelLogin">取消登录</button></div>
      <p v-if="loading" class="ui-muted">正在加载账户…</p>
      <div v-else-if="!users.length" class="ui-empty"><h3>还没有保存的 Minecraft 账户</h3><p>这不影响使用本机固定身份进行私人离线游戏。离线模式不提供 Minecraft 游戏授权。</p></div>
      <article v-for="user in users" :key="user.id" class="ui-card pad account-row">
        <div class="account-description"><h3>{{ user.profiles[user.selectedProfile]?.name || user.username }}</h3><p class="ui-muted">{{ user.authority === AUTHORITY_MICROSOFT ? 'Microsoft' : user.authority === 'offline' ? '本地资料' : '第三方账户' }} · {{ accountStatus(user) }}</p><p class="account-username">{{ user.username }}</p>
          <label v-if="Object.keys(user.profiles).length" class="ui-field">游戏资料<select class="ui-select" :value="user.selectedProfile" :disabled="busy" @change="selectProfile(user, ($event.target as HTMLSelectElement).value)"><option v-for="profile in Object.values(user.profiles)" :key="profile.id" :value="profile.id">{{ profile.name }}</option></select></label>
          <details><summary>资料详情</summary><p class="account-id ui-mono">{{ user.profiles[user.selectedProfile]?.id || '没有可用游戏资料' }}</p><p class="ui-muted">服务：{{ user.authority }}</p></details>
        </div>
        <div class="account-actions"><button class="ui-btn secondary" :disabled="busy || selectedAccountId === user.id" @click="selectAccount(user)">{{ selectedAccountId === user.id ? '当前操作账户' : '选择资料' }}</button><button class="ui-btn ghost" :disabled="busy || (user.authority === AUTHORITY_MICROSOFT && !microsoftReady)" @click="run(() => refresh(user))">刷新凭据</button><button class="ui-btn ghost" :disabled="busy" @click="removal = { kind: 'account', id: user.id, name: user.username }">移除账户</button></div>
      </article>
    </section>
    <section v-else class="account-section">
      <div class="skin-toolbar"><label>导入模型<select v-model="importSlim" class="ui-select"><option :value="false">Steve（标准手臂）</option><option :value="true">Alex（纤细手臂）</option></select></label><button class="ui-btn primary" :disabled="busy" @click="run(importSkins)">导入 PNG 皮肤</button></div>
      <p class="ui-muted">本地收藏与正版皮肤上传分开。纹理预览不代表已应用到游戏；此页暂未提供 3D 预览。</p>
      <p v-if="skinsLoading" class="ui-muted">正在读取皮肤库…</p>
      <div v-else-if="!skins.length" class="ui-empty"><h3>皮肤库是空的</h3><p>从本机导入 PNG 文件，选择 Steve 或 Alex 模型。</p></div>
      <div class="skin-grid"><article v-for="skin in skins" :key="skin.id" class="ui-card pad skin-card"><img :src="skin.url" :alt="`${skin.name} 皮肤纹理`" class="skin-texture"><h3>{{ skin.name }}</h3><label>模型<select class="ui-select" :value="String(skin.slim)" :disabled="busy" @change="run(() => updateModel(skin, ($event.target as HTMLSelectElement).value === 'true'))"><option value="false">Steve</option><option value="true">Alex</option></select></label><button class="ui-btn secondary" :disabled="busy || !skinUploadReady" @click="uploadTarget = skin">上传至当前正版账户</button><button class="ui-btn ghost" :disabled="busy" @click="removal = { kind: 'skin', id: skin.id, name: skin.name }">移出皮肤库</button></article></div>
      <p v-if="!skinUploadReady" class="ui-muted">上传需要选择凭据未过期且允许上传皮肤的 Microsoft 游戏资料。</p>
    </section>
    <div v-if="removal" class="ui-overlay" @click.self="!busy && (removal = null)"><div class="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="remove-account-title"><div class="ui-dialog-head"><h2 id="remove-account-title">{{ removal.kind === 'account' ? '移除 Minecraft 账户？' : '移出皮肤库？' }}</h2></div><div class="ui-dialog-body"><p>{{ removal.name }}</p><p class="ui-muted">{{ removal.kind === 'account' ? '从启动器移除这份游戏账户记录，不会删除设备身份、私人世界或存档。' : '删除皮肤库内的副本，原始导入文件不受影响。' }}</p></div><div class="ui-dialog-actions"><button class="ui-btn secondary" :disabled="busy" @click="removal = null">取消</button><button class="ui-btn primary" :disabled="busy" @click="run(removeConfirmed)">确认移除</button></div></div></div>
    <div v-if="uploadTarget" class="ui-overlay" @click.self="!busy && (uploadTarget = null)"><div class="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="upload-skin-title"><div class="ui-dialog-head"><h2 id="upload-skin-title">上传正版皮肤？</h2></div><div class="ui-dialog-body"><p>将「{{ uploadTarget.name }}」上传至 {{ selectedAccount?.profiles[selectedAccount.selectedProfile]?.name }}，替换该正版账户当前皮肤。</p></div><div class="ui-dialog-actions"><button class="ui-btn secondary" :disabled="busy" @click="uploadTarget = null">取消</button><button class="ui-btn primary" :disabled="busy || !skinUploadReady" @click="run(uploadSkin)">确认上传</button></div></div></div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { AUTHORITY_MICROSOFT, LocalSkinServiceKey, UserServiceKey, UserState, type LocalSkin, type UserProfile, type AuthorityMetadata } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import { accountStatus, canUploadAccountSkin, skinImportName } from '../composables/accountManagement'

const userService = useService(UserServiceKey), skinService = useService(LocalSkinServiceKey)
const { state, error: stateError, isValidating: loading, revalidate } = useState(() => userService.getUserState(), UserState)
const users = computed(() => Object.values(state.value?.users ?? {}))
const selectedAccountId = useLocalStorage('selectedUserId', '', { writeDefaults: false })
const launchAccountId = useLocalStorage('frees-game-account', '', { writeDefaults: false })
const authorities = ref<AuthorityMetadata[]>([])
const microsoftReady = computed(() => authorities.value.some(item => item.authority === AUTHORITY_MICROSOFT && item.flow.includes('device-code')))
const loggingIn = ref(false)
const deviceCode = ref<{ userCode: string; verificationUri: string } | null>(null)
const selectedAccount = computed(() => users.value.find(user => user.id === selectedAccountId.value))
const skinUploadReady = computed(() => microsoftReady.value && canUploadAccountSkin(selectedAccount.value))
const tab = ref<'accounts' | 'skins'>('accounts'), error = ref(''), message = ref(''), busy = ref(false), skinsLoading = ref(false)
const skins = ref<LocalSkin[]>([]), importSlim = ref(false)
const removal = ref<{ kind: 'account' | 'skin'; id: string; name: string } | null>(null)
const uploadTarget = ref<LocalSkin | null>(null)
async function run(action: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true; error.value = ''; message.value = ''
  try { await action() } catch (e) { error.value = e instanceof Error ? e.message : String(e) } finally { busy.value = false }
}
async function loadSkins() {
  skinsLoading.value = true
  try { skins.value = (await skinService.getState()).skins } finally { skinsLoading.value = false }
}
async function loadAuthorities() { authorities.value = await userService.getSupportedAuthorityMetadata() }
async function reload() { await Promise.all([revalidate(), loadSkins(), loadAuthorities()]) }
function selectAccount(user: UserProfile) { selectedAccountId.value = user.id; message.value = '已选择账户，供此页资料和皮肤操作使用。' }
async function selectProfile(user: UserProfile, profileId: string) {
  await run(async () => { if (!user.profiles[profileId]) throw new Error('所选游戏资料已不存在。'); await userService.selectUserGameProfile(user, profileId); selectedAccountId.value = user.id; await revalidate(); message.value = '游戏资料已保存。' })
}
async function refresh(user: UserProfile) { await userService.refreshUser(user.id, { force: true, silent: true }); await revalidate(); message.value = '账户凭据已刷新。' }
async function importSkins() {
  const result = await windowController.showOpenDialog({ title: '导入 PNG 皮肤', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Minecraft PNG 皮肤', extensions: ['png'] }] })
  if (result.canceled) return
  let count = 0
  try {
    for (const path of result.filePaths) { await skinService.addSkin({ source: path, name: skinImportName(path), slim: importSlim.value }); count++ }
  } finally { await loadSkins(); if (count) message.value = `已导入 ${count} 张皮肤。` }
}
async function updateModel(skin: LocalSkin, slim: boolean) { await skinService.updateSkin(skin.id, { slim }); await loadSkins(); message.value = '皮肤模型已保存。' }
async function removeConfirmed() {
  const target = removal.value
  if (!target) return
  if (target.kind === 'account') {
    const user = users.value.find(user => user.id === target.id)
    if (!user) throw new Error('账户已不存在，请刷新列表。')
    await userService.removeUser(user)
    if (launchAccountId.value === user.id) launchAccountId.value = ''
    if (selectedAccountId.value === user.id) selectedAccountId.value = ''
    await revalidate()
  } else { await skinService.removeSkin(target.id); await loadSkins() }
  removal.value = null; message.value = '已移除。'
}
async function uploadSkin() {
  const user = selectedAccount.value, skin = uploadTarget.value
  if (!user || !skin || !microsoftReady.value || !canUploadAccountSkin(user)) throw new Error('当前账户不支持上传，或凭据已过期。')
  await userService.uploadSkin({ userId: user.id, gameProfileId: user.selectedProfile, skin: { url: skin.url, slim: skin.slim } })
  uploadTarget.value = null; await revalidate(); message.value = '正版皮肤上传完成。'
}
function onDeviceCode(event: { userCode: string; verificationUri: string }) {
  if (loggingIn.value) deviceCode.value = { userCode: event.userCode, verificationUri: event.verificationUri }
}
async function loginMicrosoft() {
  if (!microsoftReady.value) throw new Error('此构建未配置可用的 Microsoft 登录。')
  loggingIn.value = true; deviceCode.value = null
  try {
    const user = await userService.login({ username: '', authority: AUTHORITY_MICROSOFT, properties: { mode: 'device' } })
    selectedAccountId.value = user.id; await revalidate(); message.value = 'Microsoft 登录完成。游戏启动账户请单独选择。'
  } finally { loggingIn.value = false; deviceCode.value = null }
}
async function cancelLogin() { await userService.abortLogin() }
onMounted(() => { userService.on('device-code', onDeviceCode); void run(async () => { await Promise.all([loadSkins(), loadAuthorities()]) }) })
onBeforeUnmount(() => { userService.removeListener('device-code', onDeviceCode); if (loggingIn.value) void userService.abortLogin() })
</script>

<style scoped>
.account-section { display: grid; gap: 14px; margin-top: 18px; }
.account-section h2 { margin: 0 0 10px; font-size: 17px; }
.account-section h3 { margin: 0; font-size: 15px; overflow-wrap: anywhere; }
.account-row { display: flex; justify-content: space-between; gap: 18px; }
.account-description { min-width: 0; flex: 1; }
.account-description .ui-field { max-width: 320px; margin: 12px 0; }
.account-username, .account-id { overflow-wrap: anywhere; font-size: 12px; color: var(--text-3); }
.account-actions { display: flex; flex-wrap: wrap; align-items: start; justify-content: flex-end; gap: 8px; }
.account-description details { margin-top: 12px; font-size: 12px; color: var(--text-3); }
.skin-toolbar { display: flex; align-items: end; gap: 14px; flex-wrap: wrap; }
.skin-toolbar label, .skin-card label { display: grid; gap: 6px; font-size: 12px; color: var(--text-2); }
.skin-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(205px, 1fr)); gap: 14px; }
.skin-card { display: grid; gap: 12px; }
.skin-texture { width: 100%; aspect-ratio: 1; object-fit: contain; image-rendering: pixelated; background: var(--bg-control); border-radius: var(--radius-md); }
@media (max-width: 1000px) { .account-row { flex-direction: column; } .account-actions { justify-content: flex-start; } }
</style>
