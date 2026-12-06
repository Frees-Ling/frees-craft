<template>
  <form class="launch-settings" @submit.prevent="save">
    <section class="ui-card pad launch-section">
      <h2>实例与 Java</h2>
      <label class="ui-field" for="launch-name">实例名称<input id="launch-name" v-model="draft.name" class="ui-input" maxlength="60" required></label>
      <div class="launch-inline"><p class="ui-muted">{{ instance.java ? 'Java：此实例使用独立运行环境。' : 'Java：按全局偏好与游戏兼容性自动选择。' }}</p><button type="button" class="ui-btn secondary" @click="router.push('/java')">管理 Java</button></div>
    </section>

    <section class="ui-card pad launch-section">
      <h2>内存</h2>
      <label class="ui-field" for="launch-memory-mode">配置方式<select id="launch-memory-mode" v-model="draft.memory" class="ui-select"><option value="inherit">跟随全局设置</option><option value="auto">独立：自动分配</option><option value="manual">独立：指定内存</option><option value="default">独立：Java 默认内存</option></select></label>
      <p v-if="draft.memory === 'inherit'" class="ui-muted">{{ globalMemoryDescription }}</p>
      <p v-if="draft.memory === 'auto'" class="ui-muted">由 XMCL 根据模组数量计算起始内存，上限由 Java 管理。</p>
      <div v-if="draft.memory === 'manual'" class="launch-two">
        <label class="ui-field" for="launch-min-memory">最小内存（MB）<input id="launch-min-memory" v-model.number="draft.minMemory" class="ui-input" type="number" min="1" step="1" required></label>
        <label class="ui-field" for="launch-max-memory">最大内存（MB）<input id="launch-max-memory" v-model.number="draft.maxMemory" class="ui-input" type="number" min="1" step="1" required></label>
      </div>
    </section>

    <section class="ui-card pad launch-section">
      <h2>窗口</h2>
      <label class="launch-toggle"><input v-model="draft.windowOverride" type="checkbox">使用实例独立窗口设置</label>
      <p v-if="!draft.windowOverride" class="ui-muted">跟随全局窗口设置；未配置时使用游戏默认窗口。</p>
      <template v-else>
        <div class="launch-two"><label class="ui-field" for="launch-width">宽度<input id="launch-width" v-model.number="draft.width" class="ui-input" type="number" min="1" step="1" required></label><label class="ui-field" for="launch-height">高度<input id="launch-height" v-model.number="draft.height" class="ui-input" type="number" min="1" step="1" required></label></div>
        <label class="launch-toggle"><input v-model="draft.fullscreen" type="checkbox">全屏启动</label>
      </template>
    </section>

    <section class="ui-card pad launch-section">
      <h2>启动器行为</h2>
      <label class="ui-field" for="launch-hide">游戏启动后隐藏启动器<select id="launch-hide" v-model="draft.hideLauncher" class="ui-select"><option value="inherit">跟随全局（{{ settings?.globalHideLauncher ? '隐藏' : '保持显示' }}）</option><option value="yes">隐藏</option><option value="no">保持显示</option></select></label>
      <label class="ui-field" for="launch-log">启动时打开日志窗口<select id="launch-log" v-model="draft.showLog" class="ui-select"><option value="inherit">跟随全局（{{ settings?.globalShowLog ? '打开' : '关闭' }}）</option><option value="yes">打开</option><option value="no">关闭</option></select></label>
    </section>

    <section class="ui-card pad launch-section launch-wide">
      <h2>高级启动参数</h2>
      <p class="ui-muted">每行一个参数，包含空格的参数仍写在同一行，不需要额外加引号。清空独立参数表示不传额外参数；关闭覆盖则恢复全局配置。</p>
      <label class="launch-toggle"><input v-model="draft.vmOverride" type="checkbox">独立 JVM 参数</label>
      <textarea v-if="draft.vmOverride" v-model="draft.vmOptions" class="ui-input launch-arguments" aria-label="独立 JVM 参数" rows="5" spellcheck="false" placeholder="-XX:+UseG1GC" />
      <p v-else class="ui-muted">使用 Java 偏好或全局 JVM 参数。内存参数可能覆盖上方内存设置。</p>
      <label class="launch-toggle"><input v-model="draft.mcOverride" type="checkbox">独立 Minecraft 参数</label>
      <textarea v-if="draft.mcOverride" v-model="draft.mcOptions" class="ui-input launch-arguments" aria-label="独立 Minecraft 参数" rows="5" spellcheck="false" />
      <p v-else class="ui-muted">使用全局 Minecraft 参数（{{ settings?.globalMcOptions.length || 0 }} 个）。</p>
    </section>

    <div class="launch-wide launch-footer"><p v-if="error || settingsError" class="ui-error" role="alert">{{ error || settingsError?.message }}</p><p v-if="message" class="ui-muted" role="status">{{ message }}</p><button class="ui-btn primary" type="submit" :disabled="saving">{{ saving ? '保存中…' : '保存启动设置' }}</button></div>
  </form>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { Instance } from '@xmcl/instance'
import { BaseServiceKey, InstanceServiceKey, Settings } from '@xmcl/runtime-api'
import { useService } from '@/composables/service'
import { useState } from '@/composables/syncableState'
import { launchSettingsDraft, launchSettingsEdit } from '../composables/instanceLaunchSettings'

const props = defineProps<{ instance: Instance }>()
const router = useRouter()
const service = useService(InstanceServiceKey)
const base = useService(BaseServiceKey)
const { state: settings, error: settingsError } = useState(() => base.getSettings(), Settings)
const draft = ref(launchSettingsDraft(props.instance))
const saving = ref(false), error = ref(''), message = ref('')
watch(() => props.instance.path, () => { draft.value = launchSettingsDraft(props.instance); error.value = ''; message.value = '' })
const globalMemoryDescription = computed(() => {
  const value = settings.value
  if (!value) return '正在读取全局内存配置…'
  if (value.globalAssignMemory === 'auto') return '全局：由 XMCL 自动分配起始内存。'
  if (value.globalAssignMemory === true) return `全局：最小 ${value.globalMinMemory || '默认'} MB，最大 ${value.globalMaxMemory || '默认'} MB。`
  return '全局：由 Java 使用默认内存设置。'
})
async function save() {
  if (saving.value) return
  saving.value = true; error.value = ''; message.value = ''
  try {
    const edit = launchSettingsEdit(draft.value)
    await service.editInstance({ ...edit, instancePath: props.instance.path })
    message.value = '启动设置已保存，下次启动游戏时生效。'
  } catch (e) { error.value = e instanceof Error ? e.message : String(e) }
  finally { saving.value = false }
}
</script>

<style scoped>
.launch-settings { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 14px; }
.launch-section { display: flex; flex-direction: column; gap: 14px; }
.launch-section h2 { margin: 0; font-size: 16px; }
.launch-section p, .launch-footer p { margin: 0; font-size: 12px; line-height: 1.6; }
.launch-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.launch-inline { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
.launch-toggle { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.launch-arguments { height: auto; min-height: 110px; resize: vertical; font-family: ui-monospace, monospace; }
.launch-wide { grid-column: 1 / -1; }
.launch-footer { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
</style>
