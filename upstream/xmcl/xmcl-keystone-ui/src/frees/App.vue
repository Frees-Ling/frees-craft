<template>
  <div class="fc-shell">
    <div class="fc-titlebar" :class="{ mac: isMac }">
      <span class="fc-titlebar-name">{{ route.meta.title ?? 'Frees Craft' }}</span>
      <div v-if="!isMac" class="fc-window-controls">
        <button aria-label="最小化" @click="controller.minimize()">–</button>
        <button aria-label="最大化" @click="controller.maximize()">□</button>
        <button aria-label="关闭" class="close" @click="controller.close()">×</button>
      </div>
    </div>

    <SetupPage v-if="needsSetup && initialized" @done="onSetupDone" />

    <div v-else-if="!initialized && !fatal" class="fc-loading-screen">
      <img :src="logo" alt="">
      <div class="fc-skeleton" style="width: 180px; height: 14px" />
      <div class="fc-skeleton" style="width: 260px; height: 10px" />
      <p class="fc-muted" style="margin: 12px 0 0">正在初始化本机身份与房间…</p>
    </div>

    <div v-else-if="fatal" class="fc-loading-screen">
      <div class="fc-fatal-icon"><FcIcon name="warning" :size="30" /></div>
      <h1 style="margin: 12px 0 6px; font-size: 22px">Frees Craft 初始化失败</h1>
      <p class="fc-muted" style="max-width: 52ch; text-align: center; line-height: 1.6">{{ fatal }}</p>
      <div style="display: flex; gap: 10px; margin-top: 16px">
        <button class="fc-btn" @click="retry">重试初始化</button>
        <button class="fc-btn secondary" @click="router.push('/diagnostics')">打开诊断</button>
      </div>
    </div>

    <div v-else class="fc-app">
      <aside class="fc-sidebar">
        <div class="fc-brand">
          <img :src="logo" alt="">
          <div>
            <strong>Frees Craft</strong>
            <span>PRIVATE PLAY</span>
          </div>
        </div>

        <div class="fc-nav-label">工作空间</div>
        <nav class="fc-nav" aria-label="Frees Craft 导航">
          <button v-for="item in nav" :key="item.path" :class="{ active: isActive(item.path) }" @click="router.push(item.path)">
            <FcIcon :name="item.icon" :size="19" />
            {{ item.label }}
          </button>
        </nav>

        <div class="fc-spacer" />
        <div style="padding: 0 10px; color: var(--fc-muted); font-size: 11px; line-height: 1.6">
          <div style="color: var(--fc-success); display: flex; align-items: center; gap: 6px; margin-bottom: 4px">
            <span style="width: 7px; height: 7px; border-radius: 50%; background: currentColor" />
            本地优先 · 私密联机
          </div>
          UI V1.1 · 状态来自本机真实服务
        </div>
        <button class="fc-identity" style="border: 0; background: transparent; text-align: left" @click="router.push('/settings')">
          <span class="fc-avatar">{{ initials }}</span>
          <span class="fc-identity-text">
            <strong>{{ identity?.displayName || identity?.gameName || '本机身份' }}</strong>
            <span>{{ identity?.gameName ?? '—' }} · 本机固定身份</span>
          </span>
          <FcIcon name="lock" :size="16" />
        </button>
      </aside>

      <main class="fc-main">
        <div v-if="stateError" class="fc-note danger" style="margin-bottom: 16px">
          无法读取本机房间状态：{{ stateError.message }}
          <button class="fc-btn ghost" style="margin-left: auto" @click="retry">重试</button>
        </div>
        <router-view v-slot="{ Component }">
          <component :is="Component" />
        </router-view>
      </main>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, onErrorCaptured, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useFreesCraft } from '@/composables/freesCraft'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import SetupPage from './pages/SetupPage.vue'
import { fatalError, reportFatal } from './fatal'
import logo from '@/assets/frees-craft/logo.svg'

const router = useRouter()
const route = useRoute()
const controller = windowController
const isMac = navigator.platform.toLowerCase().includes('mac')
const { identity, initialized, error: stateError, revalidate, state } = useFreesCraft()
const needsSetup = computed(() => initialized.value && (state.value?.needsSetup ?? false))
const fatal = computed(() => fatalError.value)
const retryCount = ref(0)

const nav = [
  { path: '/', label: '我的世界', icon: 'world' },
  { path: '/instances', label: '游戏实例', icon: 'monitor' },
  { path: '/packs', label: '整合包', icon: 'box' },
  { path: '/sync', label: '同步与备份', icon: 'refresh' },
  { path: '/resources', label: '资源中心', icon: 'archive' },
  { path: '/downloads', label: '下载中心', icon: 'download' },
  { path: '/diagnostics', label: '网络诊断', icon: 'network' },
  { path: '/settings', label: '设置', icon: 'settings' },
]

const initials = computed(() => {
  const name = identity.value?.displayName || identity.value?.gameName || 'FC'
  return name.slice(0, 2).toUpperCase()
})

function isActive(path: string) {
  return path === '/' ? route.path === '/' : route.path.startsWith(path)
}

async function retry() {
  fatalError.value = ''
  retryCount.value++
  try {
    await revalidate()
  } catch (e: any) {
    reportFatal(e)
  }
}

function onSetupDone() {
  void revalidate()
}

onErrorCaptured((error) => {
  console.error(error)
  reportFatal(error)
  return false
})

watch(stateError, (error) => {
  if (error && !initialized.value) reportFatal(error)
}, { immediate: true })

void retryCount
</script>
