<template>
  <div>
    <div class="fc-page-head">
      <div>
        <h1>我的世界</h1>
        <p>只显示你创建的世界，以及好友邀请你加入的世界。</p>
      </div>
      <div class="fc-head-actions">
        <button class="fc-btn secondary" @click="$emit('join')">
          <FcIcon name="join" :size="16" />
          接受邀请
        </button>
        <button class="fc-btn" @click="$emit('create')">
          <FcIcon name="plus" :size="16" />
          创建世界
        </button>
      </div>
    </div>

    <section class="fc-hero">
      <div class="fc-hero-copy">
        <span class="fc-eyebrow">LOCAL FIRST · FRIENDS ONLY</span>
        <h2>同一个世界，不必同一个地方。</h2>
        <p>好友共享整合包与世界存档。由在线成员托管游戏，无需额外 VPN，也无需自建常驻服务器。</p>
        <div class="fc-hero-actions">
          <button v-if="rooms.length" class="fc-btn" @click="$emit('open', rooms[0].roomId)">
            <FcIcon name="play" :size="16" />
            打开最近世界
          </button>
          <button v-else class="fc-btn" @click="$emit('create')">
            <FcIcon name="plus" :size="16" />
            创建第一个世界
          </button>
          <button class="fc-btn secondary" @click="$emit('diagnostics')">
            <FcIcon name="network" :size="16" />
            查看连接状态
          </button>
        </div>
      </div>
      <div class="fc-hero-art">
        <img :src="mountain" alt="">
      </div>
    </section>

    <div class="fc-section">
      <h2>共享世界</h2>
      <span>· {{ rooms.length }}</span>
      <span class="fc-section-extra">仅受邀成员可见</span>
    </div>

    <div v-if="rooms.length" class="fc-grid">
      <article
        v-for="room in rooms"
        :key="room.roomId"
        class="fc-card fc-world-card"
        tabindex="0"
        role="button"
        @click="$emit('open', room.roomId)"
        @keydown.enter="$emit('open', room.roomId)"
      >
        <div class="fc-world-top">
          <div class="fc-world-thumb">
            <img :src="illustration(room.roomId)" alt="">
          </div>
          <div class="fc-world-title">
            <h3>{{ room.name }}</h3>
            <p>{{ room.authMode === 'official-online' ? '官方在线' : '私人离线' }} · 修订 {{ room.revision }}</p>
          </div>
          <span class="fc-chip" :class="statusClass(room)">
            {{ statusText(room) }}
          </span>
        </div>
        <div class="fc-world-meta">
          <div>
            成员
            <b>{{ room.memberCount }} 人</b>
          </div>
          <div>
            你的角色
            <b>{{ roleText(room) }}</b>
          </div>
          <div>
            整合包摘要
            <b>{{ shortDigest(room.packDigest) }}</b>
          </div>
          <div>
            最近修订
            <b>{{ formatTime(room.updatedAt) }}</b>
          </div>
        </div>
        <div class="fc-world-actions">
          <span class="fc-small fc-muted">房间 ID {{ room.roomId.slice(0, 8) }}…</span>
          <button class="fc-btn secondary" @click.stop="$emit('open', room.roomId)">
            <FcIcon name="settings" :size="16" />
            管理世界
          </button>
        </div>
      </article>
    </div>

    <div v-else class="fc-empty">
      <img :src="emptyWorld" alt="">
      <h3>还没有共享世界</h3>
      <p>创建一个房间并生成邀请，或粘贴好友发来的 FR1 邀请凭据。没有公共大厅，也不会被陌生人发现。</p>
      <button class="fc-btn" @click="$emit('create')">
        <FcIcon name="plus" :size="16" />
        创建世界
      </button>
    </div>

    <div v-if="invalidRooms.length" class="fc-note danger" style="margin-top: 16px">
      有 {{ invalidRooms.length }} 个本地房间无法通过签名校验，已跳过：{{ invalidRooms.map((r) => r.roomId.slice(0, 8)).join('、') }}
    </div>

    <div class="fc-section">
      <h2>最近活动</h2>
    </div>
    <div class="fc-cols">
      <div class="fc-card">
        <div v-if="rooms.length" class="fc-list">
          <div v-for="room in rooms.slice(0, 3)" :key="room.roomId" class="fc-list-item">
            <div class="fc-list-icon">
              <FcIcon name="world" :size="18" />
            </div>
            <div class="fc-grow">
              <strong>{{ room.name }} · 修订 {{ room.revision }}</strong>
              <span>{{ room.authMode === 'official-online' ? '官方在线模式' : '私人离线模式' }} · {{ formatTime(room.updatedAt) }}</span>
            </div>
            <span class="fc-chip plain">{{ room.localRole === 'owner' ? '本机创建' : '受邀加入' }}</span>
          </div>
        </div>
        <p v-else class="fc-muted" style="margin: 0">暂无活动。</p>
      </div>
      <div class="fc-card">
        <h3 class="fc-panel-title">本机状态</h3>
        <div class="fc-list">
          <div class="fc-list-item">
            <div class="fc-list-icon">
              <FcIcon name="monitor" :size="18" />
            </div>
            <div class="fc-grow">
              <strong>本地固定身份</strong>
              <span>{{ identity?.gameName ?? '正在加载…' }} · 仅本机保存</span>
            </div>
            <span class="fc-chip success">正常</span>
          </div>
          <div class="fc-list-item">
            <div class="fc-list-icon">
              <FcIcon name="shield" :size="18" />
            </div>
            <div class="fc-grow">
              <strong>房间签名校验</strong>
              <span>{{ invalidRooms.length ? `${invalidRooms.length} 个异常房间` : '全部通过' }}</span>
            </div>
            <span class="fc-chip" :class="invalidRooms.length ? 'danger' : 'success'">
              {{ invalidRooms.length ? '需处理' : '通过' }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import type { FreesCraftIdentity, FreesCraftRoomSummary } from '@xmcl/runtime-api'
import FcIcon from '@/components/frees-craft/FcIcon.vue'
import emptyWorld from '@/assets/frees-craft/illustrations/empty-world.svg'
import mountain from '@/assets/frees-craft/illustrations/mountain-world.svg'
import forest from '@/assets/frees-craft/illustrations/forest-world.svg'

const props = defineProps<{
  rooms: FreesCraftRoomSummary[]
  identity: FreesCraftIdentity | null
  invalidRooms: Array<{ roomId: string; error: string }>
}>()

defineEmits<{ create: []; join: []; open: [roomId: string]; diagnostics: [] }>()

const illustrations = [mountain, forest]
const illustration = (roomId: string) => illustrations[roomId.charCodeAt(0) % illustrations.length]
const shortDigest = (digest: string) => digest === '0'.repeat(64) ? '尚未发布' : digest.slice(0, 12)
const statusText = (room: FreesCraftRoomSummary) => {
  if (room.provisional) return '待房主确认'
  if (room.localRole === 'owner') return '房主'
  return '已加入'
}
const statusClass = (room: FreesCraftRoomSummary) => {
  if (room.provisional) return 'warning'
  return room.localRole === 'owner' ? 'success' : 'plain'
}
const roleText = (room: FreesCraftRoomSummary) => {
  if (room.role === 'owner') return '房主'
  if (room.role === 'admin') return '管理员'
  return room.provisional ? '临时授权' : '成员'
}
const formatTime = (iso: string) => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '未知'
  return date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
</script>
