<template>
  <div class="ui-app">
    <div class="ui-titlebar" :class="{ mac: isMac }">
      <span class="ui-titlebar-name">FREES CRAFT</span>
      <div v-if="!isMac" class="ui-window-controls">
        <button aria-label="最小化" @click="controller.minimize()">–</button>
        <button aria-label="最大化" @click="controller.maximize()">□</button>
        <button aria-label="关闭" class="close" @click="controller.close()">×</button>
      </div>
    </div>

    <SetupPage v-if="needsSetup && initialized" @done="onSetupDone" />

    <div v-else-if="!initialized && !fatal" class="ui-loading-screen" role="status">
      <img :src="logo" alt="">
      <div class="ui-skeleton" style="width: 180px; height: 12px; margin-top: 8px" />
      <div class="ui-skeleton" style="width: 250px; height: 9px" />
      <p class="ui-muted" style="margin: 10px 0 0; font-size: 12px">正在准备本机游戏环境…</p>
    </div>

    <div v-else-if="fatal" class="ui-loading-screen" role="alert">
      <div class="ui-fatal-mark"><FcIcon name="warning" :size="26" /></div>
      <h1 style="margin: 10px 0 4px; font-size: 19px">启动失败</h1>
      <p class="ui-muted">无法加载启动器。请重试；如果仍然失败，请查看诊断信息。</p>
      <p v-if="showDetails" class="ui-note danger" style="max-width: 56ch; overflow-wrap: anywhere">{{ safeTaskError(fatal) }}</p>
      <div style="display: flex; gap: 8px; margin-top: 10px">
        <button class="ui-btn primary" @click="retry">重试</button>
        <button class="ui-btn secondary" @click="showDetails = !showDetails" :aria-expanded="showDetails">诊断信息</button>
      </div>
    </div>

    <div v-else class="ui-shell" :class="{ collapsed: collapsed }">
      <aside class="ui-sidebar">
        <div class="ui-sidebar-head">
          <img :src="logo" alt="">
          <div class="brand-text">
            <strong>Frees Craft</strong>
            <span>PRIVATE PLAY</span>
          </div>
          <button
            class="ui-icon-btn"
            style="margin-left: auto"
            :aria-label="collapsed ? '展开侧边栏' : '收起侧边栏'"
            @click="toggleSidebar"
          >
            <FcIcon name="chevron" :size="15" :style="{ transform: collapsed ? 'rotate(180deg)' : '' }" />
          </button>
        </div>

        <div v-for="group in navGroups" :key="group.label" class="ui-nav-group">
          <div class="ui-nav-label">{{ group.label }}</div>
          <button
            v-for="item in group.items"
            :key="item.path"
            class="ui-nav-item"
            :class="{ active: isActive(item.path) }"
            :title="item.label"
            :aria-label="item.label"
            :aria-current="isActive(item.path) ? 'page' : undefined"
            @click="router.push(item.path)"
          >
            <FcIcon :name="item.icon" :size="17" />
            <span>{{ item.label }}</span>
          </button>
        </div>

        <div class="ui-sidebar-spacer" />

        <div class="ui-sidebar-foot">
          <button class="ui-profile" @click="router.push('/settings')">
            <span class="ui-avatar">{{ initials }}</span>
            <span class="ui-profile-text">
              <strong>{{ identity?.displayName || identity?.gameName || '本机玩家' }}</strong>
              <span>{{ connectionStatus }}</span>
            </span>
          </button>
          <div class="ui-version">Frees Craft {{ version }}</div>
        </div>
      </aside>

      <main class="ui-main">
        <header class="ui-topbar">
          <div class="ui-topbar-left">
            <button class="ui-icon-btn" aria-label="后退" @click="router.back()"><FcIcon name="back" :size="15" /></button>
            <button class="ui-icon-btn" aria-label="前进" style="transform: rotate(180deg)" @click="router.forward()"><FcIcon name="back" :size="15" /></button>
            <span class="ui-breadcrumb">{{ route.meta.title ?? 'Frees Craft' }}</span>
          </div>
          <div class="ui-topbar-right">
            <button
              class="ui-download-indicator"
              :class="{ active: !!activeTask }"
              title="下载中心"
              @click="router.push('/downloads')"
            >
              <FcIcon name="download" :size="14" />
              <template v-if="activeTask">{{ activeTaskText }}</template>
              <template v-else>下载</template>
            </button>
            <button v-if="updateVersion" class="ui-chip brand" style="border: 0; cursor: pointer" @click="router.push('/settings?tab=updates')">
              {{ downloaded ? '新版本已下载' : `新版本 ${updateVersion}` }}
            </button>
            <button class="ui-icon-btn" :aria-label="theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'" @click="toggleTheme">
              <FcIcon :name="theme === 'dark' ? 'sun' : 'moon'" :size="15" />
            </button>
          </div>
        </header>
        <LaunchPreparationBar v-for="item in state?.launchPreparations" :key="item.id" :item="item" />

        <div v-if="componentError" class="ui-compact-error" style="margin: 10px 22px 0">
          <FcIcon name="warning" :size="15" />
          <span style="flex: 1">页面渲染出错：{{ safeTaskError(componentError) }}</span>
          <button class="ui-btn ghost" style="height: 26px" @click="recoverPage">重新加载页面</button>
          <button class="ui-btn ghost" style="height: 26px" @click="router.push('/diagnostics')">诊断</button>
        </div>
        <div v-else-if="stateError" class="ui-compact-error" style="margin: 10px 22px 0">
          <FcIcon name="warning" :size="15" />
          <span style="flex: 1">无法读取本机状态：{{ stateError.message }}</span>
          <button class="ui-btn ghost" style="height: 26px" @click="retry">重试</button>
        </div>

        <div ref="scrollArea" class="ui-scroll">
          <div class="ui-page">
            <router-view v-slot="{ Component }">
              <component :is="Component" />
            </router-view>
          </div>
        </div>
      </main>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, inject, onErrorCaptured, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { FreesUpdateServiceKey } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useFreesCraft } from '@/composables/freesCraft'
import { kDownloadCenter } from './composables/downloadCenter'
import { applyStoredTheme, theme, toggleTheme } from './composables/theme'
import { autoDownloadUpdate, beginUpdateCheck, downloaded, readUpdateCache, updateBusy, updateChannel, updateVersion } from './composables/updateNotice'
import { safeTaskError } from './composables/taskPresentation'
import { selectUpdateAsset } from './composables/updateAssets'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import SetupPage from './pages/SetupPage.vue'
import LaunchPreparationBar from './components/LaunchPreparationBar.vue'
import { fatalError, reportFatal } from './fatal'
import logo from '@/assets/frees-craft/logo.svg'

const router = useRouter()
const route = useRoute()
const controller = windowController
const isMac = navigator.platform.toLowerCase().includes('mac')
const { identity, initialized, error: stateError, revalidate, state } = useFreesCraft()
const updateService = useService(FreesUpdateServiceKey)
const needsSetup = computed(() => initialized.value && (state.value?.needsSetup ?? false))
const fatal = computed(() => fatalError.value)
const showDetails = ref(false)
const componentError = ref('')
const collapsed = ref(false)
try { collapsed.value = localStorage.getItem('frees-sidebar-collapsed') === '1' } catch { /* Optional preference. */ }
const version = __FREES_VERSION__
const downloads = inject(kDownloadCenter)!
const activeTask = computed(() => downloads.running.value[0])
let disposed = false
let updateTimer: ReturnType<typeof setTimeout> | undefined
let updateFailures = 0
const UPDATE_CHECK_BASE_MS = 30 * 60 * 1000

const navGroups = [
  {
    label: '游戏',
    items: [
      { path: '/', label: '首页', icon: 'home' },
      { path: '/instances', label: '游戏库', icon: 'monitor' },
      { path: '/running', label: '运行中的游戏', icon: 'play' },
      { path: '/worlds', label: '私人世界', icon: 'users' },
    ],
  },
  {
    label: '发现',
    items: [
      { path: '/mods', label: '模组市场', icon: 'box' },
      { path: '/packs', label: '整合包', icon: 'box' },
      { path: '/resources', label: '资源中心', icon: 'archive' },
    ],
  },
  {
    label: '系统',
    items: [
      { path: '/downloads', label: '下载中心', icon: 'download' },
      { path: '/storage', label: '备份与存储', icon: 'archive' },
      { path: '/accounts', label: '账户与皮肤', icon: 'users' },
      { path: '/java', label: 'Java 管理', icon: 'settings' },
      { path: '/settings', label: '设置', icon: 'settings' },
    ],
  },
]

const initials = computed(() => {
  const name = identity.value?.displayName || identity.value?.gameName || 'FC'
  return name.slice(0, 2).toUpperCase()
})
const connectionStatus = computed(() => {
  if (state.value?.sessionStatus === 'authorized') return '联机中'
  if (state.value?.serverStatus === 'running') return '正在托管世界'
  return '本地模式'
})
const activeTaskText = computed(() => `下载中 · ${downloads.running.value.length} 个任务`)

function isActive(path: string) {
  if (path === '/instances' && route.path.startsWith('/instance/')) return true
  if (path === '/worlds' && route.path.startsWith('/room/')) return true
  return route.path === path || (path !== '/' && route.path.startsWith(path + '/'))
}

function toggleSidebar() {
  collapsed.value = !collapsed.value
  try { localStorage.setItem('frees-sidebar-collapsed', collapsed.value ? '1' : '0') } catch { /* Optional preference. */ }
}

async function retry() {
  fatalError.value = ''
  componentError.value = ''
  if (!state.value) { location.reload(); return }
  try {
    await revalidate()
  } catch (e: any) {
    reportFatal(e)
  }
}

function recoverPage() {
  componentError.value = ''
  router.go(0)
}

function onSetupDone() {
  void revalidate()
}

function scheduleUpdateCheck() {
  if (disposed) return
  if (updateTimer) clearTimeout(updateTimer)
  const backoff = Math.min(2 * 60 * 60 * 1000, UPDATE_CHECK_BASE_MS * 2 ** Math.min(updateFailures, 2))
  // Deterministic-ish jitter keeps clients from stampeding GitHub at :00.
  const jitter = Math.floor((Math.random() - 0.5) * 8 * 60 * 1000)
  updateTimer = setTimeout(() => { void checkUpdateQuietly() }, Math.max(10 * 60 * 1000, backoff + jitter))
}

async function checkUpdateQuietly() {
  if (disposed || updateBusy.value) { scheduleUpdateCheck(); return }
  const request = beginUpdateCheck(version)
  try {
    const cached = readUpdateCache(version, UPDATE_CHECK_BASE_MS)
    if (cached) {
      request.publish(cached.version, cached.assetName, true)
      if (cached.version && cached.assetName) {
        request.accept(await updateService.getDownloadedUpdate(cached.assetName), cached.version, cached.assetName)
      }
      return
    }
    const result = await updateService.checkUpdate(undefined, request.channel)
    if (!request.current() || disposed) return
    if (result.error) { updateFailures++; return }
    updateFailures = 0
    if (!result.available) { request.publish('', ''); return }
    const target = await updateService.getUpdateTarget()
    const asset = selectUpdateAsset(result.assets, target.platform, target.arch)
    request.publish(result.latestVersion, asset?.name ?? '')
    if (!asset || !request.current() || disposed) return
    const record = await updateService.getDownloadedUpdate(asset.name)
    if (!request.accept(record, result.latestVersion, asset.name)
      && request.current() && !disposed && autoDownloadUpdate.value) {
      const verified = await updateService.downloadUpdate(asset.name)
      request.accept(verified, result.latestVersion, asset.name)
    }
  } catch {
    if (request.current()) updateFailures++
  } finally { scheduleUpdateCheck() }
}

watch(updateChannel, () => {
  updateFailures = 0
  if (updateTimer) clearTimeout(updateTimer)
  updateTimer = setTimeout(() => { void checkUpdateQuietly() }, 1000)
})

onErrorCaptured((error) => {
  console.error(error)
  componentError.value = error instanceof Error ? error.message : String(error)
  return false
})

const scrollArea = ref<HTMLElement>()
watch(() => route.path, () => {
  componentError.value = ''
  if (scrollArea.value) scrollArea.value.scrollTop = 0
})
watch(stateError, (error) => {
  if (error && !initialized.value) reportFatal(error)
}, { immediate: true })

onMounted(() => {
  applyStoredTheme()
  void checkUpdateQuietly()
})
onUnmounted(() => { disposed = true; if (updateTimer) clearTimeout(updateTimer) })

</script>
