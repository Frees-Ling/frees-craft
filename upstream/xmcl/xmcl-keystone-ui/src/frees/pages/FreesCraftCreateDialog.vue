<template>
  <div class="fc-overlay" role="dialog" aria-modal="true" aria-labelledby="fc-create-title" @click.self="close">
    <div class="fc-modal">
      <div class="fc-modal-head">
        <div>
          <h2 id="fc-create-title">创建私人世界</h2>
          <p>房主制定规则，获授权的其他成员可负责托管。</p>
        </div>
        <button class="fc-icon-btn" aria-label="关闭" @click="close">
          <FcIcon name="close" />
        </button>
      </div>

      <div class="fc-field">
        <label for="fc-room-name">世界名称</label>
        <input id="fc-room-name" v-model="name" class="fc-input" maxlength="40" placeholder="好友共享世界">
      </div>

      <div class="fc-field">
        <label for="fc-auth-mode">身份验证模式（必选）</label>
        <select id="fc-auth-mode" v-model="authMode" class="fc-select">
          <option value="offline-private">私人离线模式 · 关闭正版验证</option>
          <option value="official-online">官方在线模式 · 需要正版账户</option>
        </select>
        <small>离线模式仍要求设备密钥与固定游戏登录名绑定；不提供游戏授权。</small>
      </div>

      <div class="fc-field">
        <label>游戏规则</label>
        <div class="fc-card" style="padding: 4px 14px">
          <label class="fc-checkline">
            <input v-model="rules.pvp" type="checkbox">
            <span class="fc-grow">允许 PVP</span>
          </label>
          <label class="fc-checkline">
            <input v-model="rules.keepInventory" type="checkbox">
            <span class="fc-grow">死亡不掉落</span>
          </label>
          <label class="fc-checkline">
            <input v-model="allowMemberHost" type="checkbox">
            <span class="fc-grow">允许授权成员托管</span>
          </label>
          <label class="fc-checkline">
            <input v-model="rules.allowCheats" type="checkbox">
            <span class="fc-grow">允许作弊（仅受权命令，不自动授予 OP）</span>
          </label>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px">
        <div class="fc-field">
          <label for="fc-difficulty">难度</label>
          <select id="fc-difficulty" v-model="rules.difficulty" class="fc-select">
            <option value="peaceful">和平</option>
            <option value="easy">简单</option>
            <option value="normal">普通</option>
            <option value="hard">困难</option>
          </select>
        </div>
        <div class="fc-field">
          <label for="fc-gamemode">游戏模式</label>
          <select id="fc-gamemode" v-model="rules.gameMode" class="fc-select">
            <option value="survival">生存</option>
            <option value="creative">创造</option>
            <option value="adventure">冒险</option>
            <option value="spectator">旁观</option>
          </select>
        </div>
      </div>

      <div class="fc-field" style="max-width: 180px">
        <label for="fc-max-players">人数上限</label>
        <input id="fc-max-players" v-model.number="rules.maxPlayers" class="fc-input" type="number" min="1" max="64">
      </div>

      <p v-if="error" class="fc-error">{{ error }}</p>

      <div class="fc-modal-actions">
        <button class="fc-btn secondary" @click="close">取消</button>
        <button class="fc-btn" :disabled="saving || !name.trim()" @click="create">
          <FcIcon name="plus" :size="16" />
          {{ saving ? '正在签名发布…' : '创建并配置' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { reactive, ref } from 'vue'
import { FreesCraftServiceKey, type FreesCraftRules, type FreesCraftRoomSummary, type FreesCraftAuthMode } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import FcIcon from '@/components/frees-craft/FcIcon.vue'

const emit = defineEmits<{ close: []; created: [room: FreesCraftRoomSummary] }>()
const service = useService(FreesCraftServiceKey)

const name = ref('好友共享世界')
const authMode = ref<FreesCraftAuthMode>('offline-private')
const allowMemberHost = ref(true)
const saving = ref(false)
const error = ref('')
const rules = reactive<FreesCraftRules>({
  pvp: false,
  allowCheats: false,
  difficulty: 'normal',
  gameMode: 'survival',
  maxPlayers: 8,
  keepInventory: true,
})

function close() {
  if (!saving.value) emit('close')
}

async function create() {
  if (!name.value.trim()) return
  saving.value = true
  error.value = ''
  try {
    const room = await service.createRoom({
      name: name.value.trim(),
      authMode: authMode.value,
      rules: { ...rules },
      hostPolicy: { allowMemberHost: allowMemberHost.value, allowMemberBackup: true },
    })
    emit('created', room)
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  } finally {
    saving.value = false
  }
}
</script>
