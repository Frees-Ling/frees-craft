import { analyzeCrashReport, type CrashCauseKind } from '@/composables/instanceCrashAnalyze'

export function redactGameLog(content: string): string {
  return content
    .replace(/-----BEGIN [^-\r\n]*PRIVATE KEY-----[\s\S]*?-----END [^-\r\n]*PRIVATE KEY-----/g, '[私钥已隐藏]')
    .replace(/https?:\/\/[^\s"'<>]+/g, (text) => {
      try { const url = new URL(text); return `${url.protocol}//${url.host}${url.pathname}` } catch { return '[链接已隐藏]' }
    })
    .replace(/(Bearer\s+)[^\s,;"']+/gi, '$1[已隐藏]')
    .replace(/((?:--)?(?:access[_-]?token|refresh[_-]?token|client[_-]?token|id[_-]?token|authorization|password|secret|invite[_-]?token)["']?\s*(?:[=:,]\s*|\s+)["']?)[^\s,;"'}\]]+/gi, '$1[已隐藏]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[令牌已隐藏]')
}

const descriptions: Record<CrashCauseKind, { title: string; suggestion: string }> = {
  oom: { title: '内存分配失败', suggestion: '检查可用内存与实例内存设置。Java heap space 或 GC overhead 的情况可尝试提高最大内存；原生内存不足时也可能需要减少分配。' },
  javaVersion: { title: 'Java 与字节码版本不兼容', suggestion: '在 Java 管理中检查该实例的兼容性，选择符合游戏及加载器元数据要求的运行环境。' },
  missingMod: { title: '加载器报告依赖解析失败', suggestion: '查看日志中的必需模组及版本范围，检查加载器和 Minecraft 版本后补齐依赖。' },
  mixin: { title: 'Mixin 加载失败', suggestion: '检查近期变更的模组版本与加载器兼容性；仅凭此错误无法确定某个模组就是根因。' },
  graphics: { title: '图形初始化或原生崩溃线索', suggestion: 'GLFW/像素格式错误可检查显卡驱动及图形组件。原生访问异常也可能有其他原因，请保留完整崩溃报告。' },
}
const extra = [
  { id: 'jvmArguments', pattern: /(?:Unrecognized VM option|Invalid maximum heap size|Could not create the Java Virtual Machine)[^\r\n]*/i, title: 'JVM 启动参数错误', suggestion: '检查实例和全局 JVM 参数、内存单位及运行环境；修正后重新启动。' },
  { id: 'authentication', pattern: /(?:Invalid session|Failed to verify username|AuthenticationUnavailableException|InvalidCredentialsException)[^\r\n]*/i, title: '游戏认证失败', suggestion: '检查所选账户的登录状态和认证服务连接；正版房间需要有效官方认证。' },
  { id: 'corruptFile', pattern: /(?:Invalid or corrupt jarfile|ZipException: (?:zip END header not found|error in opening zip file)|checksum mismatch)[^\r\n]*/i, title: '文件损坏或校验失败', suggestion: '使用实例的校验修复；模组文件可从原始合法来源重新下载。' },
  { id: 'network', pattern: /(?:UnknownHostException|ConnectException: Connection refused|SocketTimeoutException)[^\r\n]*/i, title: '网络连接异常', suggestion: '检查原始日志中的目标服务及代理设置，再重试对应下载或认证操作。' },
]
export function diagnoseGameLog(fileName: string, content: string) {
  const result = analyzeCrashReport(fileName, content)
  const findings: { id: string; title: string; suggestion: string; evidence: string }[] = result.causes.map((cause, index) => ({ id: cause, ...descriptions[cause], evidence: redactGameLog(result.details[index] ?? cause) }))
  for (const rule of extra) {
    const match = content.match(rule.pattern)
    if (match) findings.push({ id: rule.id, title: rule.title, suggestion: rule.suggestion, evidence: redactGameLog(match[0].slice(0, 400)) })
  }
  return findings
}
