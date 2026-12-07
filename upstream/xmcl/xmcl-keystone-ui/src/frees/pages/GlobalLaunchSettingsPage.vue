<template>
  <div>
    <div class="ui-page-head"><div><h1>默认游戏设置</h1><p>未设置独立覆盖的实例使用这里的配置，修改将在下次启动时生效。</p></div><button class="ui-btn secondary" @click="router.push('/java')">管理 Java</button></div>
    <p v-if="loadError" class="ui-error" role="alert">{{ loadError.message }} <button class="ui-btn ghost" @click="revalidate()">重试</button></p>
    <p v-if="!draft" class="ui-muted" role="status">正在读取全局配置…</p>
    <form v-else class="global-launch" @submit.prevent="save">
      <section class="ui-card pad"><h2>内存</h2>
        <label class="ui-field" for="global-memory-mode">分配方式<select id="global-memory-mode" v-model="draft.memory" class="ui-select"><option value="default">Java 默认内存</option><option value="auto">自动分配</option><option value="manual">指定内存</option></select></label>
        <p class="ui-dim">自动模式沿用 XMCL 的模组数量与运行环境计算；Java 默认模式不额外传入内存限制。</p>
        <div v-if="draft.memory === 'manual'" class="global-two"><label class="ui-field" for="global-min-memory">最小内存（MB）<input id="global-min-memory" v-model.number="draft.minMemory" class="ui-input" type="number" min="1" required></label><label class="ui-field" for="global-max-memory">最大内存（MB）<input id="global-max-memory" v-model.number="draft.maxMemory" class="ui-input" type="number" min="1" required></label></div>
      </section>
      <section class="ui-card pad"><h2>窗口</h2><label class="global-check"><input v-model="draft.windowOverride" type="checkbox">指定默认游戏窗口</label>
        <p v-if="!draft.windowOverride" class="ui-dim">使用游戏自身的窗口设置。</p>
        <template v-else><div class="global-two"><label class="ui-field" for="global-width">宽度<input id="global-width" v-model.number="draft.width" class="ui-input" type="number" min="1" required></label><label class="ui-field" for="global-height">高度<input id="global-height" v-model.number="draft.height" class="ui-input" type="number" min="1" required></label></div><label class="global-check"><input v-model="draft.fullscreen" type="checkbox">全屏启动</label></template>
      </section>
      <section class="ui-card pad"><h2>启动器行为</h2><label class="ui-field" for="global-hide">游戏启动后<select id="global-hide" v-model="draft.hideLauncher" class="ui-select"><option value="no">保持启动器显示</option><option value="yes">隐藏启动器</option></select></label><label class="ui-field" for="global-log">游戏日志<select id="global-log" v-model="draft.showLog" class="ui-select"><option value="no">按需打开</option><option value="yes">启动时打开日志窗口</option></select></label></section>
      <section class="ui-card pad"><h2>高级参数</h2><p class="ui-dim">每行一个完整参数。含空格的参数仍放在同一行；独立实例参数优先。</p><label class="ui-field" for="global-vm">默认 JVM 参数<textarea id="global-vm" v-model="draft.vmOptions" class="ui-input" rows="4" spellcheck="false" /></label><label class="ui-field" for="global-mc">默认 Minecraft 参数<textarea id="global-mc" v-model="draft.mcOptions" class="ui-input" rows="4" spellcheck="false" /></label></section>
      <div class="global-footer"><p v-if="error" class="ui-error" role="alert">{{ error }}</p><p v-if="message" class="ui-muted" role="status">{{ message }}</p><button class="ui-btn secondary" type="button" :disabled="saving" @click="reloadDraft">重新载入配置</button><button class="ui-btn primary" type="submit" :disabled="saving">{{ saving ? '保存中…' : '保存默认设置' }}</button></div>
    </form>
  </div>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { BaseServiceKey, Settings } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import type { LaunchSettingsDraft } from '../composables/instanceLaunchSettings'
import { globalLaunchDraft, globalLaunchEdits } from '../composables/globalLaunchSettings'
const router = useRouter()
const service = useService(BaseServiceKey)
const { state: settings, error: loadError, revalidate } = useState(() => service.getSettings(), Settings)
const draft = ref<LaunchSettingsDraft>(), saving = ref(false), message = ref(''), error = ref('')
watch(settings, value => { if (value && !draft.value) draft.value = globalLaunchDraft(value) }, { immediate: true })
async function reloadDraft() { await revalidate(); if (settings.value) draft.value = globalLaunchDraft(settings.value); message.value = ''; error.value = '' }
async function save() {
  if (!draft.value || !settings.value || saving.value) return
  let edits: ReturnType<typeof globalLaunchEdits>
  try { edits = globalLaunchEdits(draft.value, settings.value) } catch (e) { error.value = e instanceof Error ? e.message : String(e); return }
  saving.value = true; message.value = ''; error.value = ''
  try {
    await settings.value.globalJavaSetting(edits.java)
    await settings.value.globalInstanceSetting(edits.instance)
    message.value = '默认游戏设置已保存；有独立覆盖的实例继续使用自己的配置。'
  } catch { error.value = '保存未完全成功，部分设置可能已写入。请重新载入配置核对后重试。' }
  finally { saving.value = false }
}
</script>
<style scoped>
.global-launch { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: 14px; }
.global-launch h2 { font-size: 16px; margin: 0 0 16px; }
.global-launch p { font-size: 12px; line-height: 1.6; }
.global-launch .ui-field { margin: 12px 0; }
.global-launch textarea { min-height: 100px; resize: vertical; }
.global-two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.global-check { display: flex; gap: 8px; font-size: 13px; align-items: center; }
.global-footer { grid-column: 1 / -1; display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 10px; }
.global-footer p { margin-right: auto; }
</style>
