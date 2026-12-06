import { connect, type Socket } from 'node:net'
import {
  buildHandshake,
  buildLoginStart,
  framePacket,
  parseDisconnect,
  parseLoginSuccess,
  ProtocolError,
  tryReadPacket,
  type LoginSuccess,
} from './protocol.ts'

/**
 * Headless login client used by the D1 checker.
 *
 * It performs only the unencrypted offline login handshake and stops after
 * Login Success. The test server is configured with compression disabled
 * (`network-compression-threshold=-1`) so the stream stays uncompressed; any
 * Set Compression packet is reported as a configuration error instead of
 * being silently misparsed.
 */
export interface HeadlessLoginOptions {
  host: string
  port: number
  name: string
  protocolVersion?: number
  timeoutMs?: number
}

export async function headlessLogin(options: HeadlessLoginOptions): Promise<LoginSuccess> {
  const protocolVersion = options.protocolVersion ?? 763
  const timeoutMs = options.timeoutMs ?? 10_000
  return new Promise<LoginSuccess>((resolve, reject) => {
    const socket = connect({ host: options.host, port: options.port })
    let buffer: Buffer = Buffer.alloc(0)
    let settled = false
    const finish = (error: Error | undefined, result?: LoginSuccess) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket.destroy()
      if (error) reject(error)
      else resolve(result!)
    }
    const timer = setTimeout(() => finish(new Error('login_timeout')), timeoutMs)

    socket.once('connect', () => {
      socket.write(Buffer.concat([
        buildHandshake(protocolVersion, options.host, options.port, 2),
        buildLoginStart(options.name),
      ]))
    })
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk])
      try {
        while (true) {
          const packet = tryReadPacket(buffer)
          if (!packet) return
          buffer = packet.rest
          if (packet.id === 0x00) {
            let reason = 'login_disconnected'
            try {
              reason = parseDisconnect(packet.body)
            } catch {
              // Keep the generic reason.
            }
            finish(new Error(`login_disconnected:${reason}`))
            return
          }
          if (packet.id === 0x01) {
            finish(new Error('online_mode_encryption_required'))
            return
          }
          if (packet.id === 0x02) {
            const success = parseLoginSuccess(packet.body)
            socket.write(framePacket(0x03, Buffer.alloc(0)))
            finish(undefined, success)
            return
          }
          if (packet.id === 0x03) {
            finish(new Error('server_compression_enabled'))
            return
          }
          if (packet.id === 0x04) {
            // Login plugin request; vanilla offline login should not send one.
            continue
          }
          finish(new Error(`unexpected_login_packet:${packet.id}`))
          return
        }
      } catch (error) {
        finish(error instanceof ProtocolError ? new Error(error.code) : error as Error)
      }
    })
    socket.on('error', (error) => finish(error))
    socket.on('close', () => finish(new Error('login_connection_closed')))
  })
}

export function closeSocket(socket: Socket) {
  socket.destroy()
}
