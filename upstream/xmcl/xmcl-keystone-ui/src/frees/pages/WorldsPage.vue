<template>
  <div>
    <div class="ui-page-head">
      <div>
        <h1>私人世界</h1>
        <p>只显示你创建的世界和好友邀请你加入的世界。</p>
      </div>
      <div class="ui-page-actions">
        <button class="ui-btn secondary" @click="showJoin = true"><FcIcon name="join" :size="15" />接受邀请</button>
        <button class="ui-btn primary" @click="showCreate = true"><FcIcon name="plus" :size="15" />创建世界</button>
      </div>
    </div>

    <p v-if="invalidRooms.length" class="ui-note danger" style="margin-bottom: 14px">
      有 {{ invalidRooms.length }} 个本地房间未通过签名校验，已暂停显示。
    </p>

    <div v-if="rooms.length" class="world-grid">
      <article v-for="(room, index) in rooms" :key="room.roomId" class="world-card" @click="open(room.roomId)">
        <div class="world-cover">
          <img :src="illustration(index)" alt="">
          <span class="ui-chip" :class="room.localRole === 'owner' ? 'brand' : 'plain'">
            {{ room.localRole === 'owner' ? '房主' : room.role === 'admin' ? '管理员' : '成员' }}
          </span>
        </div>
        <div class="world-body">
          <h3>{{ room.name }}</h3>
          <p>{{ room.authMode === 'official-online' ? '正版认证' : '私人离线' }} · {{ room.memberCount }} 位成员</p>
          <div class="world-foot">
            <span class="ui-dim">{{ room.provisional ? '等待房主确认' : formatTime(room.updatedAt) }}</span>
            <button class="ui-btn secondary" @click.stop="open(room.roomId)">打开</button>
          </div>
        </div>
      </article>
    </div>

    <div v-else class="ui-empty">
      <img :src="emptyWorld" alt="">
      <h3>还没有私人世界</h3>
      <p>创建一个世界并邀请好友，或者粘贴好友发来的邀请。没有公共大厅，也不会被陌生人发现。</p>
      <div style="display: flex; gap: 8px; margin-top: 8px">
        <button class="ui-btn primary" @click="showCreate = true">创建世界</button>
        <button class="ui-btn secondary" @click="showJoin = true">接受邀请</button>
      </div>
    </div>

    <FreesCraftCreateDialog v-if="showCreate" @close="showCreate = false" @created="onCreated" />
    <FreesCraftJoinDialog v-if="showJoin" @close="showJoin = false" @joined="onJoined" />
  </div>
</template>

<script lang="ts" setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import type { FreesCraftJoinResult, FreesCraftRoomSummary } from '@xmcl/runtime-api'
import { useFreesCraft } from '@/composables/freesCraft'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import FreesCraftCreateDialog from './FreesCraftCreateDialog.vue'
import FreesCraftJoinDialog from './FreesCraftJoinDialog.vue'
import emptyWorld from '@/assets/frees-craft/illustrations/empty-world.svg'
import mountain from '@/assets/frees-craft/illustrations/mountain-world.svg'
import forest from '@/assets/frees-craft/illustrations/forest-world.svg'

const router = useRouter()
const { rooms, invalidRooms, revalidate } = useFreesCraft()
const showCreate = ref(false)
const showJoin = ref(false)
const illustrations = [mountain, forest]
const illustration = (index: number) => illustrations[index % illustrations.length]
const open = (roomId: string) => router.push(`/room/${roomId}`)
const formatTime = (iso: string) => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function onCreated(room: FreesCraftRoomSummary) {
  showCreate.value = false
  void revalidate()
  void router.push(`/room/${room.roomId}`)
}
function onJoined(result: FreesCraftJoinResult) {
  showJoin.value = false
  void revalidate()
  void router.push(`/room/${result.room.roomId}`)
}
</script>

<style scoped>
.world-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 14px;
}
.world-card {
  border: 1px solid var(--border-soft);
  border-radius: var(--radius-lg);
  background: var(--bg-surface);
  overflow: hidden;
  cursor: pointer;
  transition: border-color 0.14s ease, transform 0.14s ease;
}
.world-card:hover { border-color: var(--border); transform: translateY(-1px); }
.world-cover { position: relative; aspect-ratio: 16 / 8; overflow: hidden; background: var(--bg-surface-2); }
.world-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.world-cover .ui-chip { position: absolute; left: 10px; top: 10px; }
.world-body { padding: 13px 14px 14px; }
.world-body h3 { margin: 0; font-size: 14.5px; font-weight: 650; letter-spacing: -0.01em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.world-body p { margin: 4px 0 0; color: var(--text-3); font-size: 11.5px; }
.world-foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 12px; font-size: 11px; }
</style>
