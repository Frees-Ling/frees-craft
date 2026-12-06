import { randomUUID } from 'node:crypto'
import { connect, createServer, type Server, type Socket } from 'node:net'
import {
  buildHandshake,
  buildLoginStart,
  maxLoginBufferBytes,
  parseHandshake,
  parseLoginStart,
  ProtocolError,
  tryReadPacket,
} from './protocol.ts'

/**
 * Login-name binding gateway.
 *
 * A TCP connection from the P2P tunnel is accepted by this gateway, which
 * parses the handshake and login-start packets *before* connecting to the
 * local Minecraft server. The claimed login name must equal the fixed game
 * name bound to the authenticated device. A mismatch is rejected without the
 * server ever seeing the login attempt.
 *
 * Scope: this binds the login name on the game stream. It does not replace the
 * device-key admission handshake; D1 composes both.
 */

export interface GatewayOptions {
  expectedGameName: string
  upstreamHost?: string
  upstreamPort: number
  listenHost?: string
  listenPort?: number
  timeoutMs?: number
  allowStatus?: boolean
  onDecision?: (decision: GatewayDecision) => void
}

export interface GatewayDecision {
  id: string
  at: string
  remoteAddress: string
  result: 'accepted' | 'rejected'
  kind: 'login' | 'status'
  gameName?: string
  reason?: string
}

export interface LoginGateway {
  readonly server: Server
  readonly port: number
  readonly decisions: GatewayDecision[]
  close(): Promise<void>
}

export async function startLoginGateway(options: GatewayOptions): Promise<LoginGateway> {
  const upstreamHost = options.upstreamHost ?? '127.0.0.1'
  const listenHost = options.listenHost ?? '127.0.0.1'
  const timeoutMs = options.timeoutMs ?? 10_000
  const decisions: GatewayDecision[] = []
  const sockets = new Set<Socket>()

  const record = (decision: Omit<GatewayDecision, 'id' | 'at'>) => {
    const full: GatewayDecision = {
      ...decision,
      id: randomUUID(),
      at: new Date().toISOString(),
    }
    decisions.push(full)
    options.onDecision?.(full)
  }

  const server = createServer((client) => {
    sockets.add(client)
    client.once('close', () => sockets.delete(client))
    client.setNoDelay(true)
    client.setTimeout(timeoutMs, () => {
      record({
        remoteAddress: client.remoteAddress ?? '',
        result: 'rejected',
        kind: 'login',
        reason: 'handshake_timeout',
      })
      client.destroy()
    })

    let buffer: Buffer = Buffer.alloc(0)
    let raw: Buffer = Buffer.alloc(0)
    let state: 'handshake' | 'login' = 'handshake'
    let done = false

    const reject = (reason: string, kind: 'login' | 'status' = 'login', gameName?: string) => {
      if (done) return
      done = true
      record({
        remoteAddress: client.remoteAddress ?? '',
        result: 'rejected',
        kind,
        reason,
        gameName,
      })
      client.destroy()
    }

    const accept = (kind: 'login' | 'status', gameName?: string) => {
      if (done) return
      done = true
      client.setTimeout(0)
      // Stop parsing and pause the socket; everything already received is in
      // `raw`, and the socket buffers anything that arrives while we connect.
      client.off('data', onData)
      client.pause()
      const upstream = connect({ host: upstreamHost, port: options.upstreamPort })
      sockets.add(upstream)
      upstream.once('close', () => sockets.delete(upstream))
      upstream.once('error', () => {
        record({
          remoteAddress: client.remoteAddress ?? '',
          result: 'rejected',
          kind,
          reason: 'upstream_connect_failed',
          gameName,
        })
        client.destroy()
      })
      upstream.once('connect', () => {
        record({
          remoteAddress: client.remoteAddress ?? '',
          result: 'accepted',
          kind,
          gameName,
        })
        if (raw.length > 0) upstream.write(raw)
        client.pipe(upstream)
        upstream.pipe(client)
        client.resume()
      })
    }

    const onData = (chunk: Buffer) => {
      if (done) return
      raw = Buffer.concat([raw, chunk])
      buffer = Buffer.concat([buffer, chunk])
      if (raw.length > maxLoginBufferBytes) {
        reject('login_buffer_too_large')
        return
      }
      try {
        while (!done) {
          const packet = tryReadPacket(buffer)
          if (!packet) return
          buffer = packet.rest
          if (state === 'handshake') {
            if (packet.id !== 0x00) {
              reject('expected_handshake')
              return
            }
            const handshake = parseHandshake(packet.body)
            if (handshake.nextState === 1) {
              if (options.allowStatus === false) {
                reject('status_disabled', 'status')
                return
              }
              accept('status')
              return
            }
            if (handshake.nextState !== 2) {
              reject('unsupported_next_state')
              return
            }
            state = 'login'
            continue
          }
          if (state === 'login') {
            if (packet.id !== 0x00) {
              reject('expected_login_start')
              return
            }
            const login = parseLoginStart(packet.body)
            if (login.name !== options.expectedGameName) {
              reject('game_name_mismatch', 'login', login.name)
              return
            }
            accept('login', login.name)
            return
          }
        }
      } catch (error) {
        if (error instanceof ProtocolError) {
          reject(error.code)
        } else {
          reject('protocol_parse_failed')
        }
      }
    }

    client.on('data', onData)
    client.on('error', () => client.destroy())
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen({ host: listenHost, port: options.listenPort ?? 0 }, () => {
      server.off('error', reject)
      resolve()
    })
  })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  return {
    server,
    port,
    decisions,
    async close() {
      for (const socket of Array.from(sockets)) socket.destroy()
      sockets.clear()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    },
  }
}

/**
 * Build the exact bytes a client would send for a login attempt. Kept here so
 * tests and the D1 checker share one encoder.
 */
export function buildLoginAttempt(host: string, port: number, name: string, protocolVersion = 763) {
  return Buffer.concat([buildHandshake(protocolVersion, host, port, 2), buildLoginStart(name)])
}
