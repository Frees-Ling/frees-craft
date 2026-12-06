import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  applyServerGameRules,
  ensureVanillaServer,
  prepareServerDirectory,
  startServerProcess,
} from '../../../upstream/xmcl/packages/frees-craft/src/server.ts'
import { defaultRules } from '../../../upstream/xmcl/packages/frees-craft/src/rooms/room.ts'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'frees-server-'))
}

describe('vanilla server runtime', () => {
  it('writes offline-mode configuration and signed room rules', () => {
    const dir = tempDir()
    const { properties, gameRules } = prepareServerDirectory({
      dir,
      port: 25570,
      authMode: 'offline-private',
      rules: { ...defaultRules, pvp: true, maxPlayers: 5 },
      motd: 'Frees Test',
    })
    expect(properties).toContain('online-mode=false')
    expect(properties).toContain('pvp=true')
    expect(properties).toContain('max-players=5')
    expect(properties).toContain('server-ip=127.0.0.1')
    expect(gameRules.keepInventory).toBe('true')
    expect(readFileSync(join(dir, 'eula.txt'), 'utf8')).toBe('eula=true\n')
  })

  it('downloads, verifies and reuses the official server jar', async () => {
    const dir = tempDir()
    const bytes = Buffer.from('fake-server-jar')
    const sha1 = createHash('sha1').update(bytes).digest('hex')
    let calls = 0
    const fetchMock = (async (url: string | URL) => {
      calls++
      const value = String(url)
      if (value.endsWith('version_manifest_v2.json')) {
        return new Response(JSON.stringify({ versions: [{ id: '1.20.1', url: 'https://meta/version.json' }] }), { status: 200 })
      }
      if (value === 'https://meta/version.json') {
        return new Response(JSON.stringify({
          downloads: { server: { url: 'https://meta/server.jar', sha1, size: bytes.length } },
        }), { status: 200 })
      }
      if (value === 'https://meta/server.jar') {
        return new Response(bytes, { status: 200 })
      }
      return new Response('not found', { status: 404 })
    }) as typeof fetch

    const first = await ensureVanillaServer({ version: '1.20.1', dir, fetch: fetchMock })
    expect(first.reused).toBe(false)
    expect(readFileSync(first.jar)).toEqual(bytes)
    const callsAfterFirst = calls
    const second = await ensureVanillaServer({ version: '1.20.1', dir, fetch: fetchMock })
    expect(second.reused).toBe(true)
    expect(calls).toBe(callsAfterFirst)
  })

  it('waits for real readiness, applies game rules, tracks players and stops safely', async () => {
    const dir = tempDir()
    const script = join(dir, 'fake-server.mjs')
    writeFileSync(script, [
      "process.stdin.setEncoding('utf8')",
      "console.log('[Server thread/INFO]: Done (0.12s)! For help, type \"help\"')",
      "setTimeout(() => console.log('[Server thread/INFO]: FreesHost joined the game'), 150)",
      "process.stdin.on('data', (data) => {",
      "  for (const line of data.split(/\\r?\\n/)) {",
      "    if (line === 'stop') { console.log('[Server thread/INFO]: Stopping server'); process.exit(0) }",
      "    if (line.startsWith('gamerule ')) {",
      "      const [, rule, value] = line.split(' ')",
      "      console.log(`[Server thread/INFO]: Gamerule ${rule} is now set to: ${value}`)",
      "    }",
      "  }",
      "})",
      "setInterval(() => {}, 1000)",
    ].join('\n'))

    const players: string[] = []
    const server = await startServerProcess({
      command: process.execPath,
      args: [script],
      cwd: dir,
      readyTimeoutMs: 10_000,
      onPlayer: (event) => players.push(`${event.name}:${event.action}`),
    })
    try {
      await applyServerGameRules(server, { keepInventory: 'true' })
      await new Promise((resolve) => setTimeout(resolve, 400))
      expect(players).toContain('FreesHost:join')
      expect(server.logs.some((line) => line.includes('Gamerule keepInventory is now set to: true'))).toBe(true)
    } finally {
      const code = await server.stop(5_000)
      expect(code).toBe(0)
    }
    expect(server.running).toBe(false)
  }, 30_000)
})
