import { randomBytes } from 'node:crypto'
import {
  deviceIdFor,
  gameNamePattern,
  offlineUuidFor,
  signWithIdentity,
  verifyWithPublicKey,
  type IdentityFile,
  type PublicIdentity,
} from './identity'

/**
 * Device-key admission handshake for the D0 probe.
 *
 * The handshake runs on its own reliable data channel after ICE is connected
 * and before any Minecraft traffic is allowed. Both sides prove possession of
 * the Ed25519 key behind the public key they present. The signed transcript is
 * bound to the room id and both device ids, so a captured proof cannot be
 * replayed on another connection.
 *
 * Note: this proves the device key, not the Minecraft game name. Binding a
 * game name to a key is the room manifest's job (D2); the probe only surfaces
 * the claimed name after both keys are verified.
 */

export const authDomain = 'frees-auth-v1'
export const authProtocol = 'frees-auth'
export const authChannelLabel = 'frees-auth'
export const authTimeoutMs = 20_000
const maxMessageBytes = 128 * 1024

type DeviceInfo = {
  deviceId: string
  gameName: string
  displayName: string
  offlineUuid: string
  publicKey: string
}

type HelloMessage = {
  t: 'hello'
  v: 1
  roomId: string
  device: DeviceInfo
  nonce: string
}

type ChallengeMessage = {
  t: 'challenge'
  v: 1
  roomId: string
  device: DeviceInfo
  nonce: string
  proof: string
}

type ProofMessage = {
  t: 'proof'
  v: 1
  proof: string
}

type OkMessage = {
  t: 'ok'
  v: 1
  deviceId: string
}

type JoinMessage = {
  t: 'join'
  v: 1
  /** Owner-signed invite the responder is redeeming, or null for a listed member. */
  invite: string | null
}

export interface AuthResult {
  roomId: string
  remote: PublicIdentity
  initiatorId: string
  responderId: string
  /**
   * Present on the initiator side: the invite code actually sent by the
   * authenticated responder after AUTH_OK. The host must authorize with this
   * value, never with a locally supplied invite.
   */
  remoteInvite?: string | null
}

export class AuthError extends Error {
  constructor(readonly code: string) {
    super(code)
    this.name = 'AuthError'
  }
}

export function startInitiatorAuth(
  channel: RTCDataChannel,
  local: IdentityFile,
  roomId: string,
  options: { expectJoin?: boolean } = {},
): Promise<AuthResult> {
  const nonceA = nonce()
  return withTimeout(new Promise<AuthResult>((resolve, reject) => {
    let settled = false
    const fail = (error: unknown) => {
      if (settled) return
      settled = true
      safeClose(channel)
      reject(error instanceof Error ? error : new AuthError(String(error)))
    }
    const succeed = (result: AuthResult) => {
      if (settled) return
      settled = true
      resolve(result)
    }

    let responder: DeviceInfo | undefined
    let okReceived = false

    channel.onopen = () => {
      send(channel, {
        t: 'hello',
        v: 1,
        roomId,
        device: toDeviceInfo(local),
        nonce: nonceA,
      } satisfies HelloMessage)(fail)
    }
    channel.onerror = () => fail(new AuthError('auth_channel_error'))
    channel.onclose = () => fail(new AuthError('auth_channel_closed'))

    channel.onmessage = ({ data }) => {
      let message: unknown
      try {
        message = parseMessage(data)
      } catch (error) {
        fail(error)
        return
      }
      const record = message as Record<string, unknown>
      if (record.t === 'challenge') {
        try {
          const challenge = validateChallenge(record, roomId, nonceA)
          const payload = transcript(roomId, local.deviceId, challenge.device.deviceId, nonceA, challenge.nonce)
          if (!verifyWithPublicKey(challenge.device.publicKey, payload, challenge.proof)) {
            throw new AuthError('auth_responder_proof_invalid')
          }
          responder = challenge.device
          const proof = signWithIdentity(local, payload)
          send(channel, { t: 'proof', v: 1, proof } satisfies ProofMessage)(fail)
        } catch (error) {
          fail(error)
        }
        return
      }
      if (record.t === 'ok') {
        try {
          const ok = validateOk(record)
          if (!responder) throw new AuthError('auth_unexpected_ok')
          if (ok.deviceId !== responder.deviceId) throw new AuthError('auth_ok_device_mismatch')
          okReceived = true
          if (options.expectJoin === false) {
            succeed({
              roomId,
              remote: responder,
              initiatorId: local.deviceId,
              responderId: responder.deviceId,
              remoteInvite: null,
            })
          }
        } catch (error) {
          fail(error)
        }
        return
      }
      if (record.t === 'join') {
        try {
          if (!okReceived || !responder) throw new AuthError('auth_join_before_ok')
          const remoteInvite = validateJoin(record)
          succeed({
            roomId,
            remote: responder,
            initiatorId: local.deviceId,
            responderId: responder.deviceId,
            remoteInvite,
          })
        } catch (error) {
          fail(error)
        }
        return
      }
      fail(new AuthError('auth_unexpected_message'))
    }
  }), authTimeoutMs, 'auth_initiator_timeout')
}

export function startResponderAuth(
  channel: RTCDataChannel,
  local: IdentityFile,
  roomId: string,
  options: {
    inviteCode?: string
    /** Must confirm the initiator is a signed, non-revoked canHost member. */
    authorizeRemote?: (remote: PublicIdentity) => boolean
  } = {},
): Promise<AuthResult> {
  return withTimeout(new Promise<AuthResult>((resolve, reject) => {
    let settled = false
    let challenge: ChallengeMessage | undefined
    let hello: HelloMessage | undefined
    const fail = (error: unknown) => {
      if (settled) return
      settled = true
      safeClose(channel)
      reject(error instanceof Error ? error : new AuthError(String(error)))
    }
    const succeed = (result: AuthResult) => {
      if (settled) return
      settled = true
      resolve(result)
    }

    channel.onerror = () => fail(new AuthError('auth_channel_error'))
    channel.onclose = () => fail(new AuthError('auth_channel_closed'))

    channel.onmessage = ({ data }) => {
      let message: unknown
      try {
        message = parseMessage(data)
      } catch (error) {
        fail(error)
        return
      }
      const record = message as Record<string, unknown>
      if (record.t === 'hello') {
        try {
          hello = validateHello(record, roomId)
          const nonceB = nonce()
          const payload = transcript(roomId, hello.device.deviceId, local.deviceId, hello.nonce, nonceB)
          challenge = {
            t: 'challenge',
            v: 1,
            roomId,
            device: toDeviceInfo(local),
            nonce: nonceB,
            proof: signWithIdentity(local, payload),
          }
          send(channel, challenge)(fail)
        } catch (error) {
          fail(error)
        }
        return
      }
      if (record.t === 'proof') {
        try {
          if (!hello || !challenge) throw new AuthError('auth_proof_before_hello')
          const proof = validateProof(record)
          const payload = transcript(
            roomId,
            hello.device.deviceId,
            local.deviceId,
            hello.nonce,
            challenge.nonce,
          )
          if (!verifyWithPublicKey(hello.device.publicKey, payload, proof)) {
            throw new AuthError('auth_initiator_proof_invalid')
          }
          // Never release the bearer invite to an unverified host. The caller
          // checks the signed manifest before the secret leaves this device.
          if (options.authorizeRemote && !options.authorizeRemote(hello.device)) {
            throw new AuthError('auth_remote_not_authorized')
          }
          send(channel, { t: 'ok', v: 1, deviceId: local.deviceId } satisfies OkMessage)(fail)
          // The invite is sent by this authenticated device, not by the host.
          send(channel, {
            t: 'join',
            v: 1,
            invite: options.inviteCode ?? null,
          } satisfies JoinMessage)(fail)
          succeed({
            roomId,
            remote: hello.device,
            initiatorId: hello.device.deviceId,
            responderId: local.deviceId,
          })
        } catch (error) {
          fail(error)
        }
        return
      }
      fail(new AuthError('auth_unexpected_message'))
    }
  }), authTimeoutMs, 'auth_responder_timeout')
}

function transcript(roomId: string, initiatorId: string, responderId: string, nonceA: string, nonceB: string) {
  return [authDomain, roomId, initiatorId, responderId, nonceA, nonceB].join('\n')
}

function nonce() {
  return randomBytes(32).toString('base64url')
}

function toDeviceInfo(identity: IdentityFile): DeviceInfo {
  return {
    deviceId: identity.deviceId,
    gameName: identity.gameName,
    displayName: identity.displayName,
    offlineUuid: identity.offlineUuid,
    publicKey: identity.publicKey,
  }
}

function parseMessage(data: unknown): unknown {
  if (typeof data !== 'string') throw new AuthError('auth_binary_message')
  if (Buffer.byteLength(data, 'utf8') > maxMessageBytes) throw new AuthError('auth_message_too_large')
  try {
    return JSON.parse(data)
  } catch {
    throw new AuthError('auth_message_invalid_json')
  }
}

function validateHello(message: Record<string, unknown>, roomId: string): HelloMessage {
  if (message.t !== 'hello' || message.v !== 1) throw new AuthError('auth_bad_hello')
  if (message.roomId !== roomId) throw new AuthError('auth_room_mismatch')
  const device = validateDevice(message.device)
  const nonceA = validateNonce(message.nonce)
  return { t: 'hello', v: 1, roomId, device, nonce: nonceA }
}

function validateChallenge(message: Record<string, unknown>, roomId: string, nonceA: string): ChallengeMessage {
  if (message.t !== 'challenge' || message.v !== 1) throw new AuthError('auth_bad_challenge')
  if (message.roomId !== roomId) throw new AuthError('auth_room_mismatch')
  const device = validateDevice(message.device)
  const nonceB = validateNonce(message.nonce)
  const proof = validateSignature(message.proof)
  // Guard against a responder that echoes the initiator nonce as its own.
  if (nonceB === nonceA) throw new AuthError('auth_nonce_reuse')
  return { t: 'challenge', v: 1, roomId, device, nonce: nonceB, proof }
}

function validateProof(message: Record<string, unknown>) {
  if (message.t !== 'proof' || message.v !== 1) throw new AuthError('auth_bad_proof')
  return validateSignature(message.proof)
}

function validateJoin(message: Record<string, unknown>): string | null {
  if (message.t !== 'join' || message.v !== 1) throw new AuthError('auth_bad_join')
  if (message.invite === null) return null
  if (typeof message.invite !== 'string' || message.invite.length === 0 || message.invite.length > 131072) {
    throw new AuthError('auth_bad_invite')
  }
  return message.invite
}

function validateOk(message: Record<string, unknown>): OkMessage {
  if (message.t !== 'ok' || message.v !== 1) throw new AuthError('auth_bad_ok')
  if (typeof message.deviceId !== 'string' || message.deviceId.length !== 64) {
    throw new AuthError('auth_bad_ok_device')
  }
  return { t: 'ok', v: 1, deviceId: message.deviceId }
}

function validateDevice(value: unknown): DeviceInfo {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AuthError('auth_bad_device')
  const device = value as Record<string, unknown>
  if (typeof device.deviceId !== 'string' || !/^[a-f0-9]{64}$/.test(device.deviceId)) {
    throw new AuthError('auth_bad_device_id')
  }
  if (typeof device.publicKey !== 'string' || device.publicKey.length === 0 || device.publicKey.length > 512) {
    throw new AuthError('auth_bad_public_key')
  }
  if (device.deviceId !== deviceIdFor(device.publicKey)) throw new AuthError('auth_device_id_mismatch')
  if (typeof device.gameName !== 'string' || !gameNamePattern.test(device.gameName)) {
    throw new AuthError('auth_bad_game_name')
  }
  if (typeof device.displayName !== 'string' || device.displayName.length === 0 || device.displayName.length > 64) {
    throw new AuthError('auth_bad_display_name')
  }
  if (typeof device.offlineUuid !== 'string' || device.offlineUuid !== offlineUuidFor(device.gameName)) {
    throw new AuthError('auth_bad_offline_uuid')
  }
  return {
    deviceId: device.deviceId,
    gameName: device.gameName,
    displayName: device.displayName,
    offlineUuid: device.offlineUuid,
    publicKey: device.publicKey,
  }
}

function validateNonce(value: unknown) {
  if (typeof value !== 'string' || value.length < 16 || value.length > 64) {
    throw new AuthError('auth_bad_nonce')
  }
  return value
}

function validateSignature(value: unknown) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 128) {
    throw new AuthError('auth_bad_signature')
  }
  return value
}

function send(channel: RTCDataChannel, message: unknown) {
  return (onError: (error: unknown) => void) => {
    try {
      channel.send(JSON.stringify(message))
    } catch (error) {
      onError(error)
    }
  }
}

function safeClose(channel: RTCDataChannel) {
  try {
    channel.close()
  } catch {
    // Ignore close races.
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number, code: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new AuthError(code)), ms)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}
