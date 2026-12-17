<template>
  <div>
    <div class="ui-page-head">
      <div>
        <h1>设置</h1><router-link class="ui-btn secondary" to="/settings/game">默认游戏设置</router-link>
        <p>外观、玩家身份、下载与软件更新。</p>
      </div>
    </div>

    <div class="settings-layout">
      <aside class="settings-nav">
        <button v-for="item in categories" :key="item.id" :class="{ active: category === item.id }" @click="category = item.id">
          <FcIcon :name="item.icon" :size="16" />{{ item.label }}
        </button>
      </aside>

      <section class="settings-body">
        <template v-if="category === 'appearance'">
          <div class="ui-card pad">
            <h2 class="settings-h">外观</h2>
            <p class="ui-dim" style="margin: 0 0 14px; font-size: 12px">选择界面主题。跟随系统会随操作系统外观自动切换。</p>
            <div class="theme-options">
              <button v-for="option in themeOptions" :key="option.id" :class="{ selected: theme === option.id }" @click="setTheme(option.id)">
                <span class="theme-preview" :class="option.id"></span>
                <strong>{{ option.label }}</strong>
                <small>{{ option.hint }}</small>
              </button>
            </div>
          </div>
        </template>

        <template v-else-if="category === 'identity'">
          <div class="ui-card pad">
            <h2 class="settings-h">玩家身份</h2>
            <div class="ui-field" style="margin-bottom: 14px">
              <label for="fc-display-name">显示名称</label>
              <input id="fc-display-name" v-model="displayName" class="ui-input" maxlength="32">
              <small>显示名称可以修改；游戏登录名与离线 UUID 固定，房间内不能冒用。</small>
            </div>
            <button class="ui-btn primary" :disabled="saving || !displayName.trim()" @click="save">{{ saving ? '保存中…' : '保存名称' }}</button>
            <p v-if="message" class="ui-muted" style="margin-top: 10px; font-size: 12px">{{ message }}</p>
            <p v-if="error" class="ui-error">{{ error }}</p>
            <div class="ui-divider" />
            <dl class="ui-kv">
              <dt>游戏名</dt><dd>{{ identity?.gameName ?? '—' }}</dd>
              <dt>离线 UUID</dt><dd class="ui-mono" style="font-size: 11px">{{ identity?.offlineUuid ?? '—' }}</dd>
              <dt>设备 ID</dt><dd class="ui-mono" style="font-size: 11px">{{ identity?.deviceId ?? '—' }}</dd>
            </dl>
            <div class="ui-note" style="margin-top: 14px">每台设备拥有独立身份。私钥只保存在本机，更换设备会被视为新玩家。</div>
          </div>
        </template>

        <template v-else-if="category === 'downloads'">
          <div class="ui-card pad">
            <h2 class="settings-h">下载</h2>
            <p class="ui-dim" style="margin: 0 0 14px; font-size: 12px">默认 8 路连接。网络稳定时可提高到 16 或 32；服务器限流或错误率上升时应调低。</p>
            <div class="ui-field" style="max-width: 260px">
              <label for="fc-max-sockets">最大 HTTP 连接数</label>
              <input id="fc-max-sockets" v-model.number="maxSockets" class="ui-input" type="number" min="1" max="64" step="1">
            </div>
            <button class="ui-btn primary" style="margin-top: 12px" @click="applyMaxSockets">应用</button>
            <p v-if="networkMessage" role="status" class="ui-muted">{{ networkMessage }}</p>
          </div>
        </template>

        <template v-else-if="category === 'updates'">
          <div class="ui-card pad">
            <h2 class="settings-h">软件更新</h2>
            <p class="ui-dim" style="margin: 0 0 12px; font-size: 12px">公开发布通过 GitHub 匿名检查与下载，无需登录或访问令牌。更新清单签名与下载文件 SHA-256 均须验证通过。安装会拒绝在有游戏、私人世界、整合包同步或下载任务运行时继续；Windows 使用静默安装，macOS 在无商业签名条件下校验后打开访达手动安装。</p>
            <div class="ui-field" style="max-width: 260px">
              <label for="fc-update-channel">更新渠道</label>
              <select id="fc-update-channel" :disabled="updateBusy" v-model="updateChannel" class="ui-select">
                <option value="stable">稳定版（Stable）</option>
                <option value="beta">测试版（Beta）</option>
                <option value="alpha">开发版（Alpha）</option>
              </select>
            </div>
            <label class="ui-check" style="margin: 10px 0"><input v-model="autoDownloadUpdate" type="checkbox">发现新版本后自动下载并校验</label>
            <div style="display: flex; gap: 8px; flex-wrap: wrap">
              <button class="ui-btn primary" :disabled="updateBusy" @click="checkUpdate">{{ updateBusy ? '检查中…' : '检查更新' }}</button>
              <button v-if="downloadedAsset" class="ui-btn secondary" :disabled="updateBusy" @click="installAsset">{{ updateBusy ? '处理中…' : '安装已校验的更新' }}</button>
            </div>
            <p v-if="downloadedAsset" class="ui-note" style="font-size: 11.5px">已下载：{{ downloadedPath }}</p>
            <details class="update-advanced">
              <summary>高级访问设置</summary>
              <p class="ui-dim">仅在需要提高 GitHub API 限额时使用。令牌只用于本次操作，不自动复用历史凭据。</p>
              <div class="ui-field">
                <label for="fc-update-token">可选 GitHub 只读令牌</label>
                <input id="fc-update-token" v-model="updateToken" class="ui-input" type="password" autocomplete="off" spellcheck="false" placeholder="留空使用匿名访问">
              </div>
              <button v-if="hasStoredToken" class="ui-btn ghost" :disabled="updateBusy" @click="clearUpdateToken">清除旧版保存的令牌</button>
            </details>
            <p v-if="updateMessage" role="status" class="ui-muted" style="margin-top: 10px; font-size: 12px">{{ updateMessage }}</p>
            <p v-if="updateError" role="alert" class="ui-error">{{ updateError }}</p>
            <dl v-if="updateInfo" class="ui-kv" style="margin-top: 12px">
              <dt>当前版本</dt><dd>{{ updateInfo.currentVersion }}</dd>
              <dt>最新版本</dt><dd>{{ updateInfo.latestVersion || '—' }}</dd>
              <dt>渠道</dt><dd>{{ updateInfo.channel || '—' }}</dd>
            </dl>
            <details v-if="updateInfo?.notes" class="update-advanced" open>
              <summary>更新说明</summary>
              <pre class="update-notes">{{ updateInfo.notes }}</pre>
            </details>
            <div v-if="updateInfo?.available && targetAsset" class="asset-list">
              <div v-for="asset in updateInfo.assets.filter(a => a.name === targetAsset)" :key="asset.name" class="asset-row">
                <div class="ui-grow" style="min-width: 0">
                  <strong>{{ asset.name }}</strong>
                  <span>{{ formatBytes(asset.bytes) }} · SHA-256 {{ asset.sha256.slice(0, 12) }}…</span>
                </div>
                <button v-if="downloadedAsset !== asset.name" class="ui-btn secondary" :disabled="updateBusy" @click="downloadAsset(asset.name)">下载</button>
                <button v-else class="ui-btn primary" :disabled="updateBusy" @click="installAsset">已校验 · 安装</button>
              </div>
            </div>
          </div>
        </template>

        <template v-else>
          <div class="ui-card pad">
            <h2 class="settings-h">关于 Frees Craft</h2>
            <dl class="ui-kv">
              <dt>版本</dt><dd>{{ version }}</dd>
              <dt>定位</dt><dd>私人好友联机 · 本地优先</dd>
              <dt>上游</dt><dd>XMCL（MIT）与相关开源组件</dd>
            </dl>
            <div class="ui-note" style="margin-top: 14px">
              离线私有模式不提供游戏授权。Minecraft 游戏文件需由官方或你拥有的账户合法获取。
            </div>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { autoDownloadUpdate, beginUpdateCheck, downloaded, updateBusy, updateChannel, updateVersion } from '../composables/updateNotice'
import { BaseServiceKey, FreesCraftServiceKey, FreesUpdateServiceKey, Settings } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import { useFreesCraft } from '@/composables/freesCraft'
import { setTheme, theme } from '../composables/theme'
import { selectUpdateAsset } from '../composables/updateAssets'
import FcIcon from '@/components/frees-craft/FcIcon.vue'

const service = useService(FreesCraftServiceKey)
const updateService = useService(FreesUpdateServiceKey)
const baseService = useService(BaseServiceKey)
const { state: settingsState } = useState(() => baseService.getSettings(), Settings)
const { identity, error: stateError, revalidate } = useFreesCraft()
const version = __FREES_VERSION__
const category = ref<'appearance' | 'identity' | 'downloads' | 'updates' | 'about'>('appearance')
const categories = [
  { id: 'appearance', label: '外观', icon: 'sun' },
  { id: 'identity', label: '玩家身份', icon: 'user' },
  { id: 'downloads', label: '下载', icon: 'download' },
  { id: 'updates', label: '软件更新', icon: 'refresh' },
  { id: 'about', label: '关于', icon: 'info' },
] as const
const themeOptions = [
  { id: 'dark', label: '深色', hint: '默认' },
  { id: 'light', label: '浅色', hint: '明亮界面' },
  { id: 'system', label: '跟随系统', hint: '自动切换' },
] as const
const updateToken = ref('')
const route = useRoute()
watch(() => route.query.tab, tab => { if (tab === 'updates') category.value = 'updates' }, { immediate: true })
const updateMessage = ref('')
const updateError = ref('')
const updateInfo = ref<import('@xmcl/runtime-api').FreesUpdateCheckResult | null>(null)
const hasStoredToken = ref(false)
const downloadedAsset = computed(() => downloaded.value?.name ?? '')
const downloadedPath = computed(() => downloaded.value?.path ?? '')
const targetAsset = ref('')
watch(updateChannel, () => {
  updateInfo.value = null
  targetAsset.value = ''
  updateError.value = ''
  updateMessage.value = ''
}, { flush: 'sync' })
const maxSockets = ref(8)
const networkMessage = ref('')
const displayName = ref('')
const saving = ref(false)
const message = ref('')
const error = ref('')

watch(settingsState, (value) => { if (value && value.maxSockets > 0) maxSockets.value = value.maxSockets }, { immediate: true })
watch(identity, (value) => { if (value) displayName.value = value.displayName }, { immediate: true })
watch(stateError, (value) => { if (value) error.value = value.message }, { immediate: true })
updateService.hasUpdateToken().then((value: boolean) => { hasStoredToken.value = value }).catch(() => {})
const channelLabel = (value: string) => value === 'stable' ? '稳定' : value === 'beta' ? 'Beta' : 'Alpha'

function applyMaxSockets() {
  const value = Math.max(1, Math.min(64, Math.floor(Number(maxSockets.value) || 8)))
  maxSockets.value = value
  if (!settingsState.value) { networkMessage.value = '下载设置尚未加载。'; return }
  settingsState.value.maxSocketsSet(value)
  networkMessage.value = `下载并发已设置为 ${value}。`
}
async function checkUpdate() {
  if (updateBusy.value) return
  const request = beginUpdateCheck(version)
  targetAsset.value = ''
  updateInfo.value = null
  updateBusy.value = true
  updateMessage.value = ''
  updateError.value = ''
  try {
    const result = await updateService.checkUpdate(updateToken.value.trim() || undefined, request.channel)
    if (!request.current()) return
    updateInfo.value = result
    if (result.error) updateError.value = describeUpdateError(result.error)
    else if (result.available) {
      updateMessage.value = `发现新版本 ${result.latestVersion}（当前 ${result.currentVersion}）。`
      const target = await updateService.getUpdateTarget()
      const asset = selectUpdateAsset(result.assets, target.platform, target.arch)
      if (!request.current()) return
      targetAsset.value = asset?.name ?? ''
      request.publish(result.latestVersion, targetAsset.value)
      if (asset) {
        const cached = await updateService.getDownloadedUpdate(asset.name)
        if (!request.current()) return
        if (request.accept(cached, result.latestVersion, asset.name)) {
          updateMessage.value += ' 已存在完整下载，可直接安装。'
        } else if (autoDownloadUpdate.value) {
          await downloadAsset(asset.name)
        }
      } else {
        updateError.value = '签名清单中没有适配当前平台/架构的安装包。'
      }
    } else {
      request.publish('', '')
      updateMessage.value = `已是最新版本 ${result.currentVersion}（${channelLabel(updateChannel.value)}渠道）。`
    }
  } catch (e: any) { updateError.value = e?.message ?? String(e) } finally { updateBusy.value = false }
}
function describeUpdateError(value: string) {
  const messages: Record<string, string> = {
    update_no_release: '暂时没有公开发布的版本。',
    update_repository_unavailable: '公开更新仓库暂时无法访问，请稍后重试。',
    update_rate_limited: 'GitHub 请求限额已用完，请稍后重试。',
    update_manifest_missing: '该版本尚未提供签名更新清单，请等待发布流程完成。',
    update_manifest_release_mismatch: '签名清单与发布版本不一致，已拒绝更新。',
    update_signature_invalid: '更新清单签名无效，已拒绝更新。',
    update_asset_idle_timeout: '更新下载连续 60 秒没有进展，已停止。请检查网络后重试。',
    update_asset_verify_failed: '下载文件校验失败，请重试。',
    update_asset_platform_mismatch: '该安装包不属于当前平台或架构，已拒绝安装。',
    update_channel_mismatch: '签名清单渠道与所选更新渠道不一致，已拒绝更新。',
  }
  return messages[value] ?? value
}
async function downloadAsset(name: string) {
  const expected = updateInfo.value?.latestVersion
  if (!expected || targetAsset.value !== name || expected !== updateVersion.value) {
    updateError.value = '可用版本已变化，请重新检查更新。'
    return
  }
  const request = beginUpdateCheck(version)
  updateBusy.value = true
  updateMessage.value = ''
  updateError.value = ''
  try {
    const result = await updateService.downloadUpdate(name, updateToken.value.trim() || undefined)
    if (!request.accept(result, expected, name)) {
      updateError.value = '更新结果与当前选择不一致，请重新检查。'
      return
    }
    updateMessage.value = `已下载并通过 SHA-256 校验：${result.path}。可以安全安装。`
  } catch (e: any) { updateError.value = describeUpdateError(e?.message ?? String(e)) } finally { updateBusy.value = false }
}
async function installAsset() {
  if (!downloadedAsset.value || updateBusy.value) return
  updateBusy.value = true
  updateMessage.value = ''
  updateError.value = ''
  try {
    const result = await updateService.installDownloadedUpdate(downloadedAsset.value)
    updateMessage.value = result.message
    if (result.status === 'installing') downloaded.value = null
  } catch (e: any) {
    const raw = e?.message ?? String(e)
    updateError.value = raw.includes('update_install_blocked:')
      ? `更新安装已暂缓：${raw.split('update_install_blocked:')[1]}。请先结束这些活动，更新包会保留。`
      : describeUpdateError(raw)
  } finally { updateBusy.value = false }
}
const formatBytes = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let index = 0
  let n = value
  while (n >= 1024 && index < units.length - 1) { n /= 1024; index++ }
  return `${n.toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}
async function clearUpdateToken() {
  updateBusy.value = true
  updateError.value = ''
  try {
    await updateService.clearUpdateToken()
    hasStoredToken.value = false
    updateMessage.value = '已清除保存的令牌。'
  } catch (e: any) { updateError.value = e?.message ?? String(e) } finally { updateBusy.value = false }
}
async function save() {
  saving.value = true
  message.value = ''
  error.value = ''
  try {
    await service.updateDisplayName(displayName.value.trim())
    await service.refresh()
    revalidate()
    message.value = '名称已保存。'
  } catch (e: any) { error.value = e?.message ?? String(e) } finally { saving.value = false }
}
</script>

<style scoped>
.settings-layout { display: grid; grid-template-columns: 190px minmax(0, 1fr); gap: 20px; align-items: start; }
.settings-nav { display: flex; flex-direction: column; gap: 2px; position: sticky; top: 0; }
.settings-nav button { display: flex; align-items: center; gap: 9px; height: 34px; padding: 0 10px; border: 0; border-radius: var(--radius-md); background: transparent; color: var(--text-2); font-size: 12.5px; text-align: left; }
.settings-nav button:hover { background: var(--bg-control); color: var(--text); }
.settings-nav button.active { background: var(--brand-soft); color: var(--brand); }
.settings-body { min-width: 0; max-width: 720px; }
.settings-h { margin: 0 0 12px; font-size: 17px; font-weight: 650; }
.theme-options { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.theme-options button { display: flex; flex-direction: column; gap: 6px; padding: 10px; border: 1px solid var(--border); border-radius: var(--radius-md); background: transparent; color: var(--text); text-align: left; }
.theme-options button.selected { border-color: var(--brand); background: var(--brand-soft); }
.theme-options strong { font-size: 12.5px; }
.theme-options small { color: var(--text-3); font-size: 10.5px; }
.theme-preview { display: block; height: 52px; border-radius: var(--radius-sm); border: 1px solid var(--border); }
.theme-preview.dark { background: linear-gradient(135deg, #141a24 0 55%, #202936 55%); }
.theme-preview.light { background: linear-gradient(135deg, #f7f9fc 0 55%, #ffffff 55%); }
.theme-preview.system { background: linear-gradient(135deg, #141a24 0 40%, #f7f9fc 60%); }
.update-advanced { margin-top: 16px; font-size: 12px; }
.update-advanced summary { cursor: pointer; color: var(--text-2); }
.update-advanced p { line-height: 1.6; }
.update-notes { margin: 8px 0 0; max-height: 240px; overflow: auto; padding: 10px; border: 1px solid var(--border-soft); border-radius: var(--radius-sm); background: var(--bg-window); color: var(--text-2); font: 11.5px/1.6 ui-monospace, Menlo, monospace; white-space: pre-wrap; }
.asset-list { display: flex; flex-direction: column; margin-top: 12px; }
.asset-row { display: flex; align-items: center; gap: 10px; padding: 8px 0; }
.asset-row + .asset-row { border-top: 1px solid var(--border-soft); }
.asset-row strong { display: block; font-size: 11.5px; font-family: ui-monospace, Menlo, monospace; overflow-wrap: anywhere; }
.asset-row span { display: block; color: var(--text-3); font-size: 10.5px; margin-top: 2px; }
@media (max-width: 760px) { .settings-layout { grid-template-columns: 1fr; } .settings-nav { flex-direction: row; overflow: auto; } }
</style>
