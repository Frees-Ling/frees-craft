// Frees Craft game log window. Standalone: no Vuetify, no i18n, no legacy UI.
export {}

interface GameLogEvent {
  pid: number
  stdout?: string
  stderr?: string
}

declare global {
  interface Window {
    gameMonitor?: {
      on(event: 'minecraft-stdout' | 'minecraft-stderr', listener: (event: GameLogEvent) => void): void
    }
    windowController?: {
      minimize(): Promise<void> | void
      close(): Promise<void> | void
    }
  }
}

const root = document.getElementById('app')
if (root) {
  root.innerHTML = `
    <style>
      :root { color-scheme: dark; }
      * { box-sizing: border-box; }
      html, body, #app { height: 100%; margin: 0; }
      body { background: #0d1015; color: #d7dee8; font-family: ui-sans-serif, -apple-system, "PingFang SC", system-ui, sans-serif; }
      .shell { display: flex; flex-direction: column; height: 100%; }
      .bar { display: flex; align-items: center; gap: 10px; padding: 10px 14px; background: #141922; border-bottom: 1px solid rgba(255,255,255,.08); -webkit-app-region: drag; user-select: none; }
      .dot { width: 9px; height: 9px; border-radius: 50%; background: #59d18d; box-shadow: 0 0 8px rgba(89,209,141,.7); }
      .title { font-size: 13px; font-weight: 650; letter-spacing: .2px; }
      .pid { font-size: 11px; color: #7f8b9e; }
      .grow { flex: 1; }
      .actions { display: flex; gap: 6px; -webkit-app-region: no-drag; }
      button { border: 1px solid rgba(255,255,255,.12); background: #1a2130; color: #cfd8e6; border-radius: 7px; padding: 4px 10px; font-size: 12px; cursor: pointer; }
      button:hover { background: #222b3d; }
      pre { flex: 1; margin: 0; padding: 12px 14px; overflow: auto; white-space: pre-wrap; word-break: break-word; font: 12px/1.55 ui-monospace, "SFMono-Regular", Menlo, monospace; }
      .line { display: block; }
      .err { color: #ff9d9d; }
      .empty { color: #69758a; }
    </style>
    <div class="shell">
      <div class="bar">
        <span class="dot"></span>
        <span class="title">Frees Craft · 游戏日志</span>
        <span class="pid" id="pid"></span>
        <span class="grow"></span>
        <span class="actions">
          <button type="button" id="clear">清空</button>
          <button type="button" id="min">最小化</button>
          <button type="button" id="close">关闭</button>
        </span>
      </div>
      <pre id="log" class="empty">等待 Minecraft 输出…</pre>
    </div>`
  const log = document.getElementById('log')!
  const pidLabel = document.getElementById('pid')!
  let pid = 0
  let lines = 0
  const append = (text: string, kind: 'out' | 'err') => {
    if (!text) return
    if (lines === 0) log.textContent = ''
    for (const line of text.split(/\r?\n/)) {
      if (!line) continue
      const span = document.createElement('span')
      span.className = kind === 'err' ? 'line err' : 'line'
      span.textContent = line
      log.appendChild(span)
      log.appendChild(document.createTextNode('\n'))
      lines++
    }
    while (log.childNodes.length > 6000) log.removeChild(log.firstChild!)
    log.scrollTop = log.scrollHeight
  }
  document.getElementById('clear')?.addEventListener('click', () => {
    log.textContent = '等待 Minecraft 输出…'
    log.classList.add('empty')
    lines = 0
  })
  document.getElementById('min')?.addEventListener('click', () => void window.windowController?.minimize())
  document.getElementById('close')?.addEventListener('click', () => void window.windowController?.close())
  window.gameMonitor?.on('minecraft-stdout', (event) => {
    pid = event.pid
    pidLabel.textContent = `PID ${pid}`
    append(event.stdout ?? '', 'out')
  })
  window.gameMonitor?.on('minecraft-stderr', (event) => {
    pid = event.pid
    pidLabel.textContent = `PID ${pid}`
    append(event.stderr ?? '', 'err')
  })
}
