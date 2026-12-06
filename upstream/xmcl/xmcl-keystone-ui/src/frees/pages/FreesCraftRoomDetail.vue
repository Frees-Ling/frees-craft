<template>
  <div>
    <div class="fc-page-head">
      <button class="fc-icon-btn" aria-label="返回" @click="$emit('back')">
        <FcIcon name="back" />
      </button>
      <div style="min-width: 0">
        <h1 style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
          {{ detail?.summary.name || '正在加载…' }}
        </h1>
        <p v-if="detail">
          私人世界 · {{ detail.summary.roomId.slice(0, 10) }} · 房主
          {{ detail.members.find((m) => m.role === 'owner')?.gameName || detail.summary.ownerDeviceId.slice(0, 8) }}
        </p>
      </div>
      <div class="fc-head-actions">
        <button class="fc-btn secondary" :disabled="loading" @click="load">
          <FcIcon name="refresh" :size="16" />
          刷新
        </button>
        <button
          class="fc-btn"
          disabled
          title="主机会话与启动器连接将在下一批次接入；当前只能管理签名房间。"
        >
          <FcIcon name="play" :size="16" />
          进入世界
        </button>
      </div>
    </div>

    <p v-if="error" class="fc-error">{{ error }}</p>
    <div v-if="loading && !detail" class="fc-loading">正在读取签名房间…</div>

    <template v-if="detail">
      <div class="fc-tabs" role="tablist">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          class="fc-tab"
          :class="{ active: currentTab === tab.key }"
          role="tab"
          :aria-selected="currentTab === tab.key"
          @click="currentTab = tab.key"
        >
          {{ tab.label }}
        </button>
      </div>

      <div v-if="currentTab === 'overview'" class="fc-cols">
        <div class="fc-card">
          <h2 class="fc-panel-title">概览</h2>
          <dl class="fc-kv">
            <dt>当前签名修订</dt>
            <dd>r{{ detail.summary.revision }} · {{ formatTime(detail.updatedAt) }}</dd>
            <dt>房间 ID</dt>
            <dd class="fc-mono">{{ detail.summary.roomId }}</dd>
            <dt>房主</dt>
            <dd>{{ owner?.gameName }} · <span class="fc-mono">{{ owner?.deviceId.slice(0, 16) }}…</span></dd>
            <dt>验证模式</dt>
            <dd>{{ detail.summary.authMode === 'official-online' ? '官方在线模式' : '私人离线模式' }}</dd>
            <dt>授权成员</dt>
            <dd>{{ detail.members.length }} 人</dd>
            <dt>托管策略</dt>
            <dd>
              {{ detail.hostPolicy.allowMemberHost ? '授权成员可托管' : '仅房主可托管' }} ·
              {{ detail.hostPolicy.allowMemberBackup ? '成员可备份' : '仅房主备份' }}
            </dd>
            <dt>整合包摘要</dt>
            <dd class="fc-mono">{{ detail.summary.packDigest === zeroDigest ? '尚未发布' : detail.summary.packDigest }}</dd>
          </dl>
        </div>
        <div class="fc-card">
          <h3 class="fc-panel-title">当前状态</h3>
          <div class="fc-list">
            <div class="fc-list-item">
              <div class="fc-list-icon"><FcIcon name="check" :size="18" /></div>
              <div class="fc-grow">
                <strong>签名清单有效</strong>
                <span>本地已校验房主签名与修订链</span>
              </div>
              <span class="fc-chip success">通过</span>
            </div>
            <div class="fc-list-item">
              <div class="fc-list-icon"><FcIcon name="network" :size="18" /></div>
              <div class="fc-grow">
                <strong>主机会话</strong>
                <span>尚未连接；手动 SDP 会话将在下一批次接入</span>
              </div>
              <span class="fc-chip plain">未连接</span>
            </div>
            <div class="fc-list-item">
              <div class="fc-list-icon"><FcIcon name="archive" :size="18" /></div>
              <div class="fc-grow">
                <strong>权威存档快照</strong>
                <span>尚未记录；D4 快照模块接入后显示</span>
              </div>
              <span class="fc-chip plain">未知</span>
            </div>
          </div>
        </div>
      </div>

      <div v-else-if="currentTab === 'members'" class="fc-cols">
        <div class="fc-card">
          <div class="fc-toolbar">
            <h2 class="fc-panel-title" style="margin: 0">成员</h2>
            <span class="fc-chip plain">{{ detail.members.length }} 人</span>
            <div style="flex: 1" />
            <button v-if="isOwner" class="fc-btn" @click="showInviteForm = true">
              <FcIcon name="link" :size="16" />
              生成邀请
            </button>
          </div>
          <table class="fc-table">
            <thead>
              <tr>
                <th>玩家</th>
                <th>角色</th>
                <th>权限</th>
                <th>设备</th>
                <th v-if="isOwner" />
              </tr>
            </thead>
            <tbody>
              <tr v-for="member in detail.members" :key="member.deviceId">
                <td>
                  <strong>{{ member.gameName }}</strong>
                  <div class="fc-mono fc-muted">{{ member.offlineUuid }}</div>
                </td>
                <td>
                  <span class="fc-chip" :class="member.role === 'owner' ? 'success' : 'plain'">
                    {{ roleLabel(member.role) }}
                  </span>
                </td>
                <td>
                  {{ member.canHost ? '可托管' : '不可托管' }} · {{ member.canBackup ? '可备份' : '不可备份' }}
                </td>
                <td class="fc-mono">{{ member.deviceId.slice(0, 12) }}…</td>
                <td v-if="isOwner">
                  <button
                    v-if="member.role !== 'owner'"
                    class="fc-btn ghost"
                    style="color: var(--fc-danger)"
                    @click="revokeMember(member)"
                  >
                    撤销
                  </button>
                </td>
              </tr>
            </tbody>
          </table>

          <div class="fc-divider" />
          <h3 class="fc-panel-title">邀请</h3>
          <table class="fc-table">
            <thead>
              <tr>
                <th>邀请</th>
                <th>创建</th>
                <th>到期</th>
                <th>状态</th>
                <th v-if="isOwner" />
              </tr>
            </thead>
            <tbody>
              <tr v-for="invite in detail.invites" :key="invite.inviteId">
                <td class="fc-mono">{{ invite.inviteId.slice(0, 10) }}…</td>
                <td>{{ formatTime(invite.createdAt) }}</td>
                <td>{{ invite.expiresAt ? formatTime(invite.expiresAt) : '永不过期' }}</td>
                <td>
                  <span class="fc-chip" :class="invite.revoked ? 'danger' : invite.expiresAt && new Date(invite.expiresAt) <= new Date() ? 'warning' : 'success'">
                    {{ invite.revoked ? '已撤销' : invite.expiresAt && new Date(invite.expiresAt) <= new Date() ? '已过期' : '有效' }}
                  </span>
                </td>
                <td v-if="isOwner">
                  <button class="fc-btn ghost" @click="copyInvite(invite)">复制</button>
                  <button v-if="!invite.revoked" class="fc-btn ghost" style="color: var(--fc-danger)" @click="revokeInvite(invite)">撤销</button>
                </td>
              </tr>
              <tr v-if="!detail.invites.length">
                <td colspan="5" class="fc-muted">还没有生成邀请。</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="fc-card">
          <h3 class="fc-panel-title">签名与撤销</h3>
          <p class="fc-muted" style="line-height: 1.6; margin-top: 0">
            成员列表与邀请撤销都由房主签名并随修订递增。删除成员会自动撤销其设备、准入邀请并保留游戏名，防止新设备继承身份。
          </p>
          <dl class="fc-kv">
            <dt>已撤销设备</dt>
            <dd>{{ detail.revokedDeviceIds.length }}</dd>
            <dt>已撤销邀请</dt>
            <dd>{{ detail.revokedInviteIds.length }}</dd>
            <dt>房主公钥</dt>
            <dd class="fc-mono">{{ detail.ownerPublicKey.slice(0, 28) }}…</dd>
          </dl>
        </div>
      </div>

      <div v-else-if="currentTab === 'rules'" class="fc-cols">
        <div class="fc-card">
          <h2 class="fc-panel-title">世界规则</h2>
          <div class="fc-card" style="padding: 4px 14px; margin-bottom: 16px">
            <label class="fc-checkline">
              <input v-model="rules.pvp" type="checkbox" :disabled="!isOwner">
              <span class="fc-grow">允许 PVP</span>
            </label>
            <label class="fc-checkline">
              <input v-model="rules.allowCheats" type="checkbox" :disabled="!isOwner">
              <span class="fc-grow">允许作弊（受权命令，不自动授予 OP）</span>
            </label>
            <label class="fc-checkline">
              <input v-model="rules.keepInventory" type="checkbox" :disabled="!isOwner">
              <span class="fc-grow">死亡不掉落</span>
            </label>
            <label class="fc-checkline">
              <input v-model="hostPolicy.allowMemberHost" type="checkbox" :disabled="!isOwner">
              <span class="fc-grow">允许授权成员托管</span>
            </label>
            <label class="fc-checkline">
              <input v-model="hostPolicy.allowMemberBackup" type="checkbox" :disabled="!isOwner">
              <span class="fc-grow">允许授权成员备份</span>
            </label>
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px">
            <div class="fc-field">
              <label for="fc-detail-difficulty">难度</label>
              <select id="fc-detail-difficulty" v-model="rules.difficulty" class="fc-select" :disabled="!isOwner">
                <option value="peaceful">和平</option>
                <option value="easy">简单</option>
                <option value="normal">普通</option>
                <option value="hard">困难</option>
              </select>
            </div>
            <div class="fc-field">
              <label for="fc-detail-gamemode">游戏模式</label>
              <select id="fc-detail-gamemode" v-model="rules.gameMode" class="fc-select" :disabled="!isOwner">
                <option value="survival">生存</option>
                <option value="creative">创造</option>
                <option value="adventure">冒险</option>
                <option value="spectator">旁观</option>
              </select>
            </div>
          </div>
          <div class="fc-field" style="max-width: 180px">
            <label for="fc-detail-max">人数上限</label>
            <input id="fc-detail-max" v-model.number="rules.maxPlayers" class="fc-input" type="number" min="1" max="64" :disabled="!isOwner">
          </div>
          <p v-if="rulesError" class="fc-error">{{ rulesError }}</p>
          <button v-if="isOwner" class="fc-btn" :disabled="savingRules" @click="saveRules">
            <FcIcon name="check" :size="16" />
            {{ savingRules ? '正在签名发布…' : '保存并签名发布' }}
          </button>
          <p v-else class="fc-muted">只有房主可以修改并发布规则。</p>
        </div>
        <div class="fc-card">
          <h3 class="fc-panel-title">身份验证</h3>
          <p style="margin-top: 0">
            {{ detail.summary.authMode === 'official-online' ? '官方在线模式' : '关闭正版验证（私人离线模式）' }}
          </p>
          <div class="fc-note">
            私人离线模式仍需要设备密钥与固定游戏身份验证；更改验证模式会造成角色 UUID 差异，必须在停服、备份并明确迁移规则后处理。本批次只读展示。
          </div>
          <p class="fc-muted" style="line-height: 1.6">
            部分规则需要停服保存后重新启动服务端才会生效，不会在发布后虚报为已应用。
          </p>
        </div>
      </div>

      <div v-else-if="currentTab === 'pack'" class="fc-card">
        <h2 class="fc-panel-title">整合包</h2>
        <dl class="fc-kv">
          <dt>当前发布摘要</dt>
          <dd class="fc-mono">{{ detail.summary.packDigest === zeroDigest ? '尚未发布' : detail.summary.packDigest }}</dd>
          <dt>绑定修订</dt>
          <dd>r{{ detail.summary.revision }}</dd>
        </dl>
        <div class="fc-note info" style="margin-top: 16px">
          整合包草稿、差异清单、合法来源下载与导出将在 D3 批次接入。当前不会上传或修改任何本地实例文件。
        </div>
      </div>

      <div v-else class="fc-card">
        <h2 class="fc-panel-title">存档与托管</h2>
        <p class="fc-muted" style="line-height: 1.65">
          世界快照、内容寻址备份、托管任期与正常移交将在 D4/D5 批次接入。当前页面不会复制或修改世界目录。
        </p>
        <div class="fc-note">
          未取得权威最新快照或排他托管权时，Frees Craft 不会自动启动服务端，也不会合并运行中的世界文件。
        </div>
      </div>
    </template>

    <!-- invite creation -->
    <div v-if="showInviteForm" class="fc-overlay" role="dialog" aria-modal="true" aria-labelledby="fc-invite-title" @click.self="showInviteForm = false">
      <div class="fc-modal" style="max-width: 560px">
        <div class="fc-modal-head">
          <div>
            <h2 id="fc-invite-title">生成邀请</h2>
            <p>邀请由房主签名，包含当前房间清单快照；默认 24 小时有效。</p>
          </div>
          <button class="fc-icon-btn" aria-label="关闭" @click="showInviteForm = false">
            <FcIcon name="close" />
          </button>
        </div>
        <div class="fc-field">
          <label for="fc-invite-role">角色</label>
          <select id="fc-invite-role" v-model="inviteRole" class="fc-select">
            <option value="member">成员</option>
            <option value="admin">管理员</option>
          </select>
        </div>
        <label class="fc-checkline">
          <input v-model="inviteCanHost" type="checkbox">
          <span class="fc-grow">允许该成员托管世界</span>
        </label>
        <label class="fc-checkline">
          <input v-model="inviteCanBackup" type="checkbox">
          <span class="fc-grow">允许该成员持有备份</span>
        </label>
        <div class="fc-field" style="margin-top: 14px">
          <label for="fc-invite-expiry">有效期</label>
          <select id="fc-invite-expiry" v-model="inviteExpiry" class="fc-select">
            <option value="24h">24 小时</option>
            <option value="7d">7 天</option>
            <option value="never">永不过期</option>
          </select>
        </div>
        <p v-if="inviteError" class="fc-error">{{ inviteError }}</p>
        <div v-if="generatedCode" class="fc-field">
          <label for="fc-invite-result">邀请凭据</label>
          <textarea id="fc-invite-result" class="fc-textarea" readonly :value="generatedCode" />
          <button class="fc-btn secondary" style="align-self: flex-start" @click="copyText(generatedCode)">
            <FcIcon name="copy" :size="16" />
            复制邀请
          </button>
        </div>
        <div class="fc-modal-actions">
          <button class="fc-btn secondary" @click="showInviteForm = false">关闭</button>
          <button class="fc-btn" :disabled="creatingInvite" @click="generateInvite">
            <FcIcon name="link" :size="16" />
            {{ creatingInvite ? '正在签名…' : generatedCode ? '再生成一张' : '生成邀请' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed, reactive, ref, watch } from 'vue'
import {
  FreesCraftServiceKey,
  type FreesCraftHostPolicy,
  type FreesCraftInviteSummary,
  type FreesCraftMember,
  type FreesCraftRoomDetail,
  type FreesCraftRules,
} from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import FcIcon from '@/components/frees-craft/FcIcon.vue'

const props = defineProps<{ roomId: string }>()
const emit = defineEmits<{ back: []; changed: [] }>()
const service = useService(FreesCraftServiceKey)

const detail = ref<FreesCraftRoomDetail | null>(null)
const loading = ref(false)
const error = ref('')
const currentTab = ref<'overview' | 'members' | 'rules' | 'pack' | 'world'>('overview')
const tabs = [
  { key: 'overview', label: '概览' },
  { key: 'members', label: '成员与邀请' },
  { key: 'rules', label: '游戏规则' },
  { key: 'pack', label: '整合包' },
  { key: 'world', label: '存档与托管' },
] as const

const rules = reactive<FreesCraftRules>({
  pvp: false, allowCheats: false, difficulty: 'normal', gameMode: 'survival', maxPlayers: 8, keepInventory: true,
})
const hostPolicy = reactive<FreesCraftHostPolicy>({ allowMemberHost: true, allowMemberBackup: true })
const savingRules = ref(false)
const rulesError = ref('')
const isOwner = computed(() => detail.value?.summary.localRole === 'owner')
const owner = computed(() => detail.value?.members.find((member) => member.role === 'owner'))

const showInviteForm = ref(false)
const inviteRole = ref<'member' | 'admin'>('member')
const inviteCanHost = ref(false)
const inviteCanBackup = ref(true)
const inviteExpiry = ref<'24h' | '7d' | 'never'>('24h')
const creatingInvite = ref(false)
const inviteError = ref('')
const generatedCode = ref('')

async function load() {
  loading.value = true
  error.value = ''
  try {
    detail.value = await service.getRoom(props.roomId)
    Object.assign(rules, detail.value.rules)
    Object.assign(hostPolicy, detail.value.hostPolicy)
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  } finally {
    loading.value = false
  }
}

watch(() => props.roomId, load, { immediate: true })

async function saveRules() {
  savingRules.value = true
  rulesError.value = ''
  try {
    await service.updateRules(props.roomId, { ...rules })
    if (isOwner.value) await service.updateHostPolicy(props.roomId, { ...hostPolicy })
    await load()
    emit('changed')
  } catch (e: any) {
    rulesError.value = e?.message ?? String(e)
  } finally {
    savingRules.value = false
  }
}

async function revokeMember(member: FreesCraftMember) {
  if (!window.confirm(`撤销 ${member.gameName} 的访问？其设备、准入邀请和游戏名都会被保留撤销。`)) return
  try {
    await service.revokeMember(props.roomId, member.deviceId)
    await load()
    emit('changed')
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  }
}

async function revokeInvite(invite: FreesCraftInviteSummary) {
  if (!window.confirm(`撤销邀请 ${invite.inviteId.slice(0, 10)}…？`)) return
  try {
    await service.revokeInvite(props.roomId, invite.inviteId)
    await load()
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  }
}

async function generateInvite() {
  creatingInvite.value = true
  inviteError.value = ''
  generatedCode.value = ''
  try {
    const now = Date.now()
    const expiresAt = inviteExpiry.value === 'never'
      ? null
      : new Date(now + (inviteExpiry.value === '24h' ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000)).toISOString()
    const invite = await service.createInvite(props.roomId, {
      role: inviteRole.value,
      canHost: inviteCanHost.value,
      canBackup: inviteCanBackup.value,
      expiresAt,
    })
    generatedCode.value = invite.code ?? ''
    if (!generatedCode.value) throw new Error('邀请凭据未返回')
    await load()
  } catch (e: any) {
    inviteError.value = e?.message ?? String(e)
  } finally {
    creatingInvite.value = false
  }
}

async function copyInvite(invite: FreesCraftInviteSummary) {
  if (invite.code) return copyText(invite.code)
  try {
    const fresh = await service.getRoom(props.roomId)
    const matching = fresh.invites.find((candidate) => candidate.inviteId === invite.inviteId)
    if (matching?.code) await copyText(matching.code)
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  }
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    windowController.writeClipboard(text)
  }
}

const zeroDigest = '0'.repeat(64)
const roleLabel = (role: string) => role === 'owner' ? '房主' : role === 'admin' ? '管理员' : '成员'
const formatTime = (iso: string) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '未知' : date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
</script>
