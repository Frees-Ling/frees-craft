import { createServer, type Server } from 'node:net'
import { connect } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { buildLoginAttempt, startLoginGateway, type LoginGateway } from '../../../upstream/xmcl/packages/frees-craft/src/game/gateway.ts'
import { buildHandshake } from '../../../upstream/xmcl/packages/frees-craft/src/game/protocol.ts'

let gateway: LoginGateway | undefined
let upstream: Server | undefined

afterEach(async () => {
  await gateway?.close()
  gateway = undefined
  await new Promise<void>((resolve) => upstream?.close(() => resolve()) ?? resolve())
  upstream = undefined
})

async function mockUpstream(onData: (data: Buffer) => void) {
  const sockets = new Set<import('node:net').Socket>()
  const server = createServer((socket) => {
    sockets.add(socket)
    socket.on('data', (data) => onData(data))
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  upstream = server
  return { server, port, sockets }
}

function client(port: number) {
  const socket = connect({ host: '127.0.0.1', port })
  const received: Buffer[] = []
  let closed = false
  socket.on('data', (data) => received.push(data))
  socket.on('close', () => { closed = true })
  return {
    socket,
    received,
    get closed() { return closed },
    write: (data: Buffer) => socket.write(data),
    end: () => socket.end(),
  }
}

async function waitFor(condition: () => boolean, ms = 3000) {
  const deadline = Date.now() + ms
  while (Date.now() < deadline) {
    if (condition()) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('condition_timeout')
}

describe('login-name gateway', () => {
  it('forwards the exact stream when the login name matches', async () => {
    let upstreamBytes = Buffer.alloc(0)
    const mock = await mockUpstream((data) => {
      upstreamBytes = Buffer.concat([upstreamBytes, data])
      mock.sockets.forEach((socket) => socket.write(Buffer.from('SERVER-OK')))
    })
    gateway = await startLoginGateway({
      expectedGameName: 'FreesHost',
      upstreamPort: mock.port,
    })
    const attempt = buildLoginAttempt('localhost', 25565, 'FreesHost')
    const peer = client(gateway.port)
    // Fragmented delivery must not confuse the parser.
    for (const byte of attempt) peer.write(Buffer.from([byte]))
    await waitFor(() => upstreamBytes.length === attempt.length && peer.received.length > 0)
    expect(upstreamBytes.equals(attempt)).toBe(true)
    expect(Buffer.concat(peer.received).toString()).toBe('SERVER-OK')
    expect(gateway.decisions.at(-1)).toMatchObject({
      result: 'accepted',
      kind: 'login',
      gameName: 'FreesHost',
    })
  })

  it('rejects a mismatched login name before the server sees a connection', async () => {
    let upstreamConnections = 0
    let upstreamBytes = Buffer.alloc(0)
    const mock = await mockUpstream((data) => { upstreamBytes = Buffer.concat([upstreamBytes, data]) })
    mock.server.on('connection', () => upstreamConnections++)
    gateway = await startLoginGateway({
      expectedGameName: 'FreesHost',
      upstreamPort: mock.port,
    })
    const peer = client(gateway.port)
    peer.write(buildLoginAttempt('localhost', 25565, 'Notch'))
    await waitFor(() => gateway!.decisions.length > 0)
    await waitFor(() => peer.closed)
    expect(upstreamConnections).toBe(0)
    expect(upstreamBytes.length).toBe(0)
    expect(gateway.decisions[0]).toMatchObject({
      result: 'rejected',
      reason: 'game_name_mismatch',
      gameName: 'Notch',
    })
  })

  it('passes status handshakes through without a login name', async () => {
    let upstreamBytes = Buffer.alloc(0)
    const mock = await mockUpstream((data) => { upstreamBytes = Buffer.concat([upstreamBytes, data]) })
    gateway = await startLoginGateway({
      expectedGameName: 'FreesHost',
      upstreamPort: mock.port,
    })
    const peer = client(gateway.port)
    const handshake = buildHandshake(763, 'localhost', 25565, 1)
    peer.write(handshake)
    await waitFor(() => upstreamBytes.length === handshake.length)
    expect(upstreamBytes.equals(handshake)).toBe(true)
    expect(gateway.decisions[0]).toMatchObject({ result: 'accepted', kind: 'status' })
  })

  it('rejects unsupported handshake states', async () => {
    const mock = await mockUpstream(() => {})
    gateway = await startLoginGateway({
      expectedGameName: 'FreesHost',
      upstreamPort: mock.port,
    })
    const peer = client(gateway.port)
    peer.write(buildHandshake(763, 'localhost', 25565, 3))
    await waitFor(() => gateway!.decisions.length > 0)
    expect(gateway.decisions[0]).toMatchObject({ result: 'rejected', reason: 'unsupported_next_state' })
  })
})
