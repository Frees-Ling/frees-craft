<template>
  <div>
    <div class="ui-page-head">
      <div>
        <h1>继续游戏</h1>
        <p>你的游戏库与私人世界，随时可以继续。</p>
      </div>
      <div class="ui-page-actions">
        <button class="ui-btn secondary" @click="showJoin = true"><FcIcon name="join" :size="15" />接受邀请</button>
        <button class="ui-btn primary" @click="router.push('/instances?install=1')"><FcIcon name="plus" :size="15" />创建游戏</button>
      </div>
    </div>

    <p v-if="launchError" role="alert" class="ui-note danger" style="margin-bottom: 14px">{{ launchError }}</p>
    <p v-if="invalidRooms.length" class="ui-note danger" style="margin-bottom: 14px">
      有 {{ invalidRooms.length }} 个本地房间未通过签名校验，已暂停显示。
    </p>

    <div v-if="libraryError" class="ui-note danger" role="alert">游戏库读取失败。<button class="ui-btn secondary" @click="reloadLibrary">重新加载</button></div>
    <p v-else-if="!instanceState" class="ui-muted" role="status">正在读取游戏库…</p>
    <section v-else-if="recent" class="continue-card">
      <div class="continue-art">
        <img :src="coverFor(recent)" alt="">
      </div>
      <div class="continue-body">
        <span class="ui-chip brand">{{ recent.lastPlayedDate ? '最近游玩' : '尚未游玩' }}</span>
        <h2>{{ recent.name || '未命名游戏' }}</h2>
        <p>{{ recent.version || recent.runtime?.minecraft || '未知版本' }} · {{ loaderName(recent) }}<template v-if="recent.lastPlayedDate"> · {{ relativeTime(recent.lastPlayedDate) }}</template></p>
        <div class="continue-actions">
          <button class="ui-btn primary lg" :disabled="!!launching" @click="launch(recent.path)">
            <FcIcon name="play" :size="17" />
            {{ launching === recent.path ? '正在启动…' : '启动游戏' }}
          </button>
          <button class="ui-btn secondary lg" @click="manage(recent)">管理游戏</button>
          <button class="ui-icon-btn" :aria-label="`更多操作：${recent.name}`" aria-haspopup="menu" @click.stop="openMenu(recent, $event)"><FcIcon name="more" :size="17" /></button>
        </div>
      </div>
    </section>

    <div v-else class="ui-empty" style="margin-bottom: 8px">
      <img :src="emptyWorld" alt="">
      <h3>还没有游戏实例</h3>
      <p>安装 Minecraft 原版或带 Fabric、Forge、NeoForge 的实例，然后从这里开始游戏。</p>
      <button class="ui-btn primary" style="margin-top: 8px" @click="router.push('/instances?install=1')">安装游戏</button>
    </div>

    <div class="ui-section">
      <h2>游戏库</h2>
      <span class="muted">{{ instances.length }} 个实例</span>
      <button class="ui-btn ghost" style="margin-left: auto; height: 28px" @click="router.push('/instances')">查看全部</button>
    </div>

    <div v-if="instances.length" class="game-row">
      <article v-for="instance in instances.slice(0, 4)" :key="instance.path" class="game-tile" @click="launch(instance.path)">
        <div class="game-tile-art">
          <img :src="coverFor(instance)" alt="">
          <button class="ui-btn primary game-play" :aria-label="`启动游戏：${instance.name || '未命名游戏'}`" :disabled="!!launching" @click.stop="launch(instance.path)">
            <FcIcon name="play" :size="16" />
          </button>
        </div>
        <div class="game-tile-body">
          <div class="home-game-heading"><strong>{{ instance.name || '未命名游戏' }}</strong><button class="ui-icon-btn" :aria-label="`更多操作：${instance.name}`" aria-haspopup="menu" @click.stop="openMenu(instance, $event)"><FcIcon name="more" :size="16" /></button></div>
          <span>{{ instance.version || instance.runtime?.minecraft || '未知版本' }} · {{ loaderName(instance) }}</span>
        </div>
      </article>
    </div>

    <div class="ui-section">
      <h2>私人世界</h2>
      <span class="muted">{{ rooms.length }} 个世界</span>
      <button class="ui-btn ghost" style="margin-left: auto; height: 28px" @click="router.push('/worlds')">查看全部</button>
    </div>

    <div v-if="rooms.length" class="world-row">
      <article v-for="(room, index) in rooms.slice(0, 3)" :key="room.roomId" class="world-tile" role="button" tabindex="0" @keydown.enter.prevent="openRoom(room.roomId)" @keydown.space.prevent="openRoom(room.roomId)" @click="openRoom(room.roomId)">
        <div class="world-tile-art">
          <img :src="illustration(index)" alt="">
        </div>
        <div class="world-tile-body">
          <strong>{{ room.name }}</strong>
          <span>{{ room.authMode === 'official-online' ? '正版认证' : '私人离线' }} · {{ room.memberCount }} 位成员</span>
          <span class="ui-chip" :class="room.provisional ? 'warning' : 'plain'">{{ room.provisional ? '等待确认' : room.localRole === 'owner' ? '房主' : '成员' }}</span>
        </div>
      </article>
    </div>
    <div v-else class="ui-note" style="display: flex; align-items: center; gap: 12px">
      还没有私人世界。创建一个，邀请好友一起玩。
      <button class="ui-btn secondary" style="margin-left: auto" @click="router.push('/worlds')">创建世界</button>
    </div>

    <InstanceActionsMenu v-if="menuTarget && menuAnchor" :anchor="menuAnchor" :items="homeMenuItems" @action="menuAction" @close="menuTarget = undefined" />
    <InstanceDeleteDialog v-if="deleteTarget" :instance="deleteTarget" @close="deleteTarget = undefined" />
    <FreesCraftJoinDialog v-if="showJoin" @close="showJoin = false" @joined="onJoined" />
  </div>
</template>

<script lang="ts" setup>
import { readGameAccountSelection, formatGameAccountLaunchError } from '../composables/accountSelection'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { BaseServiceKey, FreesCraftServiceKey, InstanceServiceKey, InstanceState, type FreesCraftJoinResult } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import { useFreesCraft } from '@/composables/freesCraft'
import InstanceActionsMenu from '../components/InstanceActionsMenu.vue'
import InstanceDeleteDialog from '../components/InstanceDeleteDialog.vue'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import FreesCraftJoinDialog from './FreesCraftJoinDialog.vue'
import emptyWorld from '@/assets/frees-craft/illustrations/empty-world.svg'
import mountain from '@/assets/frees-craft/illustrations/mountain-world.svg'
import forest from '@/assets/frees-craft/illustrations/forest-world.svg'

const router = useRouter()
const frees = useService(FreesCraftServiceKey)
const instanceService = useService(InstanceServiceKey)
const libraryRevision = ref(0)
const { state: instanceState, error: libraryError } = useState(() => {
  void libraryRevision.value
  return instanceService.getSharedInstancesState()
}, InstanceState)
function reloadLibrary() { libraryRevision.value++ }
const { rooms, invalidRooms, revalidate } = useFreesCraft()
const showJoin = ref(false)
const baseService = useService(BaseServiceKey)
type HomeInstance = { path: string; name?: string }
const menuTarget = ref<HomeInstance>(), deleteTarget = ref<HomeInstance>(), menuAnchor = ref<HTMLElement>()
const homeMenuItems = [{ id: 'manage', label: '管理实例', icon: 'settings' }, { id: 'directory', label: '打开目录', icon: 'folder' }, { id: 'delete', label: '删除实例', icon: 'trash', danger: true }]
function openMenu(instance: HomeInstance, event: MouseEvent) { menuTarget.value = instance; menuAnchor.value = event.currentTarget as HTMLElement }
function manage(instance: HomeInstance) { void router.push(`/instance/${encodeURIComponent(instance.path)}`) }
function menuAction(action: string) {
  const target = menuTarget.value
  if (!target) return
  if (action === 'delete') deleteTarget.value = target
  else if (action === 'manage') manage(target)
  else if (action === 'directory') void baseService.openDirectory(target.path).catch(e => { launchError.value = e instanceof Error ? e.message : String(e) })
}
const launching = ref('')
const launchError = ref('')

const instances = computed(() => {
  const list = [...(instanceState.value?.instances ?? [])]
  return list.sort((a, b) => (b.lastPlayedDate || 0) - (a.lastPlayedDate || 0) || (b.creationDate || 0) - (a.creationDate || 0))
})
const recent = computed(() => instances.value[0] ?? null)
const illustrations = [mountain, forest]
const illustration = (index: number) => illustrations[index % illustrations.length]
const coverFor = (instance: any) => instance.icon || illustrations[Math.abs(hash(instance.path)) % illustrations.length]

function hash(value: string) {
  let h = 0
  for (let i = 0; i < value.length; i++) h = ((h << 5) - h + value.charCodeAt(i)) | 0
  return h
}

function loaderName(instance: any) {
  const runtime = instance.runtime ?? instance
  if (runtime.forge) return `Forge ${runtime.forge}`
  if (runtime.neoForged) return `NeoForge ${runtime.neoForged}`
  if (runtime.fabricLoader) return `Fabric ${runtime.fabricLoader}`
  if (runtime.quiltLoader) return `Quilt ${runtime.quiltLoader}`
  if (runtime.optifine) return `OptiFine ${runtime.optifine}`
  return '原版'
}

function relativeTime(value: number) {
  const delta = Date.now() - value
  if (delta < 60_000) return '刚刚'
  if (delta < 3_600_000) return `${Math.floor(delta / 60_000)} 分钟前`
  if (delta < 86_400_000) return `${Math.floor(delta / 3_600_000)} 小时前`
  return `${Math.floor(delta / 86_400_000)} 天前`
}

async function launch(path: string) {
  if (launching.value) return
  launching.value = path
  launchError.value = ''
  try {
    await frees.launchInstance(path, readGameAccountSelection())
  } catch (e: any) {
    launchError.value = formatGameAccountLaunchError(e)
  } finally {
    launching.value = ''
  }
}

const openRoom = (roomId: string) => router.push(`/room/${roomId}`)

function onJoined(result: FreesCraftJoinResult) {
  showJoin.value = false
  void revalidate()
  void router.push(`/room/${result.room.roomId}`)
}
</script>

<style scoped>
.continue-card {
  display: grid;
  grid-template-columns: minmax(220px, 38%) 1fr;
  gap: 0;
  min-height: 230px;
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-lg);
  background: var(--bg-surface);
  overflow: hidden;
}
.continue-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: auto; }
.home-game-heading { display: flex; align-items: center; gap: 8px; }
.home-game-heading strong { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.home-game-heading .ui-icon-btn { flex: none; }
.continue-art { position: relative; min-height: 200px; background: var(--bg-surface-2); }
.continue-art img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.continue-body { min-width: 0; overflow-wrap: anywhere; display: flex; flex-direction: column; gap: 8px; padding: 24px 26px; }
.continue-body > .ui-chip { align-self: flex-start; }
.continue-body h2 { margin: 4px 0 0; font-size: 26px; letter-spacing: -0.03em; }
.continue-body p { margin: 0; color: var(--text-2); font-size: 12.5px; }
.game-row { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; }
.game-tile { border: 1px solid var(--border-soft); border-radius: var(--radius-lg); background: var(--bg-surface); overflow: hidden; cursor: pointer; transition: border-color 0.14s ease; }
.game-tile:hover { border-color: var(--border); }
.game-tile-art { position: relative; aspect-ratio: 16 / 9; background: var(--bg-surface-2); }
.game-tile-art img { width: 100%; height: 100%; object-fit: cover; display: block; }
.game-play { position: absolute; right: 8px; bottom: 8px; width: 34px; height: 34px; padding: 0; border-radius: 50%; }
.game-tile-body { padding: 10px 12px 12px; }
.game-tile-body strong { display: block; font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.game-tile-body span { display: block; color: var(--text-3); font-size: 11px; margin-top: 2px; }
.world-row { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
.world-tile { display: flex; align-items: center; gap: 12px; padding: 10px; border: 1px solid var(--border-soft); border-radius: var(--radius-lg); background: var(--bg-surface); cursor: pointer; }
.world-tile:hover { border-color: var(--border); }
.world-tile-art { width: 72px; height: 54px; flex: none; border-radius: var(--radius-md); overflow: hidden; background: var(--bg-surface-2); }
.world-tile-art img { width: 100%; height: 100%; object-fit: cover; }
.world-tile-body { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.world-tile-body strong { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.world-tile-body span { color: var(--text-3); font-size: 11px; }
.world-tile-body .ui-chip { align-self: flex-start; margin-top: 2px; }
@media (max-width: 720px) {
  .continue-card { grid-template-columns: 1fr; }
  .continue-art { min-height: 150px; }
}
</style>
