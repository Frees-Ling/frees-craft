<template>
  <div>
    <div class="fc-page-head">
      <div>
        <h1>设置</h1>
        <p>本机身份与启动器偏好。没有云账户，也不做跨设备同步。</p>
      </div>
    </div>

    <div class="fc-cols">
      <div class="fc-card">
        <h2 class="fc-panel-title">本机身份</h2>
        <div class="fc-field">
          <label for="fc-display-name">显示昵称</label>
          <input id="fc-display-name" v-model="displayName" class="fc-input" maxlength="32">
          <small>显示昵称可以修改；游戏登录名与离线 UUID 固定，房间内不能冒用。</small>
        </div>
        <button class="fc-btn" :disabled="saving || !displayName.trim()" @click="save">
          <FcIcon name="check" :size="16" />
          {{ saving ? '保存中…' : '保存昵称' }}
        </button>
        <p v-if="message" class="fc-muted" style="margin-top: 10px">{{ message }}</p>
        <p v-if="error" class="fc-error">{{ error }}</p>

        <div class="fc-divider" />
        <dl class="fc-kv">
          <dt>游戏名</dt>
          <dd>{{ identity?.gameName ?? '—' }}</dd>
          <dt>离线 UUID</dt>
          <dd class="fc-mono">{{ identity?.offlineUuid ?? '—' }}</dd>
          <dt>设备 ID</dt>
          <dd class="fc-mono">{{ identity?.deviceId ?? '—' }}</dd>
        </dl>
      </div>

      <div class="fc-card">
        <h3 class="fc-panel-title">隐私与边界</h3>
        <div class="fc-list">
          <div class="fc-list-item">
            <div class="fc-list-icon"><FcIcon name="lock" :size="18" /></div>
            <div class="fc-grow">
              <strong>私钥不出本机</strong>
              <span>renderer 只读取公开身份；密钥由主进程受限存储</span>
            </div>
          </div>
          <div class="fc-list-item">
            <div class="fc-list-icon"><FcIcon name="users" :size="18" /></div>
            <div class="fc-grow">
              <strong>无私人大厅</strong>
              <span>只有持有邀请的成员能看到房间</span>
            </div>
          </div>
          <div class="fc-list-item">
            <div class="fc-list-icon"><FcIcon name="shield" :size="18" /></div>
            <div class="fc-grow">
              <strong>游戏授权</strong>
              <span>离线模式不等于免费授权；不提供游戏文件</span>
            </div>
          </div>
        </div>
      </div>

      <div class="fc-card">
        <h3 class="fc-panel-title">软件更新</h3>
        <p class="fc-muted" style="font-size: 12px">
          发布仓库为私有仓库。GitHub 只读令牌仅经系统安全存储保存，不写入配置、日志或发布物。
        </p>
        <div class="fc-field">
          <label for="fc-update-token">GitHub 只读令牌</label>
          <input
            id="fc-update-token"
            v-model="updateToken"
            class="fc-input"
            type="password"
            autocomplete="off"
            spellcheck="false"
            :placeholder="hasStoredToken ? '本机已保存令牌，留空则复用' : 'github_pat_… 或 ghp_…'"
          >
        </div>
        <div style="display: flex; gap: 10px; flex-wrap: wrap">
          <button class="fc-btn" :disabled="updateBusy" @click="checkUpdate">
            <FcIcon name="refresh" :size="16" />
            {{ updateBusy ? '检查中…' : '检查更新' }}
          </button>
          <button class="fc-btn ghost" :disabled="updateBusy || !updateToken.trim()" @click="saveUpdateToken">保存令牌</button>
          <button class="fc-btn ghost" :disabled="updateBusy || !hasStoredToken" @click="clearUpdateToken">清除令牌</button>
        </div>
        <p v-if="updateMessage" class="fc-muted" style="margin-top: 10px">{{ updateMessage }}</p>
        <p v-if="updateError" class="fc-error">{{ updateError }}</p>
        <dl v-if="updateInfo" class="fc-kv" style="margin-top: 10px">
          <dt>当前版本</dt>
          <dd>{{ updateInfo.currentVersion }}</dd>
          <dt>最新版本</dt>
          <dd>{{ updateInfo.latestVersion || '—' }}</dd>
          <dt>签名渠道</dt>
          <dd>{{ updateInfo.channel || '—' }}</dd>
          <dt>发布物</dt>
          <dd>{{ updateInfo.assets.length }} 个（已签名 SHA-256）</dd>
        </dl>
        <div v-if="updateInfo?.assets?.length" class="fc-list" style="margin-top: 10px">
          <div v-for="asset in updateInfo.assets" :key="asset.name" class="fc-list-item">
            <div class="fc-grow">
              <strong class="fc-mono" style="font-size: 11px; overflow-wrap: anywhere">{{ asset.name }}</strong>
              <span class="fc-mono" style="font-size: 10px">{{ asset.sha256.slice(0, 20) }}… · {{ formatBytes(asset.bytes) }}</span>
            </div>
            <button class="fc-btn ghost" :disabled="updateBusy" @click="downloadAsset(asset.name)">下载</button>
          </div>
        </div>

        <div class="fc-divider" />
        <h3 class="fc-panel-title">下载并发</h3>
        <p class="fc-muted" style="font-size: 12px">
          默认 8 路连接。网络稳定时可提高到 16 或 32；服务器限流或错误率上升时应调低。
        </p>
        <div class="fc-field">
          <label for="fc-max-sockets">最大 HTTP 连接数</label>
          <input id="fc-max-sockets" v-model.number="maxSockets" class="fc-input" type="number" min="1" max="64" step="1">
        </div>
        <button class="fc-btn secondary" :disabled="updateBusy" @click="applyMaxSockets">应用并发</button>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref, watch } from 'vue'
import { BaseServiceKey, FreesCraftServiceKey, FreesUpdateServiceKey, Settings } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import { useFreesCraft } from '@/composables/freesCraft'
import FcIcon from '@/components/frees-craft/FcIcon.vue'

const service = useService(FreesCraftServiceKey)
const updateService = useService(FreesUpdateServiceKey)
const updateToken = ref('')
const updateBusy = ref(false)
const updateMessage = ref('')
const updateError = ref('')
const updateInfo = ref<any>(null)
const hasStoredToken = ref(false)
const baseService = useService(BaseServiceKey)
const { state: settingsState } = useState(() => baseService.getSettings(), Settings)
const maxSockets = ref(8)

watch(settingsState, (value) => {
  if (value && value.maxSockets > 0) maxSockets.value = value.maxSockets
}, { immediate: true })

updateService.hasUpdateToken().then((value: boolean) => { hasStoredToken.value = value }).catch(() => {})

function applyMaxSockets() {
  const value = Math.max(1, Math.min(64, Math.floor(Number(maxSockets.value) || 8)))
  maxSockets.value = value
  settingsState.value?.maxSocketsSet(value)
  updateMessage.value = `下载并发已设置为 ${value}。`
}

async function checkUpdate() {
  updateBusy.value = true
  updateMessage.value = ''
  updateError.value = ''
  try {
    const result = await updateService.checkUpdate(updateToken.value.trim() || undefined)
    updateInfo.value = result
    if (result.error) {
      updateError.value = result.error
    } else if (result.available) {
      updateMessage.value = `发现新版本 ${result.latestVersion}（当前 ${result.currentVersion}），请从私有发布页下载并核对 SHA-256。`
    } else {
      updateMessage.value = `已是最新版本 ${result.currentVersion}。`
    }
  } catch (e: any) {
    updateError.value = e?.message ?? String(e)
  } finally {
    updateBusy.value = false
  }
}

async function downloadAsset(name: string) {
  updateBusy.value = true
  updateMessage.value = ''
  updateError.value = ''
  try {
    const result = await updateService.downloadUpdate(name, updateToken.value.trim() || undefined)
    updateInfo.value = null
    updateMessage.value = `已下载并通过 SHA-256 校验：${result.path}`
  } catch (e: any) {
    updateError.value = e?.message ?? String(e)
  } finally {
    updateBusy.value = false
  }
}

const formatBytes = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let index = 0
  let n = value
  while (n >= 1024 && index < units.length - 1) { n /= 1024; index++ }
  return `${n.toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}

async function saveUpdateToken() {
  updateBusy.value = true
  updateMessage.value = ''
  updateError.value = ''
  try {
    await updateService.setUpdateToken(updateToken.value.trim())
    hasStoredToken.value = await updateService.hasUpdateToken()
    updateToken.value = ''
    updateMessage.value = '令牌已保存到系统安全存储。'
  } catch (e: any) {
    updateError.value = e?.message ?? String(e)
  } finally {
    updateBusy.value = false
  }
}

async function clearUpdateToken() {
  updateBusy.value = true
  updateError.value = ''
  try {
    await updateService.clearUpdateToken()
    hasStoredToken.value = false
    updateMessage.value = '已清除保存的令牌。'
  } catch (e: any) {
    updateError.value = e?.message ?? String(e)
  } finally {
    updateBusy.value = false
  }
}
const { identity, error: stateError, revalidate } = useFreesCraft()
const displayName = ref('')
const saving = ref(false)
const message = ref('')
const error = ref('')

watch(identity, (value) => {
  if (value) displayName.value = value.displayName
}, { immediate: true })

watch(stateError, (value) => {
  if (value) error.value = value.message
}, { immediate: true })

async function save() {
  saving.value = true
  message.value = ''
  error.value = ''
  try {
    await service.updateDisplayName(displayName.value.trim())
    await service.refresh()
    revalidate()
    message.value = '昵称已保存。'
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  } finally {
    saving.value = false
  }
}
</script>
