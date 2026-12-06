import { spawn, type ChildProcess } from 'node:child_process'
import { createSocket } from 'node:dgram'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { createIdentity } from '../../../upstream/xmcl/packages/frees-craft/src/identity.ts'
import { createInvite, createRoom } from '../../../upstream/xmcl/packages/frees-craft/src/rooms/room.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const script = join(root, 'tools/p2p-probe/src/probe.ts')
const tsx = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx')
const temp = mkdtempSync(join(tmpdir(), 'frees-probe-test-'))

afterAll(() => {
  rmSync(temp, { recursive: true, force: true })
})

interface Run {
  child: ChildProcess
  stdout: string
  stderr: string
  done: Promise<number>
}

function run(args: string[]): Run {
  const child = spawn(tsx, [script, ...args], {
    cwd: root,
    env: { ...process.env, NO_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const result: Run = { child, stdout: '', stderr: '', done: Promise.resolve(-1) }
  child.stdout?.on('data', (data) => { result.stdout += data.toString() })
  child.stderr?.on('data', (data) => { result.stderr += data.toString() })
  result.done = new Promise<number>((resolveExit) => {
    child.on('exit', (code) => resolveExit(code ?? -1))
  })
  return result
}

async function waitWithTimeout(run: Run, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      run.done,
      new Promise<number>((_, reject) => {
        timer = setTimeout(() => {
          run.child.kill('SIGKILL')
          reject(new Error(`probe_timeout\n${run.stdout}\n${run.stderr}`))
        }, ms)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function freeTcpPort(host: string) {
  const server = createServer()
  await new Promise<void>((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, host, () => resolveListen())
  })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()))
  return port
}

async function freeTcpPortOnBothLoopbacks() {
  const first = createServer()
  await new Promise<void>((resolveListen, reject) => {
    first.once('error', reject)
    first.listen(0, '127.0.0.1', () => resolveListen())
  })
  const address = first.address()
  const port = typeof address === 'object' && address ? address.port : 0
  await new Promise<void>((resolveClose) => first.close(() => resolveClose()))
  const second = createServer()
  await new Promise<void>((resolveListen, reject) => {
    second.once('error', reject)
    second.listen(port, '::1', () => resolveListen())
  })
  await new Promise<void>((resolveClose) => second.close(() => resolveClose()))
  return port
}

async function freeUdpPort() {
  const socket = createSocket('udp4')
  await new Promise<void>((resolveBind, reject) => {
    socket.once('error', reject)
    socket.bind(0, '127.0.0.1', () => resolveBind())
  })
  const address = socket.address()
  const port = typeof address === 'object' && address ? address.port : 0
  await new Promise<void>((resolveClose) => socket.close(() => resolveClose()))
  return port
}

describe('two-end manual SDP probe', () => {
  it('authenticates both devices and round-trips TCP bytes through the data channel bridge', async () => {
    const exchange = join(temp, 'exchange')
    const identityA = join(temp, 'identity-a')
    const identityB = join(temp, 'identity-b')
    mkdirSync(exchange, { recursive: true })
    const owner = createIdentity(identityA, { gameName: 'FreesHost' })
    createIdentity(identityB, { gameName: 'FreesGuest' })
    const manifest = createRoom(owner)
    const { code: inviteCode } = createInvite(manifest, owner)
    const manifestFile = join(exchange, 'manifest.json')
    writeFileSync(manifestFile, JSON.stringify(manifest, null, 2))
    const gamePort = await freeTcpPortOnBothLoopbacks()
    let icePortA = await freeUdpPort()
    let icePortB = await freeUdpPort()
    while (icePortB === icePortA) icePortB = await freeUdpPort()

    const answer = run([
      'answer',
      '--exchange', exchange,
      '--identity-dir', identityB,
      '--name', 'FreesGuest',
      '--local-test',
      '--manifest', manifestFile,
      '--invite', inviteCode,
      '--port', String(gamePort),
      '--ice-port', String(icePortB),
      '--timeout', '60000',
    ])
    await new Promise((resolveWait) => setTimeout(resolveWait, 500))
    const offer = run([
      'offer',
      '--exchange', exchange,
      '--identity-dir', identityA,
      '--name', 'FreesHost',
      '--local-test',
      '--manifest', manifestFile,
      '--port', String(gamePort),
      '--ice-port', String(icePortA),
      '--timeout', '60000',
    ])

    const [offerCode, answerCode] = await Promise.all([
      waitWithTimeout(offer, 90_000),
      waitWithTimeout(answer, 90_000),
    ])
    expect(offerCode, offer.stderr).toBe(0)
    expect(answerCode, answer.stderr).toBe(0)

    expect(existsSync(join(exchange, 'offer.m1'))).toBe(true)
    expect(existsSync(join(exchange, 'answer.m1'))).toBe(true)
    expect(existsSync(join(exchange, 'client.done'))).toBe(true)

    const offerResult = JSON.parse(readFileSync(join(exchange, 'offer.result.json'), 'utf8'))
    const answerResult = JSON.parse(readFileSync(join(exchange, 'answer.result.json'), 'utf8'))

    expect(offerResult.authenticated).toBe(true)
    expect(answerResult.authenticated).toBe(true)
    expect(offerResult.remote.gameName).toBe('FreesGuest')
    expect(answerResult.remote.gameName).toBe('FreesHost')
    expect(offerResult.remote.deviceId).toBe(answerResult.identity.deviceId)
    expect(answerResult.remote.deviceId).toBe(offerResult.identity.deviceId)
    expect(offerResult.authorization.remote).toMatchObject({ gameName: 'FreesGuest', role: 'member' })
    expect(answerResult.authorization.local).toMatchObject({ gameName: 'FreesGuest', provisional: true })
    expect(answerResult.authorization.remote).toMatchObject({ gameName: 'FreesHost', role: 'owner', canHost: true })
    expect(offerResult.bridgeOutboundConnections).toBeGreaterThanOrEqual(1)
    expect(answerResult.selectedCandidate).not.toBeNull()
    expect(offerResult.tokenBytes.local).toBeGreaterThan(100)
    expect(answerResult.tokenBytes.local).toBeGreaterThan(100)
  })
})
