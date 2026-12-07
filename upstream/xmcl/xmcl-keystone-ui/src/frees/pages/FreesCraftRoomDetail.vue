<template>
  <div class="room-detail">
    <div class="room-header">
      <button class="ui-icon-btn" aria-label="返回" @click="$emit('back')">
        <FcIcon name="back" />
      </button>
      <div class="room-header-copy">
        <h1>
          {{ detail?.summary.name || '正在加载…' }}
        </h1>
        <p v-if="detail">
          私人世界 · {{ detail.summary.authMode === 'official-online' ? '正版认证' : '私人离线' }} ·
          房主
          {{ detail.members.find((m) => m.role === 'owner')?.gameName || '未知' }}
        </p>
      </div>
      <div class="ui-page-actions">
        <button class="ui-btn secondary" :disabled="loading" @click="load">
          <FcIcon name="refresh" :size="16" />
          刷新
        </button>
        <button class="ui-btn primary" :disabled="enterBusy || !enterEnabled" @click="enterWorld">
          <FcIcon name="play" :size="16" />
          {{ enterBusy ? '正在准备…' : enterLabel }}
        </button>
      </div>
    </div>

    <p v-if="error" class="ui-error">{{ error }}</p>
    <div v-if="loading && !detail" class="ui-muted">正在读取签名房间…</div>

    <template v-if="detail">
      <div class="room-tabs" role="tablist">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          class="room-tab"
          :class="{ active: currentTab === tab.key }"
          role="tab"
          :aria-selected="currentTab === tab.key"
          @click="currentTab = tab.key"
        >
          {{ tab.label }}
        </button>
      </div>

      <div v-if="currentTab === 'overview'" class="room-overview">
        <section class="room-world-summary">
          <img :src="worldArtwork" alt="" class="room-world-art" />
          <div class="room-world-copy">
            <span class="room-eyebrow">世界概况</span>
            <h2>{{ pack ? `Minecraft ${pack.minecraft}` : '准备好后，和好友一起进入世界' }}</h2>
            <p>
              {{
                pack
                  ? `${pack.loader.name === 'vanilla' ? '原版' : pack.loader.name} ${pack.loader.version || ''}`
                  : '先发布房间整合包，再准备游戏环境。'
              }}
            </p>
            <div class="room-badges">
              <span class="ui-chip plain">{{ detail.members.length }} 位成员</span
              ><span class="ui-chip plain">{{
                detail.hostPolicy.allowMemberHost ? '成员可托管' : '房主托管'
              }}</span
              ><span class="ui-chip" :class="serverStatusClass">{{ serverStatusLabel }}</span>
            </div>
          </div>
        </section>
        <div class="room-status-strip">
          <div>
            <FcIcon name="check" :size="18" /><span
              ><strong>世界规则已验证</strong><small>已通过房主签名校验</small></span
            >
          </div>
          <div>
            <FcIcon name="network" :size="18" /><span
              ><strong>{{
                isSessionReady ? '好友连接已建立' : '尚未连接好友'
              }}</strong
              ><small>{{ isSessionReady ? fcState?.sessionRemoteGameName : '连接后即可共同进入世界' }}</small></span
            >
          </div>
          <div>
            <FcIcon name="archive" :size="18" /><span
              ><strong>{{
                snapshots.length ? `${snapshots.length} 份存档快照` : '尚未创建快照'
              }}</strong
              ><small>{{
                snapshots.length
                  ? `最近保存 ${formatTime(snapshots[0].createdAt)}`
                  : '安全停服时会自动备份'
              }}</small></span
            >
          </div>
        </div>
        <div v-if="fcState?.sessions?.length" class="room-session-list">
          <h3 class="room-title">连接状态</h3>
          <div class="room-sessions-grid">
            <div
              v-for="session in roomSessions"
              :key="session.connectionId"
              class="room-session-card"
            >
              <div class="room-session-header">
                <span class="ui-chip" :class="session.role === 'host' ? 'success' : 'plain'">
                  {{ session.role === 'host' ? '主机' : '成员' }}
                </span>
                <span class="ui-chip" :class="session.status === 'authorized' ? 'success' : session.status === 'failed' ? 'danger' : 'warning'">
                  {{ sessionStatusLabel(session.status) }}
                </span>
              </div>
              <div class="room-session-body">
                <p style="margin: 0 0 4px; font-weight: 600; font-size: 13px">
                  {{ session.remoteGameName || (session.role === 'host' ? '等待成员认证' : '等待主机认证') }}
                </p>
                <p class="ui-mono" style="font-size: 11px; color: var(--text-3); margin: 0 0 8px">
                  {{ session.connectionId.slice(0, 12) }}…
                </p>
                <div v-if="session.joinPort > 0" class="ui-dim" style="font-size: 11px; margin-bottom: 6px">
                  本地代理端口 {{ session.joinPort }}
                </div>
                <div class="room-session-actions">
                  <button
                    v-if="session.role === 'host' && session.status === 'offering' && pendingAnswerConnectionId !== session.connectionId"
                    class="ui-btn ghost"
                    style="font-size: 11px"
                    :disabled="sessionBusy"
                    @click="pendingAnswerConnectionId = session.connectionId; pendingAnswerToken = ''"
                  >
                    应用应答
                  </button>
                  <button
                    v-if="session.status !== 'closed'"
                    class="ui-btn ghost"
                    style="font-size: 11px; color: var(--danger)"
                    :disabled="sessionBusy"
                    @click="closeSessionById(session.connectionId)"
                  >
                    断开
                  </button>
                </div>
                <div v-if="pendingAnswerConnectionId === session.connectionId" class="room-session-answer">
                  <textarea
                    v-model="pendingAnswerToken"
                    class="ui-input room-textarea"
                    rows="2"
                    placeholder="粘贴成员应答令牌"
                  />
                  <div style="display: flex; gap: 6px; margin-top: 4px">
                    <button
                      class="ui-btn primary"
                      style="font-size: 11px"
                      :disabled="!pendingAnswerToken.trim() || sessionBusy"
                      @click="applyAnswerForSession(session.connectionId)"
                    >
                      确认
                    </button>
                    <button class="ui-btn ghost" style="font-size: 11px" @click="pendingAnswerConnectionId = ''">
                      取消
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="room-overview-bottom">
          <section class="room-section">
            <h2 class="room-title">一起开始</h2>
            <div class="room-start-steps">
              <button @click="currentTab = 'members'">
                <span>1</span>
                <div><strong>邀请好友</strong><small>把邀请凭据发给信任的人</small></div>
                <FcIcon name="chevron" :size="16" /></button
              ><button @click="currentTab = 'pack'">
                <span>2</span>
                <div>
                  <strong>准备整合包</strong
                  ><small>{{
                    detail.summary.packDigest === zeroDigest
                      ? '发布这个世界使用的游戏内容'
                      : '检查本机游戏与房间版本是否一致'
                  }}</small>
                </div>
                <FcIcon name="chevron" :size="16" /></button
              ><button @click="currentTab = 'world'">
                <span>3</span>
                <div><strong>连接与托管</strong><small>查看服务端、好友连接和备份</small></div>
                <FcIcon name="chevron" :size="16" />
              </button>
            </div>
          </section>
          <section class="room-section room-secondary">
            <h2 class="room-title">世界设置</h2>
            <dl class="room-facts">
              <dt>房主</dt>
              <dd>{{ owner?.gameName || '未知' }}</dd>
              <dt>验证方式</dt>
              <dd>{{ detail.summary.authMode === 'official-online' ? '正版认证' : '私人离线' }}</dd>
              <dt>备份权限</dt>
              <dd>{{ detail.hostPolicy.allowMemberBackup ? '授权成员可备份' : '仅房主备份' }}</dd>
            </dl>
            <button class="ui-btn ghost" @click="currentTab = 'rules'">查看游戏规则</button>
          </section>
        </div>
      </div>

      <div v-else-if="currentTab === 'members'" class="room-columns">
        <div class="room-section">
          <div class="room-toolbar">
            <h2 class="room-title" style="margin: 0">成员</h2>
            <span class="ui-chip plain">{{ detail.members.length }} 人</span>
            <div style="flex: 1" />
            <button v-if="isOwner" class="ui-btn primary" @click="showInviteForm = true">
              <FcIcon name="link" :size="16" />
              生成邀请
            </button>
          </div>
          <table class="room-table">
            <thead>
              <tr>
                <th>玩家</th>
                <th>角色</th>
                <th>权限</th>

                <th v-if="isOwner" />
              </tr>
            </thead>
            <tbody>
              <tr v-for="member in detail.members" :key="member.deviceId">
                <td>
                  <strong>{{ member.gameName }}</strong>
                  <details class="room-inline-details">
                    <summary>设备详情</summary>
                    <p class="ui-mono">{{ member.offlineUuid }}<br />{{ member.deviceId }}</p>
                  </details>
                </td>
                <td>
                  <span class="ui-chip" :class="member.role === 'owner' ? 'success' : 'plain'">
                    {{ roleLabel(member.role) }}
                  </span>
                </td>
                <td>
                  {{ member.canHost ? '可托管' : '不可托管' }} ·
                  {{ member.canBackup ? '可备份' : '不可备份' }}
                </td>

                <td v-if="isOwner">
                  <button
                    v-if="member.role !== 'owner'"
                    class="ui-btn ghost"
                    style="color: var(--danger)"
                    @click="revokeMember(member)"
                  >
                    撤销
                  </button>
                </td>
              </tr>
            </tbody>
          </table>

          <div class="room-divider" />
          <h3 class="room-title">邀请</h3>
          <table class="room-table">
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
                <td class="ui-mono">{{ invite.inviteId.slice(0, 10) }}…</td>
                <td>{{ formatTime(invite.createdAt) }}</td>
                <td>{{ invite.expiresAt ? formatTime(invite.expiresAt) : '永不过期' }}</td>
                <td>
                  <span
                    class="ui-chip"
                    :class="
                      invite.revoked
                        ? 'danger'
                        : invite.expiresAt && new Date(invite.expiresAt) <= new Date()
                          ? 'warning'
                          : 'success'
                    "
                  >
                    {{
                      invite.revoked
                        ? '已撤销'
                        : invite.expiresAt && new Date(invite.expiresAt) <= new Date()
                          ? '已过期'
                          : '有效'
                    }}
                  </span>
                </td>
                <td v-if="isOwner">
                  <button class="ui-btn ghost" @click="copyInvite(invite)">复制</button>
                  <button
                    v-if="!invite.revoked"
                    class="ui-btn ghost"
                    style="color: var(--danger)"
                    @click="revokeInvite(invite)"
                  >
                    撤销
                  </button>
                </td>
              </tr>
              <tr v-if="!detail.invites.length">
                <td colspan="5" class="ui-dim">还没有生成邀请。</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="room-section">
          <h3 class="room-title">访问权限</h3>
          <p class="ui-dim" style="line-height: 1.6; margin-top: 0">
            只有受邀好友可以加入。撤销成员后，该设备将无法再次连接；其原有玩家身份不会转交给新设备。
          </p>
          <dl class="room-facts">
            <dt>已撤销设备</dt>
            <dd>{{ detail.revokedDeviceIds.length }}</dd>
            <dt>已撤销邀请</dt>
            <dd>{{ detail.revokedInviteIds.length }}</dd>
          </dl>
          <details class="room-advanced">
            <summary>身份校验信息</summary>
            <p class="ui-mono">{{ detail.ownerPublicKey }}</p>
          </details>
        </div>
      </div>

      <div v-else-if="currentTab === 'rules'" class="room-columns">
        <div class="room-section">
          <h2 class="room-title">世界规则</h2>
          <div class="room-rule-toggles">
            <label class="room-toggle">
              <input v-model="rules.pvp" type="checkbox" :disabled="!isOwner" />
              <span class="room-grow">允许 PVP</span>
            </label>
            <label class="room-toggle">
              <input v-model="rules.allowCheats" type="checkbox" :disabled="!isOwner" />
              <span class="room-grow">允许授权玩家使用命令</span>
            </label>
            <label class="room-toggle">
              <input v-model="rules.keepInventory" type="checkbox" :disabled="!isOwner" />
              <span class="room-grow">死亡不掉落</span>
            </label>
            <label class="room-toggle">
              <input v-model="hostPolicy.allowMemberHost" type="checkbox" :disabled="!isOwner" />
              <span class="room-grow">允许授权成员托管</span>
            </label>
            <label class="room-toggle">
              <input v-model="hostPolicy.allowMemberBackup" type="checkbox" :disabled="!isOwner" />
              <span class="room-grow">允许授权成员备份</span>
            </label>
          </div>
          <div class="room-rule-fields">
            <div class="ui-field">
              <label for="fc-detail-difficulty">难度</label>
              <select
                id="fc-detail-difficulty"
                v-model="rules.difficulty"
                class="ui-select"
                :disabled="!isOwner"
              >
                <option value="peaceful">和平</option>
                <option value="easy">简单</option>
                <option value="normal">普通</option>
                <option value="hard">困难</option>
              </select>
            </div>
            <div class="ui-field">
              <label for="fc-detail-gamemode">游戏模式</label>
              <select
                id="fc-detail-gamemode"
                v-model="rules.gameMode"
                class="ui-select"
                :disabled="!isOwner"
              >
                <option value="survival">生存</option>
                <option value="creative">创造</option>
                <option value="adventure">冒险</option>
                <option value="spectator">旁观</option>
              </select>
            </div>
            <div class="ui-field">
              <label for="fc-detail-max">人数上限</label>
              <input
                id="fc-detail-max"
                v-model.number="rules.maxPlayers"
                class="ui-input"
                type="number"
                min="1"
                max="64"
                :disabled="!isOwner"
              />
            </div>
          </div>
          <p v-if="rulesError" class="ui-error">{{ rulesError }}</p>
          <button v-if="isOwner" class="ui-btn primary" :disabled="savingRules" @click="saveRules">
            <FcIcon name="check" :size="16" />
            {{ savingRules ? '正在签名发布…' : '保存并签名发布' }}
          </button>
          <p v-else class="ui-dim">只有房主可以修改并发布规则。</p>
        </div>
        <div class="room-section">
          <h3 class="room-title">身份验证</h3>
          <p style="margin-top: 0">
            {{
              detail.summary.authMode === 'official-online'
                ? '官方在线模式'
                : '关闭正版验证（私人离线模式）'
            }}
          </p>
          <div class="room-note">
            每位成员仍须通过设备身份验证。当前验证方式只读；切换方式需要先停服、备份并处理玩家资料迁移。
          </div>
          <p class="ui-dim" style="line-height: 1.6">
            规则发布后，部分改动需要安全停止并重新启动世界才会生效。
          </p>
        </div>
      </div>

      <div v-else-if="currentTab === 'pack'" class="room-columns">
        <div class="room-section">
          <div class="room-toolbar">
            <h2 class="room-title" style="margin: 0">整合包</h2>
            <span class="ui-chip plain">{{ pack ? `r${pack.revision}` : '尚未发布' }}</span>
            <div style="flex: 1" />
            <span class="ui-dim" style="font-size: 12px">{{
              pack ? formatBytes(pack.bytes) : ''
            }}</span>
          </div>
          <template v-if="pack">
            <dl class="room-facts" style="margin-bottom: 14px">
              <dt>Minecraft</dt>
              <dd>{{ pack.minecraft }} · {{ pack.loader.name }} {{ pack.loader.version }}</dd>
              <dt>文件数</dt>
              <dd>{{ pack.files.length }}</dd>
              <dt>发布时间</dt>
              <dd>{{ formatTime(pack.createdAt) }}</dd>
            </dl>
            <table class="room-table">
              <thead>
                <tr>
                  <th>路径</th>
                  <th>范围</th>
                  <th>大小</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="file in pack.files.slice(0, 60)" :key="file.path">
                  <td class="ui-mono">{{ file.path }}</td>
                  <td>
                    {{
                      file.side === 'both' ? '通用' : file.side === 'client' ? '客户端' : '服务端'
                    }}
                  </td>
                  <td>{{ formatBytes(file.bytes) }}</td>
                </tr>
              </tbody>
            </table>
            <details class="room-advanced">
              <summary>签名与文件校验</summary>
              <p class="ui-mono">{{ pack.digest }}</p>
              <p v-for="file in pack.files.slice(0, 60)" :key="file.path" class="ui-mono">
                {{ file.path }}<br />{{ file.sha256 }}
              </p>
            </details>
            <p v-if="pack.files.length > 60" class="ui-dim" style="font-size: 12px">
              仅展示前 60 个文件。
            </p>
          </template>
          <p v-else class="ui-dim">这个房间还没有已签名的整合包版本。</p>
        </div>
        <div class="room-section">
          <h3 class="room-title">准备与同步</h3>
          <div class="ui-field">
            <label for="fc-pack-instance">本机实例</label>
            <select
              id="fc-pack-instance"
              v-model="selectedInstance"
              class="ui-select"
              :disabled="!isOwner || !instances.length"
            >
              <option v-for="instance in instances" :key="instance.path" :value="instance.path">
                {{ instance.name || instance.path }} · {{ instance.version }}
              </option>
            </select>
            <small>只扫描 mods/config 等共享内容；不会读取存档、设置、截图或光影。</small>
          </div>
          <p v-if="!instances.length" class="room-note">还没有可用的游戏实例。</p>
          <p v-if="packError" class="ui-error">{{ packError }}</p>
          <div v-if="isOwner" style="display: flex; gap: 10px; flex-wrap: wrap">
            <button
              class="ui-btn primary"
              :disabled="publishing || !selectedInstance"
              @click="publishPack"
            >
              <FcIcon name="upload" :size="16" />
              {{ publishing ? '正在扫描并签名…' : '扫描并发布' }}
            </button>
            <button
              class="ui-btn secondary"
              :disabled="diffing || !selectedInstance || !pack"
              @click="runDiff"
            >
              <FcIcon name="file" :size="16" />
              {{ diffing ? '正在比对…' : '检查本机差异' }}
            </button>
          </div>
          <p v-else class="ui-dim">只有房主可以发布整合包版本。</p>
          <template v-if="diff">
            <div class="room-divider" />
            <div class="room-badges">
              <span class="ui-chip success">已就绪 {{ diff.ok }}</span>
              <span class="ui-chip warning">缺失 {{ diff.missing }}</span>
              <span class="ui-chip plain">可复用 {{ diff.reuse }}</span>
              <span class="ui-chip danger">需更新 {{ diff.update }}</span>
            </div>
            <p class="ui-dim" style="font-size: 12px; line-height: 1.6">
              需下载 {{ formatBytes(diff.missingBytes + diff.updateBytes) }} · 可复用
              {{ formatBytes(diff.reuseBytes) }} · 多余文件
              {{ diff.extra.length }} 个（只隔离，不删除）。
            </p>
            <div v-if="diff.extra.length" class="room-note" style="font-size: 12px">
              多余文件示例：{{ diff.extra.slice(0, 6).join('、') }}
            </div>
          </template>
          <div class="room-divider" />
          <h3 class="room-title">成员同步</h3>
          <p class="ui-dim" style="font-size: 12px">
            先连接好友，再将所选实例同步到房间发布的版本。已有且校验通过的文件会继续复用。
          </p>
          <div style="display: flex; gap: 10px; flex-wrap: wrap">
            <button
              class="ui-btn secondary"
              :disabled="p2pBusy || !pack || !selectedInstance"
              @click="prepareShare"
            >
              准备共享
            </button>
            <button
              class="ui-btn primary"
              :disabled="p2pBusy || !pack || !selectedInstance || !isSessionReady"
              @click="syncPack"
            >
              <FcIcon name="download" :size="16" />
              {{ p2pBusy ? '正在传输…' : '从主机同步整合包' }}
            </button>
          </div>
          <div
            v-if="packTransfer && packTransfer.status !== 'idle'"
            class="room-note"
            style="margin-top: 10px"
          >
            <template v-if="packTransfer.status === 'transferring'">
              正在传输 {{ packTransfer.file }} · 已完成 {{ packTransfer.files }} 个文件 ·
              {{ formatBytes(packTransfer.bytes) }} /
              {{ formatBytes(packTransfer.totalBytes) }}
            </template>
            <template v-else-if="packTransfer.status === 'done'"
              >同步完成：{{ packTransfer.files }} 个文件，{{
                formatBytes(packTransfer.bytes)
              }}。</template
            >
            <template v-else-if="packTransfer.status === 'failed'"
              >同步失败：{{ packTransfer.error }}</template
            >
            <template v-else>正在校验签名清单…</template>
          </div>
          <p v-if="p2pError" class="ui-error">{{ p2pError }}</p>
          <details class="room-advanced">
            <summary>文件安全与同步说明</summary>
            <p>
              发布只创建签名清单与摘要；文件只在成员主动同步时经已验证设备通道传输。下载后逐个校验
              SHA-256 并原子替换。
            </p>
          </details>
        </div>
      </div>

      <div v-else class="room-storage">
        <div class="room-section">
          <div class="room-toolbar">
            <h2 class="room-title" style="margin: 0">存档快照</h2>
            <span class="ui-chip plain">{{ snapshots.length }} 个</span>
          </div>
          <table v-if="snapshots.length" class="room-table">
            <thead>
              <tr>
                <th>序号</th>
                <th>时间</th>
                <th>文件</th>
                <th>大小</th>
                <th />
              </tr>
            </thead>
            <tbody>
              <tr v-for="snapshot in snapshots" :key="snapshot.digest">
                <td>#{{ snapshot.sequence }} <span v-if="snapshot.kind === 'backup'" class="ui-muted">本地备份</span><details class="room-inline-details"><summary>校验信息</summary><code>{{ snapshot.digest }}</code></details></td>
                <td>{{ formatTime(snapshot.createdAt) }}</td>
                <td>{{ snapshot.files }}</td>
                <td>{{ formatBytes(snapshot.bytes) }}</td>

                <td>
                  <div style="display: flex; gap: 6px">
                    <button
                      v-if="isOwner || detail.summary.canHost"
                      class="ui-btn ghost"
                      :disabled="snapshotBusy"
                      @click="restore(snapshot)"
                    >
                      恢复到实例
                    </button>
                    <button
                      v-if="
                        snapshot.kind !== 'backup' && (isOwner || detail.summary.canHost) &&
                        server?.status !== 'running' &&
                        server?.status !== 'starting'
                      "
                      class="ui-btn ghost"
                      :disabled="snapshotBusy"
                      @click="restoreServer(snapshot)"
                    >
                      恢复到服务端
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
          <p v-else class="ui-dim">还没有快照。快照必须在服务端停止后创建。</p>
        </div>
        <div class="room-tools">
          <details class="room-tool">
            <summary>创建实例快照<FcIcon name="chevron" :size="16" /></summary>
            <div class="room-tool-body">
              <div class="ui-field">
                <label for="fc-snap-instance">实例</label>
                <select id="fc-snap-instance" v-model="selectedInstance" class="ui-select">
                  <option v-for="instance in instances" :key="instance.path" :value="instance.path">
                    {{ instance.name || instance.path }}
                  </option>
                </select>
              </div>
              <div class="ui-field">
                <label for="fc-snap-world">世界目录</label>
                <select id="fc-snap-world" v-model="selectedWorld" class="ui-select">
                  <option v-for="world in worlds" :key="world.name" :value="world.name">
                    {{ world.name }}
                  </option>
                </select>
                <small>只列出实例 saves/ 下的真实目录；不会读取运行中的服务端目录。</small>
              </div>
              <div class="ui-field">
                <label for="fc-snap-note">备注（可选）</label>
                <input
                  id="fc-snap-note"
                  v-model="snapshotNote"
                  class="ui-input"
                  maxlength="200"
                  placeholder="例如：停服后的稳定快照"
                />
              </div>
              <label class="room-toggle" style="border: 0">
                <input v-model="confirmedStopped" type="checkbox" />
                <span class="room-grow">我确认该实例的 Minecraft 服务端已停止</span>
              </label>
              <p v-if="snapshotError" class="ui-error">{{ snapshotError }}</p>
              <button
                class="ui-btn primary"
                style="margin-top: 10px"
                :disabled="snapshotBusy || !selectedWorld || !confirmedStopped"
                @click="createSnapshot"
              >
                <FcIcon name="archive" :size="16" />
                {{ snapshotBusy ? '正在校验并提交…' : '生成实例快照' }}
              </button>
            </div>
          </details>
          <details class="room-tool">
            <summary>备份房间服务端世界<FcIcon name="chevron" :size="16" /></summary>
            <div class="room-tool-body">
              <p class="ui-dim" style="font-size: 12px">
                直接读取本房间真实服务端目录下的世界存档。安全停止时会自动生成一份“安全停止自动备份”。
              </p>
              <label class="room-toggle" style="border: 0">
                <input v-model="serverSnapshotConfirmed" type="checkbox" />
                <span class="room-grow">我确认房间服务端已停止</span>
              </label>
              <button
                class="ui-btn secondary"
                style="margin-top: 10px"
                :disabled="
                  snapshotBusy ||
                  !serverSnapshotConfirmed ||
                  server?.status === 'running' ||
                  server?.status === 'starting'
                "
                @click="createServerSnapshot"
              >
                <FcIcon name="archive" :size="16" />
                {{ snapshotBusy ? '正在校验并提交…' : '备份服务端世界' }}
              </button>
            </div>
          </details>
          <details class="room-tool">
            <summary>托管状态<FcIcon name="chevron" :size="16" /></summary>
            <div class="room-tool-body">
              <template v-if="hostStatus">
                <dl class="room-facts">
                  <dt>当前任期</dt>
                  <dd>term {{ hostStatus.term }}</dd>
                  <dt>托管设备</dt>
                  <dd>{{ hostStatus.holderGameName || hostStatus.holderDeviceId.slice(0, 12) }}</dd>
                  <dt>已提交快照</dt>
                  <dd>
                    {{
                      hostStatus.committedSnapshotDigest
                        ? `#${hostStatus.committedSequence}`
                        : '尚未提交'
                    }}
                  </dd>
                </dl>
              </template>
              <template v-else>
                <p class="ui-dim" style="font-size: 12px">
                  尚未登记托管租约。初始登记需本机被授权托管且确认没有其他权威写入者。
                </p>
                <button
                  v-if="isOwner || detail.summary.canHost"
                  class="ui-btn secondary"
                  :disabled="snapshotBusy"
                  @click="claimHost"
                >
                  登记本机为初始托管者
                </button>
              </template>
              <div class="room-note" style="margin-top: 14px; font-size: 12px">
                快照按内容哈希存储；恢复会先校验全部对象，暂存后再原子替换世界目录，并保留回滚备份。
                未获得租约的一方不能写入或自动接管。
              </div>
            </div>
          </details>
          <details class="room-tool">
            <summary>主机移交<FcIcon name="chevron" :size="16" /></summary>
            <div class="room-tool-body">
              <div class="ui-field">
                <label for="fc-handoff-target">移交给</label>
                <select id="fc-handoff-target" v-model="handoffTarget" class="ui-select">
                  <option value="">选择可托管成员</option>
                  <option
                    v-for="member in handoffCandidates"
                    :key="member.deviceId"
                    :value="member.deviceId"
                  >
                    {{ member.gameName }} · {{ member.deviceId.slice(0, 12) }}…
                  </option>
                </select>
              </div>
              <div style="display: flex; gap: 10px; flex-wrap: wrap">
                <button
                  class="ui-btn secondary"
                  :disabled="snapshotBusy || !handoffTarget || !hostStatus"
                  @click="autoPrepareHandoff"
                >
                  自动发起移交
                </button>
              </div>
              <div class="handoff-auto">
                <button class="ui-btn ghost" :disabled="snapshotBusy" @click="autoAcceptHandoff">目标设备：自动接受</button>
                <button class="ui-btn ghost" :disabled="snapshotBusy" @click="autoFinalizeHandoff">旧主机：自动释放</button>
                <button class="ui-btn ghost" :disabled="snapshotBusy" @click="autoActivateHandoff">新主机：自动激活</button>
              </div>
              <p v-if="handoffAutoMessage" class="ui-note" role="status">{{ handoffAutoMessage }}</p>
              <p class="ui-dim" style="font-size: 11.5px">自动流程通过已认证的 P2P 通道交换签名提案、证书与释放凭证；下方的令牌仅作为高级备用恢复入口。</p>
              <div class="ui-field" style="margin-top: 12px">
                <label for="fc-handoff-token">移交令牌（高级备用）</label>
                <textarea
                  id="fc-handoff-token"
                  v-model="handoffToken"
                  class="ui-input room-textarea"
                  rows="3"
                  placeholder="fh1.…"
                />
              </div>
              <div style="display: flex; gap: 10px; flex-wrap: wrap">
                <button
                  class="ui-btn ghost"
                  :disabled="snapshotBusy || !handoffToken"
                  @click="acceptHandoffToken"
                >
                  接受提案
                </button>
                <button
                  class="ui-btn ghost"
                  :disabled="snapshotBusy || !handoffToken"
                  @click="finalizeHandoffToken"
                >
                  本机释放并完成
                </button>
                <button
                  class="ui-btn ghost"
                  :disabled="snapshotBusy || !handoffToken"
                  @click="activateHandoffToken"
                >
                  激活新租约
                </button>
              </div>
              <p v-if="handoffError" class="ui-error">{{ handoffError }}</p>
              <div class="room-note" style="margin-top: 12px; font-size: 12px">
                顺序：旧主机生成提案 → 新主机接受并回传证书 → 旧主机释放并回传凭证 → 新主机激活。
                新主机必须已持有最终快照，否则拒绝接受。
              </div>
            </div>
          </details>
          <details class="room-tool">
            <summary>跨设备世界快照<FcIcon name="chevron" :size="16" /></summary>
            <div class="room-tool-body">
              <p class="ui-dim" style="font-size: 12px">
                复用同一个已认证 P2P
                文件通道，按内容哈希传输世界对象；全部对象校验通过后才写入本地快照库。
              </p>
              <div style="display: flex; gap: 8px; flex-wrap: wrap">
                <button
                  class="ui-btn secondary"
                  :disabled="snapshotBusy"
                  @click="shareWorldSnapshot"
                >
                  共享最新快照
                </button>
                <button
                  class="ui-btn primary"
                  :disabled="snapshotBusy || !isSessionReady"
                  @click="syncWorldSnapshot"
                >
                  从主机同步世界快照
                </button>
              </div>
              <p v-if="snapshotInfo" class="ui-dim" style="margin-top: 8px">{{ snapshotInfo }}</p>
            </div>
          </details>
          <details class="room-tool">
            <summary>房间服务端<FcIcon name="chevron" :size="16" /></summary>
            <div class="room-tool-body">
              <div class="room-badges">
                <span class="ui-chip" :class="serverStatusClass">{{ serverStatusLabel }}</span>
                <span v-if="server?.status === 'running'" class="ui-dim" style="font-size: 12px">
                  PID {{ server.pid }} · 游戏端口 {{ server.port }} · 登录网关
                  {{ server.gatewayPort }}
                </span>
              </div>
              <div
                v-if="server?.players.length"
                class="ui-dim"
                style="font-size: 12px; margin-bottom: 8px"
              >
                在线：{{ server.players.join('、') }}
              </div>
              <p v-if="serverError || server?.error || server?.clientError" class="ui-error">
                {{ serverError || server?.error || server?.clientError }}
              </p>
              <p v-if="server?.clientPid" class="ui-dim" style="font-size: 12px">
                客户端 PID {{ server.clientPid }}
              </p>
              <div style="display: flex; gap: 10px; flex-wrap: wrap">
                <button
                  v-if="server?.status !== 'running' && server?.status !== 'starting'"
                  class="ui-btn primary"
                  :disabled="serverBusy"
                  @click="startServer"
                >
                  <FcIcon name="play" :size="16" />
                  {{ serverBusy ? '正在准备服务端…' : '启动房间服务端' }}
                </button>
                <button
                  v-if="server?.status === 'running' || server?.status === 'starting'"
                  class="ui-btn danger"
                  :disabled="serverBusy"
                  @click="stopServer"
                >
                  <FcIcon name="stop" :size="16" />
                  {{ serverBusy ? '正在停服…' : '安全停止' }}
                </button>
                <button
                  v-if="server?.status === 'running'"
                  class="ui-btn primary"
                  :disabled="launching || !selectedInstance"
                  @click="launchGame"
                >
                  <FcIcon name="play" :size="16" />
                  {{ launching ? '正在启动客户端…' : '启动游戏并连接网关' }}
                </button>
              </div>
              <pre v-if="server?.logs.length" class="room-log">{{
                server.logs.slice(-16).join('\n')
              }}</pre>
            </div>
          </details>
          <details class="room-tool">
            <summary>手动连接好友<FcIcon name="chevron" :size="16" /></summary>
            <div class="room-tool-body">
              <p class="ui-dim" style="font-size: 12px">
                手动 SDP
                令牌作为诊断和备用连接路径。主机为每个已认证成员建立独立登录网关，成员经加密 TCP
                代理进入同一世界。
              </p>
              <div class="room-note" style="font-size: 11.5px; margin-bottom: 8px">
                公网直连依赖 STUN 获取公网候选地址。留空会使用内置公共 STUN，无需手动配置；对称 NAT 需要合法 TURN 中继时才需要填写。配置仅用于本机发起的新连接，凭据保存在系统密钥存储，不写入日志或房间数据。
              </div>
              <div class="ice-grid">
                <div class="ui-field">
                  <label for="fc-stun">STUN 地址</label>
                  <input id="fc-stun" v-model="iceStun" class="ui-input" placeholder="stun:stun.example.org:3478">
                </div>
                <div class="ui-field">
                  <label for="fc-turn">TURN 地址</label>
                  <input id="fc-turn" v-model="iceTurnUrls" class="ui-input" placeholder="turn:turn.example.org:3478">
                </div>
                <div class="ui-field">
                  <label for="fc-turn-user">TURN 用户名</label>
                  <input id="fc-turn-user" v-model="iceTurnUsername" class="ui-input" autocomplete="off">
                </div>
                <div class="ui-field">
                  <label for="fc-turn-credential">TURN 凭据</label>
                  <input id="fc-turn-credential" v-model="iceTurnCredential" class="ui-input" type="password" autocomplete="off" :placeholder="iceHasCredential ? '已保存；留空不修改' : '未保存'">
                </div>
              </div>
              <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 8px">
                <button class="ui-btn secondary" :disabled="iceBusy" @click="saveIceConfig">{{ iceBusy ? '保存中…' : '保存 STUN/TURN' }}</button>
                <button v-if="iceHasCredential" class="ui-btn ghost" :disabled="iceBusy" @click="clearTurnCredential">清除 TURN 凭据</button>
              </div>
              <p v-if="iceMessage" class="ui-note" style="font-size: 11.5px">{{ iceMessage }}</p>
              <div
                v-if="fcState?.sessionStatus && fcState.sessionStatus !== 'idle'"
                class="room-badges"
              >
                <span
                  class="ui-chip"
                  :class="fcState.sessionStatus === 'authorized' ? 'success' : 'plain'"
                >
                  {{ fcState.sessionStatus }}
                </span>
                <span v-if="fcState.sessionRemoteGameName" class="ui-dim" style="font-size: 12px">
                  {{ fcState.sessionRole === 'host' ? '成员' : '主机' }}：{{
                    fcState.sessionRemoteGameName
                  }}
                </span>
                <span v-if="fcState.sessionJoinPort" class="ui-dim" style="font-size: 12px">
                  本地代理端口 {{ fcState.sessionJoinPort }}
                </span>
              </div>
              <div class="room-note" style="font-size: 11.5px; margin-bottom: 8px">
                步骤：① 主机生成连接码并复制给好友 → ② 好友粘贴后生成应答码并回传 → ③ 主机粘贴应答码完成连接。连接建立后会自动同步整合包，无需手动下载。
              </div>
              <div class="ui-field">
                <label for="fc-offer-token">连接码 / 应答码</label>
                <textarea
                  id="fc-offer-token"
                  v-model="sessionToken"
                  class="ui-input room-textarea"
                  rows="3"
                  placeholder="主机生成后发给好友；好友生成应答码后回传给主机"
                />
                <div style="display: flex; gap: 8px; margin-top: 6px; align-items: center">
                  <button class="ui-btn ghost" :disabled="!sessionToken.trim()" @click="copySessionToken">复制当前连接码</button>
                  <button class="ui-btn ghost" @click="runSessionDiagnostics">网络诊断</button>
                  <span class="ui-dim" style="font-size: 11px">连接码较长是正常现象，它包含加密连接信息。</span>
                </div>
              </div>
              <div class="ui-field">
                <label for="fc-invite-input">邀请凭据（成员加入时）</label>
                <input
                  id="fc-invite-input"
                  v-model="sessionInvite"
                  class="ui-input"
                  placeholder="成员首次连接需要邀请"
                />
              </div>
              <div style="display: flex; gap: 8px; flex-wrap: wrap">
                <button
                  class="ui-btn secondary"
                  :disabled="sessionBusy"
                  @click="createSessionOffer"
                >
                  ① 主机生成连接码
                </button>
                <button
                  class="ui-btn secondary"
                  :disabled="sessionBusy || !sessionToken.trim()"
                  @click="acceptSessionOffer"
                >
                  ② 好友生成应答码
                </button>
                <button
                  class="ui-btn secondary"
                  :disabled="sessionBusy || !sessionToken.trim()"
                  @click="applySessionAnswer"
                >
                  ③ 主机应用应答码
                </button>
                <button class="ui-btn ghost" :disabled="sessionBusy" @click="closeSession">
                  断开会话
                </button>
                <button
                  v-if="fcState?.sessionRole === 'guest' && fcState?.sessionJoinPort"
                  class="ui-btn primary"
                  :disabled="launching || !selectedInstance"
                  @click="launchGame"
                >
                  <FcIcon name="play" :size="16" />
                  进入房间世界
                </button>
              </div>
              <p v-if="sessionError" class="ui-error">{{ sessionError }}</p>
              <p v-if="sessionNotice" class="ui-note" role="status">{{ sessionNotice }}</p>
              <div v-if="sessionDiagnostics" class="room-note" style="font-size: 11.5px">
                <div>会话：{{ sessionDiagnostics.role === 'host' ? '主机' : '成员' }} · {{ sessionDiagnostics.status }} · 远端 {{ sessionDiagnostics.remoteGameName || '未知' }}</div>
                <div>ICE 服务器：{{ sessionDiagnostics.iceServers }} 个；本地代理端口：{{ sessionDiagnostics.joinPort || '未建立' }}</div>
                <div v-if="sessionDiagnostics.selected">
                  已选路径：{{ sessionDiagnostics.selected.protocol }} · {{ sessionDiagnostics.selected.localType }} ↔ {{ sessionDiagnostics.selected.remoteType }}
                  <span v-if="sessionDiagnostics.selected.localType === 'host' || sessionDiagnostics.selected.remoteType === 'host'">（仅局域网/本机路径，公网可能需要 STUN 或 TURN）</span>
                </div>
                <div v-else>尚未选出候选路径。若长时间无连接，请确认双方网络允许 UDP，或在严格 NAT 下配置合法 TURN。</div>
              </div>
              <div class="room-note" style="margin-top: 12px; font-size: 12px">
                主机使用本机实时房间网关；成员只使用该房间认证后的代理端口，不复用其他房间地址。
              </div>
            </div>
          </details>
        </div>
      </div>
    </template>

    <!-- invite creation -->
    <div
      v-if="showInviteForm"
      class="ui-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fc-invite-title"
      @click.self="showInviteForm = false"
    >
      <div class="ui-dialog room-invite-dialog" style="max-width: 560px">
        <div class="ui-dialog-head">
          <div>
            <h2 id="fc-invite-title">生成邀请</h2>
            <p>邀请由房主签名，包含当前房间清单快照；默认 24 小时有效。</p>
          </div>
          <button class="ui-icon-btn" aria-label="关闭" @click="showInviteForm = false">
            <FcIcon name="close" />
          </button>
        </div>
        <div class="ui-dialog-body">
          <div class="ui-field">
            <label for="fc-invite-role">角色</label>
            <select id="fc-invite-role" v-model="inviteRole" class="ui-select">
              <option value="member">成员</option>
              <option value="admin">管理员</option>
            </select>
          </div>
          <label class="room-toggle">
            <input v-model="inviteCanHost" type="checkbox" />
            <span class="room-grow">允许该成员托管世界</span>
          </label>
          <label class="room-toggle">
            <input v-model="inviteCanBackup" type="checkbox" />
            <span class="room-grow">允许该成员持有备份</span>
          </label>
          <div class="ui-field" style="margin-top: 14px">
            <label for="fc-invite-expiry">有效期</label>
            <select id="fc-invite-expiry" v-model="inviteExpiry" class="ui-select">
              <option value="24h">24 小时</option>
              <option value="7d">7 天</option>
              <option value="never">永不过期</option>
            </select>
          </div>
          <p v-if="inviteError" class="ui-error">{{ inviteError }}</p>
          <div v-if="generatedCode" class="ui-field">
            <label for="fc-invite-result">邀请凭据</label>
            <textarea
              id="fc-invite-result"
              class="ui-input room-textarea"
              readonly
              :value="generatedCode"
            />
            <button
              class="ui-btn secondary"
              style="align-self: flex-start"
              @click="copyText(generatedCode)"
            >
              <FcIcon name="copy" :size="16" />
              复制邀请
            </button>
          </div>
        </div>
        <div class="ui-dialog-actions">
          <button class="ui-btn secondary" @click="showInviteForm = false">关闭</button>
          <button class="ui-btn primary" :disabled="creatingInvite" @click="generateInvite">
            <FcIcon name="link" :size="16" />
            {{ creatingInvite ? '正在签名…' : generatedCode ? '再生成一张' : '生成邀请' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { readGameAccountSelection, formatGameAccountLaunchError } from '../composables/accountSelection'
import { computed, reactive, ref, watch } from 'vue'
import {
  FreesCraftServiceKey,
  type FreesCraftHostPolicy,
  type FreesCraftInviteSummary,
  type FreesCraftMember,
  type FreesCraftPackDiff,
  type FreesCraftPackSummary,
  type FreesCraftRoomDetail,
  type FreesCraftHostStatus,
  type FreesCraftSnapshotSummary,
  type FreesCraftRules,
  InstanceServiceKey,
  InstanceState,
} from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useFreesCraft } from '@/composables/freesCraft'
import { useState } from '@/composables/syncableState'
import worldArtwork from '@/assets/frees-craft/illustrations/forest-world.svg'
import FcIcon from '@/components/frees-craft/FcIcon.vue'

const props = defineProps<{ roomId: string }>()
const emit = defineEmits<{ back: []; changed: [] }>()
const service = useService(FreesCraftServiceKey)
const { state: fcState } = useFreesCraft()
const server = computed(() => fcState.value ? {
  status: fcState.value.serverStatus,
  roomId: fcState.value.serverRoomId,
  pid: fcState.value.serverPid,
  port: fcState.value.serverPort,
  gatewayPort: fcState.value.serverGatewayPort,
  players: fcState.value.serverPlayers,
  error: fcState.value.serverError,
  logs: fcState.value.serverLogs,
  clientPid: fcState.value.clientPid,
  clientError: fcState.value.clientError,
} : null)
const instanceService = useService(InstanceServiceKey)
const { state: instanceState } = useState(
  () => instanceService.getSharedInstancesState(),
  InstanceState,
)
const instances = computed(() => instanceState.value?.instances ?? [])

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
// Multi-member session state: per-connection answer input
const pendingAnswerConnectionId = ref('')
const pendingAnswerToken = ref('')
// Sessions filtered to this room only
const roomSessions = computed(() => fcState.value?.sessions.filter(s => s.roomId === props.roomId) ?? [])
const creatingInvite = ref(false)
const inviteError = ref('')
const generatedCode = ref('')
const pack = ref<FreesCraftPackSummary | null>(null)
const selectedInstance = ref('')
const publishing = ref(false)
const diffing = ref(false)
const packError = ref('')
const diff = ref<FreesCraftPackDiff | null>(null)
const snapshots = ref<FreesCraftSnapshotSummary[]>([])
const worlds = ref<Array<{ name: string }>>([])
const selectedWorld = ref('')
const snapshotNote = ref('')
const confirmedStopped = ref(false)
const serverSnapshotConfirmed = ref(false)
const snapshotBusy = ref(false)
const snapshotError = ref('')
const snapshotInfo = ref('')
const hostStatus = ref<FreesCraftHostStatus | null>(null)
const handoffTarget = ref('')
const handoffToken = ref('')
const handoffError = ref('')
const handoffAutoMessage = ref('')
const handoffCandidates = computed(() =>
  (detail.value?.members ?? []).filter((member) => member.canHost && member.deviceId !== fcState.value?.identity?.deviceId))
const serverBusy = ref(false)
const serverError = ref('')
const launching = ref(false)
const enterBusy = ref(false)
const enterEnabled = computed(() => Boolean(selectedInstance.value) && (
  server.value?.status === 'running' ||
  (fcState.value?.sessionJoinPort ?? 0) > 0 ||
  isOwner.value ||
  Boolean(detail.value?.summary.canHost)
))
const enterLabel = computed(() => {
  if (server.value?.status === 'running' || (fcState.value?.sessionJoinPort ?? 0) > 0) return '进入世界'
  if (isOwner.value || detail.value?.summary.canHost) return '启动并进入世界'
  return '等待主机在线'
})
const p2pBusy = ref(false)
const p2pError = ref('')
const sessionToken = ref('')
const sessionInvite = ref('')
const sessionBusy = ref(false)
const sessionError = ref('')
const sessionNotice = ref('')
const sessionDiagnostics = ref<any>(null)
const iceStun = ref('')
const iceTurnUrls = ref('')
const iceTurnUsername = ref('')
const iceTurnCredential = ref('')
const iceHasCredential = ref(false)
const iceBusy = ref(false)
const iceMessage = ref('')

async function loadIceConfig() {
  try {
    const config = await service.getIceConfig()
    iceStun.value = config.stun
    iceTurnUrls.value = config.turnUrls
    iceTurnUsername.value = config.turnUsername
    iceHasCredential.value = config.hasTurnCredential
    iceTurnCredential.value = ''
  } catch (e: any) {
    iceMessage.value = e?.message ?? String(e)
  }
}

async function saveIceConfig() {
  iceBusy.value = true
  iceMessage.value = ''
  try {
    const config = await service.setIceConfig({
      stun: iceStun.value,
      turnUrls: iceTurnUrls.value,
      turnUsername: iceTurnUsername.value,
      ...(iceTurnCredential.value ? { turnCredential: iceTurnCredential.value } : {}),
    })
    iceHasCredential.value = config.hasTurnCredential
    iceTurnCredential.value = ''
    iceMessage.value = 'STUN/TURN 配置已保存，仅对之后新建的连接生效。'
  } catch (e: any) {
    const raw = e?.message ?? String(e)
    iceMessage.value = raw.includes('ice_config_invalid')
      ? '地址格式无效：STUN 仅支持 stun:/stuns:，TURN 仅支持 turn:/turns:，且不得包含控制字符。'
      : raw
  } finally {
    iceBusy.value = false
  }
}

async function clearTurnCredential() {
  iceBusy.value = true
  iceMessage.value = ''
  try {
    await service.setIceConfig({ turnCredential: null })
    iceHasCredential.value = false
    iceTurnCredential.value = ''
    iceMessage.value = '已清除 TURN 凭据。'
  } catch (e: any) {
    iceMessage.value = e?.message ?? String(e)
  } finally {
    iceBusy.value = false
  }
}

void loadIceConfig()

async function runSessionDiagnostics() {
  sessionError.value = ''
  try {
    sessionDiagnostics.value = await service.getSessionDiagnostics()
    if (!sessionDiagnostics.value) sessionNotice.value = '当前没有活动会话。'
  } catch (e: any) {
    sessionError.value = formatSessionError(e)
  }
}

async function copySessionToken() {
  const value = sessionToken.value.trim()
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
  } catch {
    windowController.writeClipboard(value)
  }
  sessionNotice.value = '连接码已复制，发给好友即可。'
}

async function createSessionOffer() {
  sessionBusy.value = true
  sessionError.value = ''
  sessionNotice.value = ''
  try {
    sessionToken.value = await service.createOffer(props.roomId)
    sessionNotice.value = '已生成本机连接码。复制给好友，等好友生成应答码。'
  } catch (e: any) {
    sessionError.value = formatSessionError(e)
  } finally {
    sessionBusy.value = false
  }
}

function formatSessionError(e: any) {
  const raw = e?.message ?? String(e)
  if (raw.includes('session_offer_timeout') || raw.includes('session_answer_timeout')) return '连接码生成超时。请检查网络/STUN 后重试。'
  if (raw.includes('session_auth_timeout') || raw.includes('session_not_authenticated')) return '身份认证超时。请确认双方在同一房间且邀请有效。'
  if (raw.includes('session_description_conflict') || raw.includes('session_answer_state_invalid')) return '连接码已使用或状态不匹配。请重新生成后再试。'
  if (raw.includes('update_install_in_progress')) return '软件更新正在安装，请等待应用重启后再联机。'
  return raw
}

async function acceptSessionOffer() {
  sessionBusy.value = true
  sessionError.value = ''
  sessionNotice.value = ''
  try {
    sessionToken.value = await service.acceptOffer(props.roomId, sessionToken.value.trim(), sessionInvite.value.trim() || undefined)
    sessionNotice.value = '已生成应答码。复制回给主机完成连接。'
  } catch (e: any) {
    sessionError.value = formatSessionError(e)
  } finally {
    sessionBusy.value = false
  }
}

async function applySessionAnswer() {
  sessionBusy.value = true
  sessionError.value = ''
  sessionNotice.value = ''
  try {
    await service.applyAnswer(sessionToken.value.trim(), pendingAnswerConnectionId.value || undefined)
    pendingAnswerConnectionId.value = ''
    pendingAnswerToken.value = ''
    sessionNotice.value = '连接已建立。接下来会自动准备整合包，然后即可进入世界。'
  } catch (e: any) {
    sessionError.value = formatSessionError(e)
  } finally {
    sessionBusy.value = false
  }
}

async function applyAnswerForSession(connectionId: string) {
  sessionBusy.value = true
  sessionError.value = ''
  try {
    await service.applyAnswer(pendingAnswerToken.value.trim(), connectionId)
    pendingAnswerConnectionId.value = ''
    pendingAnswerToken.value = ''
  } catch (e: any) {
    sessionError.value = e?.message ?? String(e)
  } finally {
    sessionBusy.value = false
  }
}

async function closeSessionById(connectionId: string) {
  sessionBusy.value = true
  sessionError.value = ''
  try {
    await service.closeSession(connectionId)
  } catch (e: any) {
    sessionError.value = e?.message ?? String(e)
  } finally {
    sessionBusy.value = false
  }
}

async function closeSession() {
  sessionBusy.value = true
  sessionError.value = ''
  try {
    await service.closeSession()
    sessionToken.value = ''
  } catch (e: any) {
    sessionError.value = e?.message ?? String(e)
  } finally {
    sessionBusy.value = false
  }
}
const packTransfer = computed(() => fcState.value ? {
  status: fcState.value.packTransferStatus,
  file: fcState.value.packTransferFile,
  files: fcState.value.packTransferFiles,
  bytes: fcState.value.packTransferBytes,
  totalBytes: fcState.value.packTransferTotalBytes,
  error: fcState.value.packTransferError,
} : null)
const isSessionReady = computed(() =>
  fcState.value?.sessionStatus === 'authorized' && fcState.value?.sessionRoomId === props.roomId)

watch(instances, (list) => {
  if (!selectedInstance.value && list[0]) selectedInstance.value = list[0].path
}, { immediate: true })

watch(selectedInstance, async (instancePath) => {
  selectedWorld.value = ''
  worlds.value = instancePath ? await service.listWorlds(instancePath).catch(() => []) : []
  if (worlds.value[0]) selectedWorld.value = worlds.value[0].name
}, { immediate: true })

async function load() {
  loading.value = true
  error.value = ''
  try {
    detail.value = await service.getRoom(props.roomId)
    // Fallback refresh for a guest whose live share update was missed.
    if (fcState.value?.sessionRole === 'guest') {
      void service.syncRoomManifest(props.roomId).catch(() => {})
    }
    Object.assign(rules, detail.value.rules)
    Object.assign(hostPolicy, detail.value.hostPolicy)
    pack.value = await service.getPack(props.roomId)
    // Hosting must use the exact instance the signed pack was published from,
    // also after a launcher restart.
    if (pack.value && (detail.value.summary.localRole === 'owner' || detail.value.summary.canHost)) {
      const source = await service.getPackSourceInstance(props.roomId).catch(() => null)
      if (source) selectedInstance.value = source
    }
    snapshots.value = await service.listSnapshots(props.roomId).catch(() => [])
    hostStatus.value = await service.getHostStatus(props.roomId).catch(() => null)
  } catch (e: any) {
    error.value = e?.message ?? String(e)
  } finally {
    loading.value = false
  }
}

watch(() => props.roomId, load, { immediate: true })

// The signed room revision changes when the owner registers a member. Refresh
// the detail (members/pack hash) without polling or requiring a page reload.
const liveRoomRevision = computed(() =>
  fcState.value?.rooms?.find(room => room.roomId === props.roomId)?.revision)
watch(liveRoomRevision, (revision, previous) => {
  if (revision && revision !== previous) void load()
})
const liveSessionStates = computed(() =>
  (fcState.value?.sessions ?? [])
    .filter(session => session.roomId === props.roomId)
    .map(session => `${session.connectionId}:${session.status}`)
    .join(','))
watch(liveSessionStates, (value, previous) => {
  if (value !== previous) void load()
})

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

async function startServer() {
  if (!window.confirm('启动本机房间服务端？需要有效托管租约、已下载的对应版本服务端，并会占用本机 Java/内存。')) return
  serverBusy.value = true
  serverError.value = ''
  try {
    await service.startRoomServer(props.roomId, true)
    await service.refresh()
  } catch (e: any) {
    serverError.value = e?.message ?? String(e)
  } finally {
    serverBusy.value = false
  }
}

async function enterWorld() {
  // Guests may have no instance at all; prepareRoomClient creates the room
  // instance from the signed pack. Only hosts need a preselected source.
  const guest = fcState.value?.sessionRole === 'guest'
  if (!selectedInstance.value && !guest) {
    serverError.value = '请先选择一个游戏实例。'
    return
  }
  enterBusy.value = true
  serverError.value = ''
  try {
    let targetInstance = selectedInstance.value
    if (guest) {
      const prepared = await service.prepareRoomClient(props.roomId, targetInstance || undefined)
      targetInstance = prepared.instancePath
      if (selectedInstance.value !== targetInstance) selectedInstance.value = targetInstance
    } else {
      await service.ensureRoomInstance(props.roomId, targetInstance)
    }
    if (server.value?.status !== 'running' && !(fcState.value?.sessionJoinPort ?? 0)) {
      if (!(isOwner.value || detail.value?.summary.canHost)) throw new Error('当前没有可用主机连接。')
      await service.startRoomServer(props.roomId, true)
      await service.refresh()
    }
    await service.launchClient(props.roomId, targetInstance, readGameAccountSelection())
  } catch (e: any) {
    const raw = e?.message ?? String(e)
    serverError.value = raw.includes('pack_sync_requires_host')
      ? '当前设备不是整合包来源，且没有已认证的主机连接可同步。请先连接房主。'
      : raw.includes('session_not_authenticated')
        ? '与房主的会话尚未完成认证，暂时无法自动同步整合包。'
        : raw.includes('pack_sync_incomplete')
          ? '整合包同步后仍有缺失文件，已阻止进入世界。请重试或让房主重新发布整合包。'
          : formatGameAccountLaunchError(e)
  } finally {
    enterBusy.value = false
  }
}

async function launchGame() {
  if (!selectedInstance.value) {
    serverError.value = '请先选择要启动的游戏实例。'
    return
  }
  launching.value = true
  serverError.value = ''
  try {
    await service.launchClient(props.roomId, selectedInstance.value, readGameAccountSelection())
  } catch (e: any) {
    serverError.value = formatGameAccountLaunchError(e)
  } finally {
    launching.value = false
  }
}

async function stopServer() {
  if (!window.confirm('安全停止房间服务端？会发送 stop 并等待保存完成。')) return
  serverBusy.value = true
  serverError.value = ''
  try {
    await service.stopRoomServer()
    await service.refresh()
  } catch (e: any) {
    serverError.value = e?.message ?? String(e)
  } finally {
    serverBusy.value = false
  }
}

async function claimHost() {
  if (!window.confirm('确认本机具备最新快照与唯一写入资格，并登记为当前托管者？未完成交接前不会自动接管其他主机。')) return
  snapshotBusy.value = true
  snapshotError.value = ''
  try {
    hostStatus.value = await service.claimInitialHost(props.roomId, true)
  } catch (e: any) {
    snapshotError.value = e?.message ?? String(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function createSnapshot() {
  if (!selectedInstance.value || !selectedWorld.value) return
  snapshotBusy.value = true
  snapshotError.value = ''
  try {
    await service.createSnapshot(
      props.roomId,
      selectedInstance.value,
      selectedWorld.value,
      snapshotNote.value,
      confirmedStopped.value,
    )
    confirmedStopped.value = false
    snapshotNote.value = ''
    snapshots.value = await service.listSnapshots(props.roomId)
    emit('changed')
  } catch (e: any) {
    snapshotError.value = e?.message ?? String(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function shareWorldSnapshot() {
  snapshotBusy.value = true
  snapshotError.value = ''
  snapshotInfo.value = ''
  try {
    const snapshot = await service.shareWorldSnapshot(props.roomId)
    snapshotInfo.value = `已共享快照 #${snapshot.sequence}（${snapshot.files} 个对象，${formatBytes(snapshot.bytes)}）。`
  } catch (e: any) {
    snapshotError.value = e?.message ?? String(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function syncWorldSnapshot() {
  snapshotBusy.value = true
  snapshotError.value = ''
  snapshotInfo.value = ''
  try {
    const snapshot = await service.syncWorldSnapshot(props.roomId)
    snapshotInfo.value = `已同步并校验快照 #${snapshot.sequence}（${snapshot.files} 个对象，${formatBytes(snapshot.bytes)}）。`
    snapshots.value = await service.listSnapshots(props.roomId)
  } catch (e: any) {
    snapshotError.value = e?.message ?? String(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function createServerSnapshot() {
  snapshotBusy.value = true
  snapshotError.value = ''
  try {
    await service.createServerSnapshot(props.roomId, snapshotNote.value, serverSnapshotConfirmed.value)
    serverSnapshotConfirmed.value = false
    snapshotNote.value = ''
    snapshots.value = await service.listSnapshots(props.roomId)
    emit('changed')
  } catch (e: any) {
    snapshotError.value = e?.message ?? String(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function prepareHandoffToken() {
  snapshotBusy.value = true
  handoffError.value = ''
  try {
    const result = await service.prepareHandoff(props.roomId, handoffTarget.value)
    handoffToken.value = result.token
    snapshots.value = await service.listSnapshots(props.roomId)
  } catch (e: any) {
    handoffError.value = e?.message ?? String(e)
  } finally {
    snapshotBusy.value = false
  }
}

function formatHandoffError(e: any) {
  const raw = e?.message ?? String(e)
  if (raw.includes('server_still_running')) return '请先安全停止本机服务端，再发起移交。'
  if (raw.includes('host_not_holder')) return '本机当前不持有有效租约，不能发起移交。'
  if (raw.includes('handoff_proposal_missing')) return '尚未从主机获取到移交提案；请确认房主已自动发起移交。'
  if (raw.includes('handoff_certificate_missing')) return '尚未从目标设备获取到接受证书。'
  if (raw.includes('handoff_release_missing')) return '尚未从旧主机获取到释放凭证。'
  if (raw.includes('session_not_authenticated') || raw.includes('session_not_started')) return '需要先完成与主机的已认证连接。'
  if (raw.includes('handoff_snapshot_missing') || raw.includes('world_object_missing')) return '最终快照尚未完整同步到本机，已拒绝继续。'
  if (raw.includes('handoff_not_for_this_device')) return '该移交不是发给本机的，请检查目标设备。'
  return raw
}

async function autoPrepareHandoff() {
  snapshotBusy.value = true
  handoffError.value = ''
  handoffAutoMessage.value = ''
  try {
    const result = await service.prepareHandoff(props.roomId, handoffTarget.value)
    handoffToken.value = result.token
    snapshots.value = await service.listSnapshots(props.roomId)
    handoffAutoMessage.value = '已创建最终快照并通过已认证通道共享提案，等待目标设备接受。'
  } catch (e: any) {
    handoffError.value = formatHandoffError(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function autoAcceptHandoff() {
  snapshotBusy.value = true
  handoffError.value = ''
  handoffAutoMessage.value = ''
  try {
    const result = await service.acceptHandoffFromPeer(props.roomId)
    handoffToken.value = result.token
    handoffAutoMessage.value = `已下载并校验最终快照，已签名接受第 ${result.nextTerm} 任；等待旧主机释放。`
  } catch (e: any) {
    handoffError.value = formatHandoffError(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function autoFinalizeHandoff() {
  snapshotBusy.value = true
  handoffError.value = ''
  handoffAutoMessage.value = ''
  try {
    const result = await service.finalizeHandoffFromPeer(props.roomId)
    handoffToken.value = result.token
    hostStatus.value = await service.getHostStatus(props.roomId)
    handoffAutoMessage.value = `旧主机已持久化释放第 ${result.nextTerm} 任；等待新主机激活。`
  } catch (e: any) {
    handoffError.value = formatHandoffError(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function autoActivateHandoff() {
  snapshotBusy.value = true
  handoffError.value = ''
  handoffAutoMessage.value = ''
  try {
    hostStatus.value = await service.activateHandoffFromPeer(props.roomId)
    handoffAutoMessage.value = `已激活第 ${hostStatus.value.term} 任托管。请启动并进入世界，其他成员重新连接。`
    snapshots.value = await service.listSnapshots(props.roomId)
    emit('changed')
  } catch (e: any) {
    handoffError.value = formatHandoffError(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function acceptHandoffToken() {
  snapshotBusy.value = true
  handoffError.value = ''
  try {
    const result = await service.acceptHandoff(handoffToken.value)
    handoffToken.value = result.token
  } catch (e: any) {
    handoffError.value = e?.message ?? String(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function finalizeHandoffToken() {
  snapshotBusy.value = true
  handoffError.value = ''
  try {
    const result = await service.finalizeHandoff(props.roomId, handoffToken.value)
    handoffToken.value = result.token
    hostStatus.value = await service.getHostStatus(props.roomId)
  } catch (e: any) {
    handoffError.value = e?.message ?? String(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function activateHandoffToken() {
  snapshotBusy.value = true
  handoffError.value = ''
  try {
    hostStatus.value = await service.activateHandoff(handoffToken.value)
  } catch (e: any) {
    handoffError.value = e?.message ?? String(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function restoreServer(snapshot: FreesCraftSnapshotSummary) {
  if (!window.confirm(`用快照 #${snapshot.sequence} 原子替换房间服务端世界？当前目录会保留为回滚备份。`)) return
  snapshotBusy.value = true
  snapshotError.value = ''
  try {
    await service.restoreServerSnapshot(props.roomId, snapshot.digest, true)
    snapshots.value = await service.listSnapshots(props.roomId)
  } catch (e: any) {
    snapshotError.value = e?.message ?? String(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function restore(snapshot: FreesCraftSnapshotSummary) {
  if (!selectedInstance.value || !selectedWorld.value) {
    snapshotError.value = '请先选择要恢复到的实例与世界目录。'
    return
  }
  if (!window.confirm(`用快照 #${snapshot.sequence} 原子替换 ${selectedWorld.value}？当前目录会保留为回滚备份。`)) return
  snapshotBusy.value = true
  snapshotError.value = ''
  try {
    await service.restoreSnapshot(props.roomId, snapshot.digest, selectedInstance.value, selectedWorld.value, true)
    snapshots.value = await service.listSnapshots(props.roomId)
  } catch (e: any) {
    snapshotError.value = e?.message ?? String(e)
  } finally {
    snapshotBusy.value = false
  }
}

async function publishPack() {
  const instance = instances.value.find((candidate: any) => candidate.path === selectedInstance.value)
  if (!instance) return
  publishing.value = true
  packError.value = ''
  try {
    const result = await service.publishPack(
      props.roomId,
      instance.path,
      (instance as any).runtime?.minecraft || (instance as any).version || '1.20.1',
      loaderFor(instance),
    )
    pack.value = result.pack
    diff.value = null
    await load()
    emit('changed')
  } catch (e: any) {
    packError.value = e?.message ?? String(e)
  } finally {
    publishing.value = false
  }
}

async function runDiff() {
  diffing.value = true
  packError.value = ''
  try {
    diff.value = await service.diffPack(props.roomId, selectedInstance.value)
  } catch (e: any) {
    packError.value = e?.message ?? String(e)
  } finally {
    diffing.value = false
  }
}

async function prepareShare() {
  p2pBusy.value = true
  p2pError.value = ''
  try {
    pack.value = await service.preparePackTransfer(props.roomId, selectedInstance.value)
  } catch (e: any) {
    p2pError.value = e?.message ?? String(e)
  } finally {
    p2pBusy.value = false
  }
}

async function syncPack() {
  p2pBusy.value = true
  p2pError.value = ''
  try {
    diff.value = await service.syncPackFromPeer(props.roomId, selectedInstance.value)
  } catch (e: any) {
    p2pError.value = e?.message ?? String(e)
  } finally {
    p2pBusy.value = false
  }
}

function loaderFor(instance: any): { name: 'vanilla' | 'forge' | 'fabric' | 'neoforge'; version: string } {
  const runtime = instance.runtime ?? instance
  if (runtime.forge) return { name: 'forge', version: runtime.forge }
  if (runtime.neoForged) return { name: 'neoforge', version: runtime.neoForged }
  if (runtime.fabricLoader) return { name: 'fabric', version: runtime.fabricLoader }
  return { name: 'vanilla', version: runtime.minecraft || instance.version || '' }
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

const serverStatusLabel = computed(() => {
  switch (server.value?.status) {
    case 'starting': return '启动中'
    case 'running': return '运行中'
    case 'stopping': return '停止中'
    case 'failed': return '启动失败'
    default: return '未运行'
  }
})
const serverStatusClass = computed(() => {
  if (server.value?.status === 'running') return 'success'
  if (server.value?.status === 'failed') return 'danger'
  if (server.value?.status === 'starting' || server.value?.status === 'stopping') return 'warning'
  return 'plain'
})

const zeroDigest = '0'.repeat(64)
const roleLabel = (role: string) => role === 'owner' ? '房主' : role === 'admin' ? '管理员' : '成员'
const formatTime = (iso: string) => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '未知' : date.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
const sessionStatusLabel = (status: string) => {
  switch (status) {
    case 'offering': return '生成令牌中'
    case 'answering': return '等待应答'
    case 'authenticating': return '认证中'
    case 'authorized': return '已连接'
    case 'failed': return '失败'
    case 'closed': return '已断开'
    default: return status
  }
}
</script>

<style scoped src="../styles/room-detail.css" />
