import { createHash, randomUUID } from 'node:crypto'
import { BlockList, isIP } from 'node:net'
import type { AuthResult } from '../auth'
import { authChannelLabel, authProtocol, startInitiatorAuth, startResponderAuth } from '../auth'
import type { IdentityFile } from '../identity'
import type { SharedFiles } from '../../../multiplayer-core/lib/localNetwork'
import type { TransferWritable } from '../../../multiplayer-core/lib/fileTransfer'
import type { InstanceManifest } from '@xmcl/runtime-api'
import type { LocalNetwork } from '../../../multiplayer-core/lib/localNetwork'
import type { PeerConnectionProvider } from '../../../multiplayer-core/lib/peerConnection'
import { decodeDescription, encodeDescription } from '../../../multiplayer-core/lib/codec'
import { TogetherPeer, type TogetherPeerOptions } from '../../../multiplayer-core/lib/peer'
import type { MultiplayerLogger } from '../../../multiplayer-core/lib/logger'
import { createProbePeerConnectionProvider } from './provider'

export interface ManualPeerOptions {
  identity: IdentityFile
  roomId: string
  initiator: boolean
  localNetwork: LocalNetwork
  icePort?: number
  /** Single STUN URL kept for compatibility. */
  stun?: string
  /** Full ICE server list (STUN and TURN); takes precedence over `stun`. */
  iceServers?: Array<{ urls: string | string[]; username?: string; credential?: string }>
  inviteCode?: string
  /** Guest-side check that the authenticated initiator is an authorized host. */
  authorizeHost?: (remote: { deviceId: string; publicKey: string; gameName: string }) => boolean
  peerConnectionProvider?: PeerConnectionProvider
  logger?: MultiplayerLogger
  /** Signed pack/instance manifest advertised to the remote device. */
  getSharedManifest?: () => InstanceManifest | undefined
  /** Access to the files listed in the shared manifest. */
  sharedFiles?: SharedFiles
  /** Called when the remote advertises a LAN server and the proxy is ready. */
  onClosed?: () => void
  onLan?: (info: { port: number; motd: string }) => void
}

export interface ManualPeer {
  readonly peer: TogetherPeer
  readonly localToken: Promise<string>
  readonly auth: Promise<AuthResult>
  readonly metadata: Promise<void>
  start(): Promise<void>
  applyRemote(type: 'offer' | 'answer', token: string): Promise<void>
  share(manifest: InstanceManifest): void
  fetchShare(maxBytes?: number): Promise<InstanceManifest | undefined>
  downloadShared(path: string, destination: TransferWritable): Promise<void>
  /** Advertise a local TCP port to the remote, which opens a local proxy. */
  sendLan(port: number, motd?: string): void
  /** Resolves with the local proxy port once the remote advertises its server. */
  readonly proxyPort: Promise<number>
  close(): void
}

/**
 * Manual SDP peer with the Frees Craft device-auth channel.
 *
 * The caller exchanges the returned token out of band (copy/paste), applies
 * the remote token, then authorizes the authenticated identity against the
 * signed room manifest. No signaling service is involved.
 */
export function createManualPeer(options: ManualPeerOptions): ManualPeer {
  const logger = options.logger ?? noopLogger
  let closed = false
  let started: Promise<void> | undefined
  let remoteApplied: { type: 'offer' | 'answer'; digest: string } | undefined
  let remoteQueue = Promise.resolve()
  let resolveToken!: (token: string) => void
  let rejectToken!: (error: unknown) => void
  const localToken = new Promise<string>((resolve, reject) => {
    resolveToken = resolve
    rejectToken = reject
  })
  let tokenSettled = false
  let resolveMetadata!: () => void
  const metadata = new Promise<void>((resolve) => { resolveMetadata = resolve })
  let resolveAuth!: (result: AuthResult) => void
  let rejectAuth!: (error: unknown) => void
  const auth = new Promise<AuthResult>((resolve, reject) => {
    resolveAuth = resolve
    rejectAuth = reject
  })
  let authSettled = false
  const proxy = Promise.withResolvers<number>()
  proxy.promise.catch(() => {})

  const peerOptions: TogetherPeerOptions = {
    id: randomUUID(),
    localId: options.identity.deviceId,
    initiator: options.initiator,
    iceServers: options.iceServers ?? (options.stun ? [{ urls: options.stun }] : []),
    localNetwork: options.localNetwork,
    peerConnectionProvider: options.peerConnectionProvider ?? createProbePeerConnectionProvider({ icePort: options.icePort }),
    sharedFiles: options.sharedFiles,
    getUserInfo: () => ({
      id: options.identity.offlineUuid,
      name: options.identity.gameName,
      avatar: '',
      textures: { SKIN: { url: '' } },
    }),
    getSharedManifest: () => options.getSharedManifest?.(),
    onDescription: (description, type, complete) => {
      if (!complete || tokenSettled) return
      tokenSettled = true
      void encodeDescription(description).then(resolveToken, rejectToken)
    },
    onIdentity: () => {},
    onShare: () => {},
    onLan: (_peer, info) => {
      if (closed) return
      if (Number.isSafeInteger(info?.port) && info.port > 0 && info.port < 65536) {
        proxy.resolve(info.port)
      }
      options.onLan?.(info)
    },
    onState: (current) => {
      if (current.isMetadataOpen) resolveMetadata()
    },
    onPing: () => {},
    onClosed: () => {
      closed = true
      proxy.reject(new Error('session_closed'))
      if (!tokenSettled) {
        tokenSettled = true
        rejectToken(new Error('session_closed_before_token'))
      }
      if (!authSettled) {
        authSettled = true
        rejectAuth(new Error('session_closed_before_auth'))
      }
      options.onClosed?.()
    },
    logger,
  }
  const peer = new TogetherPeer(peerOptions)
  // Callers may close a session before consuming these promises. Keep the
  // rejection observable to awaiters but prevent an unhandled rejection.
  void auth.catch(() => {})
  void localToken.catch(() => {})

  if (options.initiator) {
    const channel = peer.connection.createDataChannel(authChannelLabel, {
      ordered: true,
      protocol: authProtocol,
    })
    const pending = startInitiatorAuth(channel, options.identity, options.roomId)
    pending.then((result) => {
      authSettled = true
      resolveAuth(result)
    }, (error) => {
      authSettled = true
      rejectAuth(error)
    })
  } else {
    peer.connection.addEventListener('datachannel', (event) => {
      const channel = (event as unknown as { channel: RTCDataChannel }).channel
      if (channel?.protocol !== authProtocol) return
      const pending = startResponderAuth(channel, options.identity, options.roomId, {
        inviteCode: options.inviteCode,
        authorizeRemote: options.authorizeHost,
      })
      pending.then((result) => {
        authSettled = true
        resolveAuth(result)
      }, (error) => {
        authSettled = true
        rejectAuth(error)
      })
    })
    peer.connection.addEventListener('connectionstatechange', () => {
      if (peer.connection.connectionState === 'failed' || peer.connection.connectionState === 'closed') {
        if (!authSettled) {
          authSettled = true
          rejectAuth(new Error('session_connection_failed'))
        }
      }
    })
  }

  return {
    peer,
    localToken,
    auth,
    metadata,
    async start() {
      if (closed) throw new Error('session_closed')
      if (!started) started = options.initiator ? peer.initiate() : Promise.resolve()
      await started
    },
    async applyRemote(type, token) {
      const operation = remoteQueue.then(async () => {
        if (closed) throw new Error('session_closed')
        const description = await decodeDescriptionBounded(token.trim())
        if ((type === 'answer') !== options.initiator) throw new Error('session_description_role_invalid')
        if (closed) throw new Error('session_closed')
        const digest = createHash('sha256').update(JSON.stringify(description)).digest('hex')
        if (remoteApplied) {
          if (remoteApplied.type === type && remoteApplied.digest === digest) return
          throw new Error('session_description_conflict')
        }
        if (type === 'answer' && peer.connection.signalingState !== 'have-local-offer') throw new Error('session_answer_state_invalid')
        if (type === 'offer' && peer.connection.signalingState !== 'stable') throw new Error('session_offer_state_invalid')
        await peer.applyRemoteDescription({ type, sdp: description.sdp }, description.candidates)
        if (closed) throw new Error('session_closed')
        remoteApplied = { type, digest }
      })
      remoteQueue = operation.catch(() => {})
      await operation
    },
    share(manifest) {
      peer.sendShare(manifest, 1)
    },
    async fetchShare(maxBytes = 8 * 1024 * 1024) {
      const chunks: Uint8Array[] = []
      let total = 0
      let tooLarge = false
      const sink: TransferWritable = {
        write(data) {
          const bytes = new Uint8Array(data)
          total += bytes.byteLength
          if (total > maxBytes) {
            tooLarge = true
            throw new Error('shared_manifest_too_large')
          }
          chunks.push(bytes.slice())
          return true
        },
        end() {},
        destroy() {},
        onDrain() {},
      }
      try {
        await peer.download('/sharing', sink)
      } catch (error) {
        if (tooLarge) throw new Error('shared_manifest_too_large')
        if (String((error as Error)?.message).includes('multiplayer_file_not_found')) return undefined
        throw error
      }
      if (!chunks.length) return undefined
      const merged = new Uint8Array(total)
      let offset = 0
      for (const chunk of chunks) {
        merged.set(chunk, offset)
        offset += chunk.byteLength
      }
      return JSON.parse(new TextDecoder().decode(merged)) as InstanceManifest
    },
    async downloadShared(path, destination) {
      await peer.download(`/sharing/${path.replace(/^\/+/, '')}`, destination)
    },
    sendLan(port, motd) {
      peer.sendLan(port, motd)
    },
    get proxyPort() {
      return proxy.promise
    },
    close() {
      if (closed) return
      closed = true
      proxy.reject(new Error('session_closed'))
      peer.close()
    },
  }
}

const noopLogger: MultiplayerLogger = { emit() {} }

const maxTokenChars = 256 * 1024
const maxDecodedBytes = 2 * 1024 * 1024
const maxSdpChars = 256 * 1024
const maxCandidates = 64
const maxCandidateChars = 1024

async function decodeDescriptionBounded(token: string) {
  if (token.length === 0 || token.length > maxTokenChars) throw new Error('session_token_too_large')
  if (!token.startsWith('m1.')) throw new Error('session_token_incompatible')
  let compressed: Buffer
  try {
    compressed = Buffer.from(token.slice(3), 'base64')
  } catch {
    throw new Error('session_token_invalid')
  }
  const decoder = new DecompressionStream('gzip')
  const writer = decoder.writable.getWriter()
  const reader = decoder.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  const writerDone = writer.write(Uint8Array.from(compressed)).then(() => writer.close())
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxDecodedBytes) {
        await reader.cancel().catch(() => {})
        throw new Error('session_token_decompressed_too_large')
      }
      chunks.push(value)
    }
    await writerDone
  } catch (error) {
    await writerDone.catch(() => {})
    throw error instanceof Error ? error : new Error('session_token_invalid')
  }
  let decoded: unknown
  try {
    decoded = JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)))
  } catch {
    throw new Error('session_token_invalid')
  }
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) throw new Error('session_token_invalid')
  const record = decoded as Record<string, unknown>
  if (typeof record.id !== 'string' || typeof record.session !== 'string' || typeof record.sdp !== 'string') {
    throw new Error('session_token_invalid')
  }
  if (record.sdp.length > maxSdpChars || !record.sdp.startsWith('v=0') || record.sdp.includes('a=candidate:')) {
    throw new Error('session_sdp_invalid')
  }
  if (!/a=ice-ufrag:[A-Za-z0-9+/]{4,256}/.test(record.sdp) || !/a=ice-pwd:[A-Za-z0-9+/]{8,256}/.test(record.sdp)) {
    throw new Error('session_sdp_invalid')
  }
  if (!Array.isArray(record.candidates) || record.candidates.length > maxCandidates) {
    throw new Error('session_candidates_invalid')
  }
  const candidates = record.candidates.map((candidate) => {
    if (!candidate || typeof candidate !== 'object') throw new Error('session_candidate_invalid')
    const entry = candidate as Record<string, unknown>
    if (typeof entry.candidate !== 'string' || entry.candidate.length > maxCandidateChars) throw new Error('session_candidate_invalid')
    if (typeof entry.mid !== 'string' || entry.mid.length > 16) throw new Error('session_candidate_invalid')
    assertSafeIceCandidate(entry.candidate)
    return { candidate: entry.candidate, mid: entry.mid }
  })
  return {
    id: record.id,
    session: record.session,
    sdp: record.sdp,
    candidates,
  }
}

function assertSafeIceCandidate(candidate: string) {
  const normalized = candidate.startsWith('a=') ? candidate.slice(2) : candidate
  const fields = normalized.split(/\s+/)
  if (fields.length < 8 || !fields[0].startsWith('candidate:') || fields[6] !== 'typ') {
    throw new Error('session_candidate_invalid')
  }
  const address = fields[4]
  const port = Number(fields[5])
  const family = isIP(address)
  if (!family || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('session_candidate_invalid')
  if (forbiddenAddresses.check(address, family === 4 ? 'ipv4' : 'ipv6')) {
    throw new Error('session_candidate_address_forbidden')
  }
}

// Canonical CIDR checks; BlockList normalizes IPv4-mapped IPv6 forms so literal
// prefix matching cannot be bypassed with hex/expanded notation.
const forbiddenAddresses = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['224.0.0.0', 4],
  ['255.255.255.255', 32],
] as const) {
  forbiddenAddresses.addSubnet(network, prefix, 'ipv4')
}
for (const [network, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fe80::', 10],
  ['ff00::', 8],
  ['::ffff:127.0.0.0', 104],
  ['::ffff:0.0.0.0', 104],
] as const) {
  forbiddenAddresses.addSubnet(network, prefix, 'ipv6')
}
