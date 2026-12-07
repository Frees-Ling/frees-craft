<template>
  <div>
    <div class="ui-page-head"><div><h1>运行中的游戏</h1><p>分别管理由启动器启动的 Minecraft 客户端；私人世界服务端请在世界页面安全停止。</p></div><button class="ui-btn secondary" :disabled="loading" @click="refresh">刷新</button></div>
    <p v-if="error || actionError" class="ui-error" role="alert">{{ error || actionError }}</p>
    <p v-if="loading" class="ui-muted" role="status">正在读取游戏进程…</p>
    <div v-else-if="!games.length" class="ui-empty"><h3>没有运行中的游戏</h3><p>启动游戏后，这里会显示每个客户端的独立状态。</p><button class="ui-btn primary" @click="router.push('/instances')">打开游戏库</button></div>
    <div class="running-list">
      <article v-for="game in games" :key="game.launchId" class="ui-card pad running-row">
        <div class="running-copy"><strong>{{ instanceName(game.path) }}</strong><p class="ui-muted">{{ game.version }} · PID {{ game.pid }}</p><span class="ui-chip" :class="game.ready ? 'success' : 'plain'">{{ center.isStopping(game) ? '正在结束，等待进程退出' : game.ready ? '游戏窗口已就绪' : '进程运行中' }}</span></div>
        <div class="running-actions"><button class="ui-btn secondary" @click="router.push(`/instance/${encodeURIComponent(game.path)}`)">查看实例</button><button class="ui-btn danger" @click="askToStop(game, center.isStopping(game))">{{ center.isStopping(game) ? '强制结束…' : '结束游戏…' }}</button></div>
      </article>
    </div>
    <div v-if="pending" class="ui-overlay" @click.self="!submitting && (pending = undefined)">
      <div class="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="stop-game-title">
        <div class="ui-dialog-head"><div><h2 id="stop-game-title">{{ force ? '强制结束游戏？' : '结束游戏？' }}</h2><p>{{ instanceName(pending.path) }} · PID {{ pending.pid }}</p></div></div>
        <div class="ui-dialog-body"><p>{{ force ? '将强制终止这个客户端进程。' : '将向这个客户端发送结束信号。' }}未保存的单人世界进度可能丢失，建议先在游戏内保存并退出。</p><p>其他游戏客户端和私人世界服务端继续运行。</p><p v-if="dialogError" class="ui-error" role="alert">{{ dialogError }}</p></div>
        <div class="ui-dialog-actions"><button class="ui-btn secondary" :disabled="submitting" @click="pending = undefined">取消</button><button class="ui-btn danger" :disabled="submitting" @click="confirmStop">{{ submitting ? '正在发送…' : force ? '强制结束' : '结束此游戏' }}</button></div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { InstanceServiceKey, InstanceState, LaunchServiceKey } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import { createRunningGames, type RunningGame } from '../composables/runningGames'

const router = useRouter()
const instances = useService(InstanceServiceKey)
const { state } = useState(() => instances.getSharedInstancesState(), InstanceState)
const center = createRunningGames(useService(LaunchServiceKey))
const { games, loading, error, refresh } = center
const actionError = ref(''), dialogError = ref(''), submitting = ref(false), force = ref(false)
const pending = ref<RunningGame>()
function instanceName(path: string) { return state.value?.instances.find(instance => instance.path === path)?.name || path.split(/[\\/]/).filter(Boolean).pop() || 'Minecraft' }
function askToStop(game: RunningGame, forcibly: boolean) { pending.value = game; force.value = forcibly; dialogError.value = ''; actionError.value = '' }
async function confirmStop() {
  const game = pending.value
  if (!game || submitting.value) return
  submitting.value = true; dialogError.value = ''
  try { await center.stop(game, force.value); pending.value = undefined }
  catch (e) { dialogError.value = e instanceof Error ? e.message : '无法结束游戏，请重试。' }
  finally { submitting.value = false }
}
onMounted(center.start)
onUnmounted(center.dispose)
</script>

<style scoped>
.running-list { display: grid; gap: 12px; }
.running-row { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
.running-copy { min-width: 0; overflow-wrap: anywhere; }
.running-copy p { margin: 8px 0; font-size: 12px; }
.running-actions { display: flex; gap: 8px; flex-wrap: wrap; }
@media (max-width: 1000px) { .running-row { align-items: flex-start; flex-direction: column; } }
</style>
