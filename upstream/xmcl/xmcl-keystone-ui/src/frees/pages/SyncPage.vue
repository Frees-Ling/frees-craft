<template>
  <div>
    <div class="ui-page-head">
      <div>
        <h1>同步与备份</h1>
        <p>世界快照按内容哈希保存在本机，可在已认证设备之间交换和恢复。</p>
      </div>
      <button class="ui-btn secondary" @click="router.push('/worlds')"><FcIcon name="users" :size="15" />私人世界</button>
    </div>

    <div v-if="rooms.length" class="sync-grid">
      <article v-for="room in rooms" :key="room.roomId" class="ui-card pad sync-card" @click="openRoom(room.roomId)">
        <div style="display: flex; align-items: center; gap: 10px">
          <div class="sync-icon"><FcIcon name="refresh" :size="20" /></div>
          <div class="ui-grow" style="min-width: 0">
            <strong class="sync-name">{{ room.name }}</strong>
            <span class="ui-dim" style="font-size: 11.5px">{{ room.memberCount }} 位成员 · {{ room.localRole === 'owner' ? '房主' : '成员' }}</span>
          </div>
          <span class="ui-chip plain">世界</span>
        </div>
        <p class="ui-dim" style="margin: 14px 0 0; font-size: 11.5px">
          安全停服会自动创建一致快照。打开世界后在“存档与托管”中查看、恢复或跨设备同步。
        </p>
        <div style="display: flex; justify-content: flex-end; margin-top: 14px">
          <button class="ui-btn secondary" @click.stop="openRoom(room.roomId)">查看快照</button>
        </div>
      </article>
    </div>

    <div v-else class="ui-empty">
      <img :src="emptyWorld" alt="">
      <h3>还没有可备份的世界</h3>
      <p>创建或加入私人世界后，安全停服会自动生成内容寻址快照。</p>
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
const openRoom = (roomId: string) => router.push(`/room/${roomId}`)
</script>

<style scoped>
.sync-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 14px; }
.sync-card { cursor: pointer; transition: border-color 0.14s ease; }
.sync-card:hover { border-color: var(--border); }
.sync-icon { width: 40px; height: 40px; flex: none; display: grid; place-items: center; border-radius: var(--radius-md); background: var(--brand-soft); color: var(--brand); }
.sync-name { display: block; font-size: 14px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
