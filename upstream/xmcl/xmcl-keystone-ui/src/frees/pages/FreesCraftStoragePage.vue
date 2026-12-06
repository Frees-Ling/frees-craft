<template>
  <div>
    <div class="fc-page-head">
      <div>
        <h1>{{ kind === 'packs' ? '整合包' : '同步与备份' }}</h1>
        <p v-if="kind === 'packs'">每个房间只有一个已签名的整合包版本；加入前必须完成校验。</p>
        <p v-else>权威快照、版本链与托管副本；未确认内容不会显示为最新。</p>
      </div>
    </div>

    <div class="fc-card">
      <h2 class="fc-panel-title">{{ kind === 'packs' ? '房间整合包摘要' : '房间存档状态' }}</h2>
      <table v-if="rooms.length" class="fc-table">
        <thead>
          <tr>
            <th>世界</th>
            <th>修订</th>
            <th>{{ kind === 'packs' ? '整合包摘要' : '最近更新' }}</th>
            <th>你的角色</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="room in rooms" :key="room.roomId">
            <td><strong>{{ room.name }}</strong><div class="fc-mono fc-muted">{{ room.roomId.slice(0, 12) }}…</div></td>
            <td>r{{ room.revision }}</td>
            <td class="fc-mono">
              {{ kind === 'packs' ? (room.packDigest === '0'.repeat(64) ? '尚未发布' : room.packDigest.slice(0, 24) + '…') : formatTime(room.updatedAt) }}
            </td>
            <td>{{ room.localRole === 'owner' ? '房主' : '成员' }}</td>
            <td>
              <button class="fc-btn ghost" @click="$emit('open-room', room.roomId)">查看房间</button>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="fc-muted" style="margin: 0">还没有共享世界。</p>
    </div>

    <div class="fc-note info" style="margin-top: 16px">
      <template v-if="kind === 'packs'">
        在房间详情的整合包页发布签名清单、检查差异，并通过已认证 P2P 通道同步文件；可直接导出 MRPACK。
      </template>
      <template v-else>
        安全停服会自动生成内容寻址快照；房间详情支持恢复、跨设备快照同步与签名托管租约。不会复制正在写入的世界目录。
      </template>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { FreesCraftRoomSummary } from '@xmcl/runtime-api'

defineProps<{ kind: 'packs' | 'sync'; rooms: FreesCraftRoomSummary[] }>()
defineEmits<{ 'open-room': [roomId: string] }>()

const formatTime = (iso: string) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '未知' : date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
</script>
