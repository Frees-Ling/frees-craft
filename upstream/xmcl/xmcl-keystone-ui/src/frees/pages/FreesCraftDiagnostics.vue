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
              <span v-if="session && session.status !== 'idle'">
                {{ session.role === 'host' ? '主机' : '成员' }} · {{ session.remoteGameName || '等待认证' }}
                <template v-if="session.joinPort"> · 代理端口 {{ session.joinPort }}</template>
              </span>
              <span v-else>手动 SDP + 设备认证；主机为每个成员建立独立网关与 TCP 代理</span>
            </div>
            <span class="fc-chip" :class="session?.status === 'authorized' ? 'success' : session && session.status !== 'idle' ? 'warning' : 'plain'">
              {{ session && session.status !== 'idle' ? session.status : '未连接' }}
            </span>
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
    <div class="fc-cols">
      <div class="fc-card">
        <h3 class="fc-panel-title">发起连接（主机）</h3>
        <div class="fc-field">
          <label for="fc-offer-room">房间</label>
          <select id="fc-offer-room" v-model="offerRoom" class="fc-select">
            <option v-for="room in hostRooms" :key="room.roomId" :value="room.roomId">{{ room.name }}</option>
          </select>
        </div>
        <button class="fc-btn" :disabled="sessionBusy || !offerRoom" @click="createOffer">
          <FcIcon name="link" :size="16" />
          {{ sessionBusy ? '正在生成…' : '生成 offer token' }}
        </button>
        <div v-if="offerToken" class="fc-field" style="margin-top: 12px">
          <label for="fc-offer-token">本地 offer</label>
          <textarea id="fc-offer-token" class="fc-textarea" readonly :value="offerToken" />
          <div style="display: flex; gap: 8px">
            <button class="fc-btn secondary" @click="copyText(offerToken)">复制</button>
            <button class="fc-btn secondary" :disabled="!remoteAnswer" @click="applyAnswer">应用对方 answer</button>
          </div>
        </div>
        <div v-if="offerToken" class="fc-field">
          <label for="fc-answer-input">对方 answer</label>
          <textarea id="fc-answer-input" v-model="remoteAnswer" class="fc-textarea" placeholder="粘贴对方的 answer token" />
        </div>
      </div>

      <div class="fc-card">
        <h3 class="fc-panel-title">接受连接（成员）</h3>
        <div class="fc-field">
          <label for="fc-join-room">房间</label>
          <select id="fc-join-room" v-model="joinRoom" class="fc-select">
            <option v-for="room in rooms" :key="room.roomId" :value="room.roomId">{{ room.name }}</option>
          </select>
        </div>
        <div class="fc-field">
          <label for="fc-join-invite">邀请凭据（FR1）</label>
          <textarea id="fc-join-invite" v-model="joinInvite" class="fc-textarea" placeholder="FR1.…" />
        </div>
        <div class="fc-field">
          <label for="fc-remote-offer">对方 offer</label>
          <textarea id="fc-remote-offer" v-model="remoteOffer" class="fc-textarea" placeholder="粘贴对方的 offer token" />
        </div>
        <button class="fc-btn" :disabled="sessionBusy || !joinRoom || !remoteOffer" @click="acceptOffer">
          <FcIcon name="join" :size="16" />
          {{ sessionBusy ? '正在校验…' : '生成 answer token' }}
        </button>
        <div v-if="answerToken" class="fc-field" style="margin-top: 12px">
          <label for="fc-answer-token">本地 answer</label>
          <textarea id="fc-answer-token" class="fc-textarea" readonly :value="answerToken" />
          <button class="fc-btn secondary" @click="copyText(answerToken)">复制 answer</button>
        </div>
      </div>
    </div>

    <div class="fc-card" style="margin-top: 16px">
      <div class="fc-toolbar">
        <h3 class="fc-panel-title" style="margin: 0">会话状态</h3>
        <span class="fc-chip" :class="sessionClass">{{ sessionLabel }}</span>
        <div style="flex: 1" />
        <button v-if="session && session.status !== 'idle'" class="fc-btn ghost" style="color: var(--fc-danger)" @click="closeSession">关闭会话</button>
      </div>
      <dl v-if="session && session.status !== 'idle'" class="fc-kv">
        <dt>房间</dt>
        <dd class="fc-mono">{{ session.roomId }}</dd>
        <dt>本机角色</dt>
        <dd>{{ session.role === 'host' ? '主机' : '成员' }}</dd>
        <dt>远端设备</dt>
        <dd>{{ session.remoteGameName || '等待认证' }}</dd>
        <dt>远端 UUID</dt>
        <dd class="fc-mono">{{ session.remoteDeviceId || '—' }}</dd>
        <dt>授权状态</dt>
        <dd>{{ session.provisional ? '临时授权（待房主固化）' : session.status === 'authorized' ? '已签名成员' : '—' }}</dd>
        <dt>游戏通道</dt>
        <dd>设备认证、成员独立登录网关与回环 TCP 代理已接入；跨网络自动信令仍以手动 SDP 为备用路径</dd>
      </dl>
      <p v-else class="fc-muted" style="margin: 0">未开始会话。手动 token 交换不经过任何官方信令服务。</p>
      <p v-if="sessionError" class="fc-error">{{ sessionError }}</p>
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
const { identity, rooms, invalidRooms, error, revalidate, session } = useFreesCraft()
const refreshing = ref(false)
const offerRoom = ref('')
const joinRoom = ref('')
const remoteOffer = ref('')
const remoteAnswer = ref('')
const joinInvite = ref('')
const offerToken = ref('')
const answerToken = ref('')
const sessionBusy = ref(false)
const sessionError = ref('')
const hostRooms = computed(() => rooms.value.filter((room) => room.canHost || room.localRole === 'owner'))
const sessionLabel = computed(() => {
  switch (session.value?.status) {
    case 'offering': return '等待 answer'
    case 'answering': return '等待主机应用'
    case 'authenticating': return '认证中'
    case 'authorized': return '已授权'
    case 'failed': return '失败'
    case 'closed': return '已关闭'
    default: return '空闲'
  }
})
const sessionClass = computed(() => {
  if (session.value?.status === 'authorized') return 'success'
  if (session.value?.status === 'failed') return 'danger'
  if (session.value?.status === 'offering' || session.value?.status === 'answering' || session.value?.status === 'authenticating') return 'warning'
  return 'plain'
})

watch(hostRooms, (list) => { if (!offerRoom.value && list[0]) offerRoom.value = list[0].roomId }, { immediate: true })
watch(rooms, (list) => { if (!joinRoom.value && list[0]) joinRoom.value = list[0].roomId }, { immediate: true })

async function createOffer() {
  sessionBusy.value = true
  sessionError.value = ''
  try {
    offerToken.value = await service.createOffer(offerRoom.value)
  } catch (e: any) {
    sessionError.value = e?.message ?? String(e)
  } finally {
    sessionBusy.value = false
  }
}

async function acceptOffer() {
  sessionBusy.value = true
  sessionError.value = ''
  try {
    answerToken.value = await service.acceptOffer(joinRoom.value, remoteOffer.value, joinInvite.value.trim() || undefined)
  } catch (e: any) {
    sessionError.value = e?.message ?? String(e)
  } finally {
    sessionBusy.value = false
  }
}

async function applyAnswer() {
  sessionBusy.value = true
  sessionError.value = ''
  try {
    await service.applyAnswer(remoteAnswer.value)
    await service.refresh()
    revalidate()
  } catch (e: any) {
    sessionError.value = e?.message ?? String(e)
  } finally {
    sessionBusy.value = false
  }
}

async function closeSession() {
  await service.closeSession().catch(() => {})
  offerToken.value = ''
  answerToken.value = ''
  remoteOffer.value = ''
  remoteAnswer.value = ''
  await service.refresh()
  revalidate()
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    windowController.writeClipboard(text)
  }
}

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
