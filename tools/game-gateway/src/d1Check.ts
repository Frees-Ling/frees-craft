import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadOrCreateIdentity, publicIdentity } from '../../../upstream/xmcl/packages/frees-craft/src/identity.ts'
import { createRoom, manifestHash, verifyRoomManifest } from '../../../upstream/xmcl/packages/frees-craft/src/rooms/room.ts'
import { mergeServerProperties, roomToServerConfig } from '../../../upstream/xmcl/packages/frees-craft/src/rooms/serverProperties.ts'
import { headlessLogin } from '../../../upstream/xmcl/packages/frees-craft/src/game/headlessClient.ts'
import { startLoginGateway } from '../../../upstream/xmcl/packages/frees-craft/src/game/gateway.ts'

/**
 * D1 real-server check.
 *
 * 1. Boots a real vanilla 1.20.1 server with online-mode=false.
 * 2. Logs in with the fixed local game name through the login-name gateway
 *    and asserts the server-issued offline UUID matches the local identity.
 * 3. Logs in directly to the server with a different name, showing that a bare
 *    offline server trusts the claimed name (the impersonation risk).
 * 4. Repeats that impersonation through the gateway and asserts it is rejected
 *    before the server accepts a login.
 *
 * The server jar is not redistributed; pass a locally downloaded jar.
 */

export interface D1CheckOptions {
  serverJar: string
  identityDir: string
  workDir?: string
  java?: string
  timeoutMs?: number
  keepWorkDir?: boolean
}

export interface D1CheckResult {
  ok: boolean
  minecraft: string
  java: string
  identity: ReturnType<typeof publicIdentity>
  serverPort: number
  gatewayPort: number
  serverReadyMs: number
  totalMs: number
  loginThroughGateway: { uuid: string; name: string; matchesIdentity: boolean }
  directImpersonationAccepted: boolean
  gatewayImpersonationRejected: boolean
  gatewayDecisions: unknown[]
  serverLogTail: string[]
  observedGameRules: {
    keepInventory: string | null
    difficulty: string | null
  }
  room: {
    roomId: string
    revision: number
    authMode: string
    gameName: string
    manifestHash: string
  }
}

export async function runD1Check(options: D1CheckOptions): Promise<D1CheckResult> {
  const startedAt = Date.now()
  const timeoutMs = options.timeoutMs ?? 180_000
  const java = options.java ?? 'java'
  const identity = loadOrCreateIdentity(options.identityDir)
  const manifest = createRoom(identity)
  verifyRoomManifest(manifest)
  const expectedGameName = manifest.members[0].gameName
  const workDir = options.workDir ?? mkdtempSync(join(tmpdir(), 'frees-d1-'))
  mkdirSync(workDir, { recursive: true })
  const keepWorkDir = options.keepWorkDir ?? Boolean(options.workDir)
  const port = await freeTcpPort()
  const serverConfig = roomToServerConfig(manifest.rules, manifest.authMode)
  writeServerFiles(workDir, port, serverConfig.properties)

  const server = spawn(java, ['-Xms512M', '-Xmx1G', '-Dfile.encoding=UTF-8', '-jar', resolve(options.serverJar), 'nogui'], {
    cwd: workDir,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  const log: string[] = []
  const collect = (data: Buffer) => {
    for (const line of data.toString('utf8').split(/\r?\n/)) {
      if (line) log.push(line)
    }
    if (log.length > 4_000) log.splice(0, log.length - 4_000)
  }
  server.stdout?.on('data', collect)
  server.stderr?.on('data', collect)

  const gateway = await startLoginGateway({
    expectedGameName,
    upstreamPort: port,
    listenPort: 0,
  })

  try {
    await waitForServer(server, log, timeoutMs)
    const serverReadyMs = Date.now() - startedAt
    await applyGameRules(server, log, serverConfig.gameRules)
    const observedGameRules = {
      keepInventory: await queryConsole(server, log, 'gamerule keepInventory', /Gamerule keepInventory is currently set to: (\w+)/, 8_000),
      difficulty: await queryConsole(server, log, 'difficulty', /The difficulty is (\w+)/i, 8_000),
    }

    const throughGateway = await headlessLogin({
      host: '127.0.0.1',
      port: gateway.port,
      name: identity.gameName,
      timeoutMs: 15_000,
    })
    const matchesIdentity = throughGateway.uuid === identity.offlineUuid && throughGateway.name === identity.gameName

    const direct = await headlessLogin({
      host: '127.0.0.1',
      port,
      name: 'FreesIntruder',
      timeoutMs: 15_000,
    })

    let gatewayImpersonationRejected = false
    try {
      await headlessLogin({
        host: '127.0.0.1',
        port: gateway.port,
        name: 'FreesIntruder',
        timeoutMs: 15_000,
      })
    } catch {
      gatewayImpersonationRejected = true
    }

    await stopServer(server, 30_000)
    const result: D1CheckResult = {
      ok: matchesIdentity &&
        direct.name === 'FreesIntruder' &&
        gatewayImpersonationRejected &&
        observedGameRules.keepInventory === String(manifest.rules.keepInventory) &&
        observedGameRules.difficulty?.toLowerCase() === manifest.rules.difficulty,
      minecraft: '1.20.1',
      java,
      identity: publicIdentity(identity),
      serverPort: port,
      gatewayPort: gateway.port,
      serverReadyMs,
      totalMs: Date.now() - startedAt,
      loginThroughGateway: {
        uuid: throughGateway.uuid,
        name: throughGateway.name,
        matchesIdentity,
      },
      directImpersonationAccepted: direct.name === 'FreesIntruder',
      gatewayImpersonationRejected,
      gatewayDecisions: gateway.decisions,
      serverLogTail: log.slice(-40),
      observedGameRules,
      room: {
        roomId: manifest.roomId,
        revision: manifest.revision,
        authMode: manifest.authMode,
        gameName: expectedGameName,
        manifestHash: manifestHash(manifest),
      },
    }
    return result
  } finally {
    server.kill('SIGKILL')
    await gateway.close()
    if (!keepWorkDir) {
      try {
        rmSync(workDir, { recursive: true, force: true })
      } catch {
        // Best effort.
      }
    }
  }
}

function writeServerFiles(dir: string, port: number, roomProperties: Record<string, string>) {
  writeFileSync(join(dir, 'eula.txt'), 'eula=true\n')
  const base = [
    '# Generated by Frees Craft D1 check; room rules are merged below.',
    'server-ip=127.0.0.1',
    `server-port=${port}`,
    'network-compression-threshold=-1',
    'level-type=minecraft:flat',
    'generate-structures=false',
    'spawn-protection=0',
    'view-distance=4',
    'simulation-distance=4',
    'spawn-npcs=false',
    'spawn-animals=false',
    'spawn-monsters=false',
    'motd=Frees Craft D1',
    'enable-status=true',
    'enforce-secure-profile=false',
    'sync-chunk-writes=false',
    '',
  ].join('\n')
  writeFileSync(join(dir, 'server.properties'), mergeServerProperties(base, roomProperties))
}

async function freeTcpPort() {
  const server = createServer()
  await new Promise<void>((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolveListen())
  })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()))
  return port
}

async function waitForServer(server: ChildProcess, log: string[], timeoutMs: number) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error(`server_exited:${server.exitCode}\n${log.slice(-20).join('\n')}`)
    }
    if (log.some((line) => line.includes('Done ('))) return
    if (log.some((line) => line.includes('Failed to start the minecraft server'))) {
      throw new Error(`server_failed\n${log.slice(-30).join('\n')}`)
    }
    await sleep(200)
  }
  throw new Error(`server_start_timeout\n${log.slice(-30).join('\n')}`)
}

async function applyGameRules(server: ChildProcess, log: string[], rules: Record<string, string>) {
  for (const [rule, value] of Object.entries(rules)) {
    const line = await queryConsole(
      server,
      log,
      `gamerule ${rule} ${value}`,
      new RegExp(`Gamerule ${rule} is now set to: (\\w+)`, 'i'),
      8_000,
    )
    if (line?.toLowerCase() !== value.toLowerCase()) {
      throw new Error(`gamerule_apply_failed:${rule}:${line ?? 'timeout'}`)
    }
  }
}

async function queryConsole(
  server: ChildProcess,
  log: string[],
  command: string,
  pattern: RegExp,
  timeoutMs: number,
): Promise<string | null> {
  const start = log.length
  server.stdin?.write(`${command}\n`)
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    for (let index = start; index < log.length; index++) {
      const match = log[index].match(pattern)
      if (match) return match[1] ?? match[0]
    }
    await sleep(100)
  }
  return null
}

async function stopServer(server: ChildProcess, timeoutMs: number) {
  if (server.exitCode !== null) return
  const exited = new Promise<void>((resolveExit) => server.once('exit', () => resolveExit()))
  try {
    server.stdin?.write('stop\n')
  } catch {
    // Fall through to kill.
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<void>((resolveTimeout) => {
    timer = setTimeout(resolveTimeout, timeoutMs)
  })
  await Promise.race([exited, timeout])
  if (timer) clearTimeout(timer)
  server.kill('SIGKILL')
}

function sleep(ms: number) {
  return new Promise<void>((resolveSleep) => setTimeout(resolveSleep, ms))
}
