// Frees Craft data migration window. Standalone: no Vuetify, no i18n.
export {}

interface MigrationProgress {
  from: string
  to: string
  file: string
  copiedBytes: number
  totalBytes: number
  copiedFiles: number
  totalFiles: number
  phase: 'scanning' | 'migrating' | 'done'
}

interface MigrationBridge {
  getProgress(): Promise<MigrationProgress>
  on(event: 'progress', listener: (progress: MigrationProgress) => void): void
  on(event: 'error', listener: (error: { file: string; error: { message?: string } }) => void): void
}

declare global {
  interface Window {
    migration?: MigrationBridge
  }
}

const root = document.getElementById('app')
if (root) {
  root.innerHTML = `
    <style>
      :root { color-scheme: light; }
      * { box-sizing: border-box; }
      html, body, #app { height: 100%; margin: 0; }
      body { font-family: ui-sans-serif, -apple-system, "PingFang SC", system-ui, sans-serif; background: #f5f7fb; color: #1c2433; }
      .shell { height: 100%; display: flex; flex-direction: column; padding: 28px 32px; -webkit-app-region: drag; user-select: none; }
      .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 13px; letter-spacing: .2px; color: #2b3b57; }
      .logo { width: 22px; height: 22px; border-radius: 6px; background: linear-gradient(135deg, #4f7dff, #6f5bff); }
      h1 { margin: 26px 0 6px; font-size: 22px; }
      p { margin: 0; color: #5a6a82; font-size: 13px; line-height: 1.7; }
      .paths { margin-top: 18px; padding: 12px 14px; border-radius: 10px; background: #fff; border: 1px solid #e4e9f2; font: 12px/1.7 ui-monospace, Menlo, monospace; color: #40506a; word-break: break-all; }
      .bar { margin-top: 20px; height: 8px; border-radius: 99px; background: #e6ebf4; overflow: hidden; }
      .fill { height: 100%; width: 0%; border-radius: 99px; background: linear-gradient(90deg, #4f7dff, #6f5bff); transition: width .25s ease; }
      .meta { margin-top: 10px; display: flex; gap: 14px; font-size: 12px; color: #6a7a92; }
      .file { margin-top: 12px; font: 11px/1.6 ui-monospace, Menlo, monospace; color: #8391a6; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .error { margin-top: 14px; padding: 10px 12px; border-radius: 8px; background: #fff0f0; color: #b3261e; font-size: 12px; display: none; }
    </style>
    <div class="shell">
      <div class="brand"><span class="logo"></span>Frees Craft</div>
      <h1>正在迁移游戏数据</h1>
      <p>把旧数据迁移到新的数据目录。迁移完成前请不要关闭窗口或退出启动器。</p>
      <div class="paths" id="paths">正在读取迁移进度…</div>
      <div class="bar"><div class="fill" id="fill"></div></div>
      <div class="meta">
        <span id="phase">扫描中</span>
        <span id="bytes">0 B / 0 B</span>
        <span id="files">0 / 0 个文件</span>
      </div>
      <div class="file" id="file"></div>
      <div class="error" id="error"></div>
    </div>`
  const paths = document.getElementById('paths')!
  const fill = document.getElementById('fill')!
  const phase = document.getElementById('phase')!
  const bytes = document.getElementById('bytes')!
  const files = document.getElementById('files')!
  const file = document.getElementById('file')!
  const error = document.getElementById('error')!
  const formatBytes = (value: number) => {
    if (!Number.isFinite(value) || value <= 0) return '0 B'
    const units = ['B', 'KB', 'MB', 'GB', 'TB']
    let index = 0
    let n = value
    while (n >= 1024 && index < units.length - 1) { n /= 1024; index++ }
    return `${n.toFixed(index === 0 ? 0 : 1)} ${units[index]}`
  }
  const render = (progress: MigrationProgress) => {
    const total = progress.phase === 'scanning' ? 0 : progress.totalBytes
    const percent = total > 0 ? Math.min(100, (progress.copiedBytes / total) * 100) : (progress.phase === 'done' ? 100 : 0)
    fill.style.width = `${percent.toFixed(1)}%`
    paths.textContent = `${progress.from}\n→ ${progress.to}`
    phase.textContent = progress.phase === 'scanning' ? '扫描旧数据' : progress.phase === 'done' ? '迁移完成' : '正在迁移'
    bytes.textContent = `${formatBytes(progress.copiedBytes)} / ${formatBytes(total)}`
    files.textContent = `${progress.copiedFiles} / ${progress.totalFiles} 个文件`
    file.textContent = progress.file || ''
  }
  window.migration?.getProgress().then(render).catch(() => {})
  window.migration?.on('progress', render)
  window.migration?.on('error', ({ file: failed, error: reason }) => {
    error.style.display = 'block'
    error.textContent = `迁移失败${failed ? `：${failed}` : ''}${reason?.message ? `（${reason.message}）` : ''}`
  })
}
