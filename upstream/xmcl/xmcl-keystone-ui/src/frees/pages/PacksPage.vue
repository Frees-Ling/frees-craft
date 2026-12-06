<template>
  <div>
    <div class="ui-page-head">
      <div>
        <h1>整合包</h1>
        <p>私人世界的签名整合包在房间内发布、差异同步并导出。</p>
      </div>
      <div class="ui-page-actions">
        <button class="ui-btn secondary" @click="router.push('/worlds')"><FcIcon name="users" :size="15" />私人世界</button>
      </div>
    </div>

    <div v-if="rooms.length" class="pack-grid">
      <article v-for="room in rooms" :key="room.roomId" class="ui-card pad pack-card" @click="openRoom(room.roomId)">
        <div style="display: flex; align-items: center; gap: 10px">
          <div class="pack-icon"><FcIcon name="box" :size="20" /></div>
          <div class="ui-grow" style="min-width: 0">
            <strong class="pack-name">{{ room.name }}</strong>
            <span class="ui-dim" style="font-size: 11.5px">{{ room.authMode === 'official-online' ? '正版认证' : '私人离线' }} · {{ room.memberCount }} 位成员</span>
          </div>
          <span class="ui-chip" :class="room.packDigest === zeroDigest ? 'plain' : 'success'">
            {{ room.packDigest === zeroDigest ? '未发布' : '已签名' }}
          </span>
        </div>
        <p class="ui-dim" style="margin: 14px 0 0; font-size: 11.5px">
          {{ room.packDigest === zeroDigest ? '房主尚未发布整合包。打开世界后在“整合包”页扫描并发布。' : `最近更新 ${formatTime(room.updatedAt)}。成员可在房间内按 SHA-256 差异同步。` }}
        </p>
        <div style="display: flex; justify-content: flex-end; margin-top: 14px">
          <button class="ui-btn secondary" @click.stop="openRoom(room.roomId)">管理整合包</button>
        </div>
      </article>
    </div>

    <div v-else class="ui-empty">
      <img :src="emptyWorld" alt="">
      <h3>还没有可管理的整合包</h3>
      <p>整合包属于私人世界。先创建或加入一个世界，再从房间内发布。</p>
      <button class="ui-btn primary" style="margin-top: 8px" @click="router.push('/worlds')">前往私人世界</button>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { useRouter } from 'vue-router'
import { useFreesCraft } from '@/composables/freesCraft'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import emptyWorld from '@/assets/frees-craft/illustrations/empty-world.svg'

const router = useRouter()
const { rooms } = useFreesCraft()
const zeroDigest = '0'.repeat(64)
const openRoom = (roomId: string) => router.push(`/room/${roomId}`)
const formatTime = (iso: string) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
</script>

<style scoped>
.pack-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 14px; }
.pack-card { cursor: pointer; transition: border-color 0.14s ease; }
.pack-card:hover { border-color: var(--border); }
.pack-icon { width: 40px; height: 40px; flex: none; display: grid; place-items: center; border-radius: var(--radius-md); background: var(--brand-soft); color: var(--brand); }
.pack-name { display: block; font-size: 14px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
