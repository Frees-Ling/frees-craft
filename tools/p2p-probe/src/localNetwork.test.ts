import { createServer } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { createProbeLocalNetwork, type ProbeLocalNetwork } from '../../../upstream/xmcl/packages/frees-craft/src/game/localNetwork.ts'

let network: ProbeLocalNetwork | undefined
let server: ReturnType<typeof createServer> | undefined

afterEach(async () => {
  await network?.dispose()
  network = undefined
  await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve())
  server = undefined
})

async function echoServer() {
  const tcp = createServer((socket) => socket.pipe(socket))
  await new Promise<void>((resolve, reject) => {
    tcp.once('error', reject)
    tcp.listen(0, '127.0.0.1', () => resolve())
  })
  const address = tcp.address()
  const port = typeof address === 'object' && address ? address.port : 0
  server = tcp
  return port
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

describe('authorization gate on the local bridge', () => {
  it('does not open bridge connections before authorization', async () => {
    const port = await echoServer()
    network = createProbeLocalNetwork({ bindAddress: '127.0.0.1', connectAddress: '127.0.0.1' })
    let connected = false
    const pending = network.connect(port).then((socket) => {
      connected = true
      return socket
    })
    await sleep(100)
    expect(connected).toBe(false)
    expect(network.outboundConnections).toBe(0)

    network.setAuthorized()
    const socket = await pending
    expect(connected).toBe(true)
    expect(network.outboundConnections).toBe(1)

    const received = new Promise<Buffer>((resolve) => socket.onData((data) => resolve(Buffer.from(data))))
    socket.write(Uint8Array.from(Buffer.from('gated')).buffer)
    expect((await received).toString()).toBe('gated')
    socket.close()
  })

  it('does not bind a proxy listen socket before authorization', async () => {
    network = createProbeLocalNetwork({ bindAddress: '127.0.0.1', connectAddress: '127.0.0.1' })
    let listening = false
    const pending = network.listen(0).then((local) => {
      listening = true
      return local
    })
    await sleep(100)
    expect(listening).toBe(false)
    network.setAuthorized()
    const local = await pending
    expect(listening).toBe(true)
    expect(local.port).toBeGreaterThan(0)
    local.close()
  })
})
