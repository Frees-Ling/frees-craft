<template>
  <section class="log-diagnostics ui-card pad">
    <h2>日志诊断</h2>
    <p class="ui-dim">规则仅根据当前已加载的日志提供线索，不能保证识别全部根因。</p>
    <div v-for="finding in findings" :key="finding.id" class="log-finding">
      <strong>{{ finding.title }}</strong><pre>{{ finding.evidence }}</pre><p>{{ finding.suggestion }}</p>
    </div>
    <p v-if="!findings.length" class="ui-dim">{{ content ? '当前规则未识别到明确错误线索，可搜索原始日志继续排查。' : '加载日志后可查看诊断线索。' }}</p>
    <div class="log-tools">
      <input v-model="query" class="ui-input" aria-label="搜索当前日志" placeholder="搜索当前日志">
      <button class="ui-btn secondary" :disabled="!content" @click="download">导出脱敏日志</button>
    </div>
    <p class="ui-dim">复制与导出会隐藏常见认证字段、URL 查询参数和私钥块。分享前仍请检查个人路径及模组自定义内容。</p>
    <template v-if="query.trim()"><p>{{ matches.length }} 行匹配（最多显示 200 行）</p><pre class="log-matches">{{ matches.slice(0, 200).join('\n') || '没有匹配结果。' }}</pre></template>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { diagnoseGameLog, redactGameLog } from '../composables/gameDiagnostics'
const props = defineProps<{ content: string; fileName: string }>()
const query = ref('')
const findings = computed(() => diagnoseGameLog(props.fileName, props.content))
const matches = computed(() => redactGameLog(props.content).split(/\r?\n/).filter(line => line.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())))
function download() {
  const url = URL.createObjectURL(new Blob([redactGameLog(props.content)], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${props.fileName.replace(/[^\w.-]/g, '_') || 'game'}.redacted.txt`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>
<style scoped>
.log-diagnostics { margin-bottom: 16px; }
.log-diagnostics h2 { font-size: 16px; margin: 0; }
.log-diagnostics p { font-size: 12px; line-height: 1.6; }
.log-finding { border-top: 1px solid var(--border); margin-top: 12px; padding-top: 12px; }
.log-finding pre { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 11px; }
.log-tools { display: flex; gap: 10px; }
.log-tools input { flex: 1; min-width: 0; }
.log-matches { max-height: 240px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 11px; }
</style>
