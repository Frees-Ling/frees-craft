<template>
  <div>
    <div class="fc-page-head">
      <div>
        <h1>游戏实例</h1>
        <p>复用启动器底层实例、版本与 Java 能力；实例本身仍由本机管理。</p>
      </div>
      <div class="fc-head-actions">
        <input v-model="newName" class="fc-input" style="width: 180px" maxlength="60" placeholder="实例名称">
        <select v-model="newVersion" class="fc-select" style="width: 130px">
          <option value="1.20.1">1.20.1</option>
        </select>
        <button class="fc-btn" :disabled="creating || !newName.trim()" @click="createInstance">
          <FcIcon name="download" :size="16" />
          {{ creating ? '正在下载并安装…' : '创建原版实例' }}
        </button>
      </div>
    </div>
    <p v-if="message" class="fc-note info">{{ message }}</p>
    <p v-if="createError" class="fc-error">{{ createError }}</p>

    <p v-if="error" class="fc-error">{{ error.message }}</p>
    <div v-if="isValidating && !state" class="fc-loading">正在读取本机实例…</div>

    <div v-if="instances.length" class="fc-grid">
      <article v-for="instance in instances" :key="instance.path" class="fc-card">
        <div class="fc-world-top">
          <div class="fc-world-thumb" style="background: #eaf1ff; display: grid; place-items: center">
            <FcIcon name="box" :size="28" style="color: var(--fc-primary)" />
          </div>
          <div class="fc-world-title">
            <h3>{{ instance.name || '未命名实例' }}</h3>
            <p>{{ instance.version || '未知版本' }} · {{ loaderName(instance) }}</p>
          </div>
        </div>
        <div class="fc-world-meta">
          <div>实例类型<b>{{ instance.edition === 'bedrock' ? '基岩版' : 'Java 版' }}</b></div>
          <div>最近游玩<b>{{ formatTime(instance.lastPlayedDate) }}</b></div>
        </div>
        <p class="fc-mono fc-muted" style="margin: 0; overflow-wrap: anywhere">{{ instance.path }}</p>
      </article>
    </div>

    <div v-else-if="!isValidating" class="fc-empty">
      <img :src="empty" alt="">
      <h3>还没有游戏实例</h3>
      <p>实例导入与创建入口将在游戏运行批次接入。底层安装、Java 与版本服务保持可用。</p>
    </div>

    <div class="fc-note info" style="margin-top: 16px">
      创建实例会从 Mojang 下载 Minecraft 1.20.1、依赖库与资源，并写入本机实例目录。首次安装可能耗时数分钟。
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue'
import { FreesCraftServiceKey, InstanceServiceKey, InstanceState } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import empty from '@/assets/frees-craft/illustrations/empty-world.svg'

const service = useService(InstanceServiceKey)
const frees = useService(FreesCraftServiceKey)
const { state, error, isValidating, revalidate } = useState(() => service.getSharedInstancesState(), InstanceState)
const instances = computed(() => state.value?.instances ?? [])
const newName = ref('Frees 1.20.1')
const newVersion = ref('1.20.1')
const creating = ref(false)
const createError = ref('')
const message = ref('')

async function createInstance() {
  creating.value = true
  createError.value = ''
  message.value = ''
  try {
    const path = await frees.createVanillaInstance(newName.value.trim(), newVersion.value)
    message.value = `实例已创建：${path}`
    await revalidate()
  } catch (e: any) {
    createError.value = e?.message ?? String(e)
  } finally {
    creating.value = false
  }
}

const loaderName = (instance: any) => {
  if (instance.forge) return `Forge ${instance.forge}`
  if (instance.neoForged) return `NeoForge ${instance.neoForged}`
  if (instance.fabricLoader) return `Fabric ${instance.fabricLoader}`
  if (instance.quiltLoader) return `Quilt ${instance.quiltLoader}`
  return '原版'
}
const formatTime = (value: number) => value ? new Date(value).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit' }) : '从未'
</script>
