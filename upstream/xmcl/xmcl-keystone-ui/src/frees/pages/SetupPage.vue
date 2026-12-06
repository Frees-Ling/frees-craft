<template>
  <div class="fc-setup">
    <div class="fc-setup-card">
      <img :src="logo" alt="Frees Craft" style="width: 56px; height: 56px">
      <span class="fc-eyebrow">WELCOME TO FREES CRAFT</span>
      <h1>创建本机私人身份</h1>
      <p class="fc-muted">
        身份只保存在这台电脑。游戏登录名与离线 UUID 固定，显示昵称可以随时修改；没有云账户，也不能跨设备恢复。
      </p>
      <div class="fc-field">
        <label for="fc-setup-name">显示昵称</label>
        <input id="fc-setup-name" v-model="displayName" class="fc-input" maxlength="32" autofocus>
      </div>
      <dl class="fc-kv">
        <dt>固定游戏名</dt>
        <dd>{{ identity?.gameName ?? '生成中…' }}</dd>
        <dt>离线 UUID</dt>
        <dd class="fc-mono">{{ identity?.offlineUuid ?? '—' }}</dd>
      </dl>
      <p v-if="error" class="fc-error">{{ error }}</p>
      <button class="fc-btn" style="width: 100%; margin-top: 18px" :disabled="saving || !displayName.trim()" @click="complete">
        {{ saving ? '正在保存…' : '进入 Frees Craft' }}
      </button>
      <p class="fc-muted" style="font-size: 12px; line-height: 1.6; margin-bottom: 0">
        继续即表示你理解：私人离线模式不等于 Minecraft 游戏授权，也不会分发游戏文件。
      </p>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { FreesCraftServiceKey } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useFreesCraft } from '@/composables/freesCraft'
import logo from '@/assets/frees-craft/logo.svg'

const emit = defineEmits<{ done: [] }>()
const service = useService(FreesCraftServiceKey)
const { identity, revalidate } = useFreesCraft()
const displayName = ref('')
const saving = ref(false)
const error = ref('')

watch(identity, (value) => {
  if (value && !displayName.value) displayName.value = value.displayName
}, { immediate: true })

const ready = computed(() => Boolean(identity.value))

async function complete() {
  if (!ready.value) return
  saving.value = true
  error.value = ''
  try {
    await service.completeSetup(displayName.value.trim())
    await service.refresh()
    revalidate()
    emit('done')
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  } finally {
    saving.value = false
  }
}
</script>
