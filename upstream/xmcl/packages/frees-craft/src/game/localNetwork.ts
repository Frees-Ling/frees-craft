import { randomUUID } from 'node:crypto'
import { createServer, connect as connectTcp, type Server, type Socket } from 'node:net'
import type {
  LocalLanServer,
  LocalNetwork,
  LocalServer,
  LocalSocket,
} from '../../../multiplayer-core/lib/localNetwork'

/**
 * Minimal loopback-only LocalNetwork adapter for the D0 probe.
 *
 * The production adapter lives in xmcl-electron-app/main and is reused later.
 * This probe adapter never binds a public interface: callers pass an explicit
 * loopback address, and the default is 127.0.0.1.
 */

type Listener<T> = (value: T) => void

class NodeLocalSocket implements LocalSocket {
  readonly id = randomUUID()
  private readonly writeListeners = new Set<Listener<number>>()

  constructor(
    private readonly socket: Socket,
    private readonly onDisposed: () => void,
  ) {
    socket.once('close', onDisposed)
  }

  write(data: ArrayBuffer) {
    return this.socket.write(Buffer.from(data), () => {
      for (const listener of this.writeListeners) listener(data.byteLength)
    })
  }

  end() {
    this.socket.end()
  }

  pause() {
    this.socket.pause()
  }

  resume() {
    this.socket.resume()
  }

  close() {
    this.socket.destroy()
  }

  onData(listener: Listener<ArrayBuffer>) {
    this.socket.on('data', (data) => listener(Uint8Array.from(data).buffer))
  }

  onWrite(listener: Listener<number>) {
    this.writeListeners.add(listener)
  }

  onDrain(listener: () => void) {
    this.socket.on('drain', listener)
  }

  onClose(listener: () => void) {
    this.socket.on('close', listener)
  }

  onError(listener: Listener<Error>) {
    this.socket.on('error', listener)
  }
}

class NodeLocalServer implements LocalServer {
  readonly id = randomUUID()
  private readonly listeners = new Set<Listener<LocalSocket>>()
  private readonly queued: LocalSocket[] = []
  private closed = false

  constructor(
    private readonly server: Server,
    public port: number,
    private readonly onDisposed: () => void,
  ) {}

  accept(socket: LocalSocket) {
    if (this.closed) {
      socket.close()
      return
    }
    if (this.listeners.size === 0) {
      this.queued.push(socket)
      return
    }
    for (const listener of this.listeners) listener(socket)
  }

  close() {
    if (this.closed) return
    this.closed = true
    this.onDisposed()
    for (const socket of this.queued) socket.close()
    this.queued.length = 0
    this.server.close()
  }

  onConnection(listener: Listener<LocalSocket>) {
    this.listeners.add(listener)
    for (const socket of this.queued.splice(0)) listener(socket)
  }
}

export interface ProbeLocalNetworkOptions {
  bindAddress?: string
  connectAddress?: string
}

export interface ProbeLocalNetwork extends LocalNetwork {
  readonly bindAddress: string
  readonly connectAddress: string
  readonly outboundConnections: number
  /** Release the gate only after device + room authorization succeeds. */
  setAuthorized(): void
  /** Route bridge outbound connections to a fixed endpoint (the D1 gateway). */
  setConnectOverride(host: string, port: number): void
  dispose(): Promise<void>
}

export function createProbeLocalNetwork(options: ProbeLocalNetworkOptions = {}): ProbeLocalNetwork {
  const bindAddress = options.bindAddress ?? '127.0.0.1'
  const connectAddress = options.connectAddress ?? '127.0.0.1'
  const sockets = new Set<NodeLocalSocket>()
  const servers = new Set<NodeLocalServer>()
  let outboundConnections = 0
  let authorized = false
  let disposed = false
  let resolveAuthorization!: () => void
  const authorization = new Promise<void>((resolve) => { resolveAuthorization = resolve })
  let connectOverride: { host: string; port: number } | undefined

  const wrapSocket = (socket: Socket) => {
    let wrapped!: NodeLocalSocket
    wrapped = new NodeLocalSocket(socket, () => sockets.delete(wrapped))
    sockets.add(wrapped)
    return wrapped
  }

  return {
    bindAddress,
    connectAddress,
    get outboundConnections() {
      return outboundConnections
    },
    setAuthorized() {
      if (authorized) return
      authorized = true
      resolveAuthorization()
    },
    setConnectOverride(host, port) {
      connectOverride = { host, port }
    },
    async connect(port) {
      await authorization
      if (disposed) throw new Error('probe_network_disposed')
      outboundConnections++
      const target = connectOverride ?? { host: connectAddress, port }
      if (target.port === 0) throw new Error('probe_network_outbound_disabled')
      const socket = connectTcp({ host: target.host, port: target.port })
      socket.setNoDelay(true)
      return wrapSocket(socket)
    },
    async listen(port, _localOnly = true) {
      await authorization
      if (disposed) throw new Error('probe_network_disposed')
      let server!: NodeLocalServer
      const tcpServer = createServer((socket) => {
        socket.setNoDelay(true)
        server.accept(wrapSocket(socket))
      })
      server = new NodeLocalServer(tcpServer, port, () => servers.delete(server))
      servers.add(server)
      await new Promise<void>((resolve, reject) => {
        const onError = (error: Error) => reject(error)
        tcpServer.once('error', onError)
        tcpServer.listen({ port, host: bindAddress, exclusive: true }, () => {
          tcpServer.off('error', onError)
          const address = tcpServer.address()
          if (typeof address === 'object' && address) server.port = address.port
          resolve()
        })
      })
      return server
    },
    async discoverLan(_listener: (server: LocalLanServer) => void) {
      // The probe drives `lan` announcements explicitly over the metadata
      // channel; UDP multicast discovery is not needed for a two-end test.
    },
    stopLanDiscovery(_listener: (server: LocalLanServer) => void) {
      // No-op.
    },
    async broadcastLan(_server: LocalLanServer) {
      // No-op.
    },
    async dispose() {
      disposed = true
      resolveAuthorization()
      for (const server of Array.from(servers)) server.close()
      for (const socket of Array.from(sockets)) socket.close()
      sockets.clear()
    },
  }
}
