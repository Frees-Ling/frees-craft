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
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref, watch } from 'vue'
import { FreesCraftServiceKey } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useFreesCraft } from '@/composables/freesCraft'
import FcIcon from '@/components/frees-craft/FcIcon.vue'

const service = useService(FreesCraftServiceKey)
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
