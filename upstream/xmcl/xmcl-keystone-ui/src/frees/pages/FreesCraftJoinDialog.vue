<template>
  <div class="fc-overlay" role="dialog" aria-modal="true" aria-labelledby="fc-join-title" @click.self="close">
    <div class="fc-modal">
      <div class="fc-modal-head">
        <div>
          <h2 id="fc-join-title">进入共享世界</h2>
          <p>粘贴好友给你的 FR1 邀请凭据。邀请码不是网络地址。</p>
        </div>
        <button class="fc-icon-btn" aria-label="关闭" @click="close">
          <FcIcon name="close" />
        </button>
      </div>

      <div class="fc-field">
        <label for="fc-invite-code">邀请凭据</label>
        <textarea
          id="fc-invite-code"
          v-model="code"
          class="fc-textarea"
          spellcheck="false"
          placeholder="FR1.…"
        />
        <small>凭据由房主签名，包含房间清单快照；加入后仍需在连接时通过设备认证与房主最新修订校验。</small>
      </div>

      <div class="fc-note info">
        房间不会出现在公共列表中。只有持有有效邀请的成员才能加入。
      </div>

      <p v-if="error" class="fc-error">{{ error }}</p>

      <div class="fc-modal-actions">
        <button class="fc-btn secondary" @click="close">取消</button>
        <button class="fc-btn" :disabled="joining || !code.trim()" @click="join">
          <FcIcon name="join" :size="16" />
          {{ joining ? '正在校验邀请…' : '校验并加入' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref } from 'vue'
import { FreesCraftServiceKey, type FreesCraftJoinResult } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import FcIcon from '@/components/frees-craft/FcIcon.vue'

const emit = defineEmits<{ close: []; joined: [result: FreesCraftJoinResult] }>()
const service = useService(FreesCraftServiceKey)
const code = ref('')
const joining = ref(false)
const error = ref('')

function close() {
  if (!joining.value) emit('close')
}

async function join() {
  joining.value = true
  error.value = ''
  try {
    const result = await service.joinWithInvite(code.value.trim())
    emit('joined', result)
  } catch (e: any) {
    error.value = inviteError(e?.message ?? String(e))
  } finally {
    joining.value = false
  }
}

function inviteError(message: string) {
  if (message.includes('invite_recipient_mismatch')) return '这张邀请绑定了其他设备，不能在本机使用。'
  if (message.includes('invite_expired')) return '邀请已过期，请让房主重新生成。'
  if (message.includes('invite_revoked')) return '邀请已被撤销。'
  if (message.includes('invite_manifest_missing')) return '邀请缺少房间清单，请让房主使用新版本生成。'
  if (message.includes('room_already_joined') || message.includes('room_already_owned')) return '本机已经加入了这个房间。'
  if (message.includes('game_name_reserved')) return '该游戏名已被保留，不能由新设备继承。'
  return message
}
</script>
