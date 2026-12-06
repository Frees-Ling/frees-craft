<template>
  <div>
    <div class="fc-page-head">
      <div>
        <h1>网络诊断</h1>
        <p>本机身份、房间签名与连接状态。敏感 token 默认隐藏。</p>
      </div>
      <div class="fc-head-actions">
        <button class="fc-btn secondary" :disabled="refreshing" @click="refresh">
          <FcIcon name="refresh" :size="16" />
          {{ refreshing ? '刷新中…' : '刷新状态' }}
        </button>
      </div>
    </div>

    <p v-if="error" class="fc-error">{{ error }}</p>

    <div class="fc-cols">
      <div class="fc-card">
        <h2 class="fc-panel-title">本机身份</h2>
        <dl class="fc-kv">
          <dt>游戏名</dt>
          <dd>{{ identity?.gameName ?? '加载中…' }}</dd>
          <dt>显示昵称</dt>
          <dd>{{ identity?.displayName ?? '—' }}</dd>
          <dt>离线 UUID</dt>
          <dd class="fc-mono">{{ identity?.offlineUuid ?? '—' }}</dd>
          <dt>设备 ID</dt>
          <dd class="fc-mono">{{ identity?.deviceId ?? '—' }}</dd>
          <dt>公钥指纹</dt>
          <dd class="fc-mono">{{ identity?.publicKey.slice(0, 40) ?? '—' }}…</dd>
        </dl>
        <div class="fc-note info" style="margin-top: 16px">
          私钥只保存在本机应用数据目录，renderer 不接触密钥。更换电脑会被视为新玩家。
        </div>
      </div>

      <div class="fc-card">
        <h3 class="fc-panel-title">连接诊断</h3>
        <div class="fc-list">
          <div class="fc-list-item">
            <div class="fc-list-icon"><FcIcon name="shield" :size="18" /></div>
            <div class="fc-grow">
              <strong>设备身份</strong>
              <span>Ed25519 密钥已加载</span>
            </div>
            <span class="fc-chip success">就绪</span>
          </div>
          <div class="fc-list-item">
            <div class="fc-list-icon"><FcIcon name="world" :size="18" /></div>
            <div class="fc-grow">
              <strong>本地房间</strong>
              <span>{{ rooms.length }} 个已签名房间 · {{ invalidRooms.length }} 个异常</span>
            </div>
            <span class="fc-chip" :class="invalidRooms.length ? 'warning' : 'success'">
              {{ invalidRooms.length ? '需检查' : '通过' }}
            </span>
          </div>
          <div class="fc-list-item">
            <div class="fc-list-icon"><FcIcon name="network" :size="18" /></div>
            <div class="fc-grow">
              <strong>P2P 会话</strong>
              <span>手动 SDP + 设备认证运行时批处理尚未接入桌面会话</span>
            </div>
            <span class="fc-chip plain">未连接</span>
          </div>
          <div class="fc-list-item">
            <div class="fc-list-icon"><FcIcon name="clock" :size="18" /></div>
            <div class="fc-grow">
              <strong>官方 XMCL 服务</strong>
              <span>未使用官方信令/TURN；不假定 fork 可用</span>
            </div>
            <span class="fc-chip plain">不适用</span>
          </div>
        </div>
      </div>
    </div>

    <div class="fc-section"><h2>手动连接</h2><span>无信令服务时的兜底</span></div>
    <div class="fc-card">
      <p class="fc-muted" style="margin-top: 0; line-height: 1.65">
        手动 SDP token 交换已在探针中通过双端认证与 TCP 回环验证。桌面会话服务接入后，此页将提供生成 offer、粘贴 answer、
        显示 ICE 类型与中继状态的真实操作；当前不展示模拟 token。
      </p>
      <button class="fc-btn" disabled title="会话运行时将在下一批次接入">
        <FcIcon name="network" :size="16" />
        生成连接 token
      </button>
    </div>

    <div v-if="invalidRooms.length" class="fc-section"><h2>异常房间</h2></div>
    <div v-if="invalidRooms.length" class="fc-card">
      <div v-for="room in invalidRooms" :key="room.roomId" class="fc-list-item">
        <div class="fc-list-icon" style="background: #faeaea; color: var(--fc-danger)">
          <FcIcon name="warning" :size="18" />
        </div>
        <div class="fc-grow">
          <strong class="fc-mono">{{ room.roomId }}</strong>
          <span>{{ room.error }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { ref } from 'vue'
import { FreesCraftServiceKey } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useFreesCraft } from '@/composables/freesCraft'
import FcIcon from '@/components/frees-craft/FcIcon.vue'

const service = useService(FreesCraftServiceKey)
const { identity, rooms, invalidRooms, error, revalidate } = useFreesCraft()
const refreshing = ref(false)

async function refresh() {
  refreshing.value = true
  try {
    await service.refresh()
    revalidate()
  } finally {
    refreshing.value = false
  }
}

</script>
