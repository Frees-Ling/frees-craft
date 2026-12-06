/**
 * Minimal Minecraft Java protocol framing for the login-name gateway.
 *
 * Only the unencrypted, pre-play packets needed to bind a TCP stream to a
 * game name are parsed: handshake (0x00) and login start (0x00). This is
 * deliberately not a general protocol implementation; the real client and
 * server do the rest of the work.
 *
 * Reference: Minecraft Java protocol 1.20.1 (763), pre-1.20.2 login state.
 */

export const maxFrameBytes = 2 * 1024 * 1024
export const maxLoginBufferBytes = 64 * 1024

export interface VarIntResult {
  value: number
  bytes: number
}

export function readVarInt(buffer: Buffer, offset = 0): VarIntResult | undefined {
  let value = 0
  let bytes = 0
  for (let index = 0; index < 5; index++) {
    const position = offset + index
    if (position >= buffer.length) return undefined
    const byte = buffer[position]
    value |= (byte & 0x7f) << (7 * index)
    bytes++
    if ((byte & 0x80) === 0) return { value: value >>> 0, bytes }
  }
  return undefined
}

export function writeVarInt(value: number): Buffer {
  const bytes: number[] = []
  let current = value >>> 0
  do {
    let byte = current & 0x7f
    current >>>= 7
    if (current !== 0) byte |= 0x80
    bytes.push(byte)
  } while (current !== 0)
  return Buffer.from(bytes)
}

export function writeString(value: string) {
  const data = Buffer.from(value, 'utf8')
  return Buffer.concat([writeVarInt(data.length), data])
}

export interface PacketFrame {
  /** Raw frame including the outer VarInt length. */
  frame: Buffer
  /** Packet id. */
  id: number
  /** Packet body after the packet id. */
  body: Buffer
  /** Remaining unread bytes. */
  rest: Buffer
}

export class ProtocolError extends Error {
  constructor(readonly code: string) {
    super(code)
    this.name = 'ProtocolError'
  }
}

export function tryReadPacket(buffer: Buffer): PacketFrame | undefined {
  const length = readVarInt(buffer, 0)
  if (!length) return undefined
  if (length.value <= 0) throw new ProtocolError('packet_empty')
  if (length.value > maxFrameBytes) throw new ProtocolError('packet_too_large')
  const end = length.bytes + length.value
  if (buffer.length < end) return undefined
  const frame = buffer.subarray(0, end)
  const inner = buffer.subarray(length.bytes, end)
  const packetId = readVarInt(inner, 0)
  if (!packetId) throw new ProtocolError('packet_id_missing')
  return {
    frame,
    id: packetId.value,
    body: inner.subarray(packetId.bytes),
    rest: buffer.subarray(end),
  }
}

export interface Handshake {
  protocolVersion: number
  serverAddress: string
  serverPort: number
  nextState: number
}

export function parseHandshake(body: Buffer): Handshake {
  const protocolVersion = readVarInt(body, 0)
  if (!protocolVersion) throw new ProtocolError('handshake_protocol_missing')
  const address = readString(body, protocolVersion.bytes, 255)
  const portOffset = protocolVersion.bytes + address.bytes
  if (body.length < portOffset + 2) throw new ProtocolError('handshake_port_missing')
  const serverPort = body.readUInt16BE(portOffset)
  const nextState = readVarInt(body, portOffset + 2)
  if (!nextState) throw new ProtocolError('handshake_next_state_missing')
  return {
    protocolVersion: protocolVersion.value,
    serverAddress: address.value,
    serverPort,
    nextState: nextState.value,
  }
}

export interface LoginStart {
  name: string
}

export function parseLoginStart(body: Buffer): LoginStart {
  const name = readString(body, 0, 16)
  if (!/^[A-Za-z0-9_]{1,16}$/.test(name.value)) throw new ProtocolError('login_name_invalid')
  return { name: name.value }
}

export function readString(buffer: Buffer, offset: number, maxChars: number) {
  const length = readVarInt(buffer, offset)
  if (!length) throw new ProtocolError('string_length_missing')
  if (length.value > maxChars * 4) throw new ProtocolError('string_too_long')
  const start = offset + length.bytes
  const end = start + length.value
  if (buffer.length < end) throw new ProtocolError('string_truncated')
  const value = buffer.subarray(start, end).toString('utf8')
  if (value.length > maxChars) throw new ProtocolError('string_too_long')
  return { value, bytes: length.bytes + length.value }
}

export function buildHandshake(protocolVersion: number, host: string, port: number, nextState: number) {
  const body = Buffer.concat([
    writeVarInt(protocolVersion),
    writeString(host),
    Buffer.from([(port >> 8) & 0xff, port & 0xff]),
    writeVarInt(nextState),
  ])
  return framePacket(0x00, body)
}

export function buildLoginStart(name: string) {
  // Protocol 761-763 Login Start: Name, Has UUID (false), optional UUID.
  // Sending `false` makes an offline server derive the UUID from the name.
  return framePacket(0x00, Buffer.concat([writeString(name), Buffer.from([0x00])]))
}

export function framePacket(id: number, body: Buffer) {
  const inner = Buffer.concat([writeVarInt(id), body])
  return Buffer.concat([writeVarInt(inner.length), inner])
}

export interface LoginSuccess {
  uuid: string
  name: string
}

/** Parse a login-state Login Success (0x02) body. */
export function parseLoginSuccess(body: Buffer): LoginSuccess {
  if (body.length < 16) throw new ProtocolError('login_success_truncated')
  const hex = body.subarray(0, 16).toString('hex')
  const uuid = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  const name = readString(body, 16, 16)
  return { uuid, name: name.value }
}

/** Parse a login-state Disconnect (0x00) JSON reason. */
export function parseDisconnect(body: Buffer): string {
  const reason = readString(body, 0, 32767)
  try {
    const parsed = JSON.parse(reason.value) as { text?: string }
    return parsed.text ?? reason.value
  } catch {
    return reason.value
  }
}
