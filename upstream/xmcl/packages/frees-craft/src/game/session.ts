import { randomUUID } from 'node:crypto'
import type { AuthResult } from '../auth'
import { authChannelLabel, authProtocol, startInitiatorAuth, startResponderAuth } from '../auth'
import type { IdentityFile } from '../identity'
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
  icePort: number
  stun?: string
  inviteCode?: string
  peerConnectionProvider?: PeerConnectionProvider
  logger?: MultiplayerLogger
}

export interface ManualPeer {
  readonly peer: TogetherPeer
  readonly localToken: Promise<string>
  readonly auth: Promise<AuthResult>
  readonly metadata: Promise<void>
  start(): Promise<void>
  applyRemote(type: 'offer' | 'answer', token: string): Promise<void>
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

  const peerOptions: TogetherPeerOptions = {
    id: randomUUID(),
    localId: options.identity.deviceId,
    initiator: options.initiator,
    iceServers: options.stun ? [{ urls: options.stun }] : [],
    localNetwork: options.localNetwork,
    peerConnectionProvider: options.peerConnectionProvider ?? createProbePeerConnectionProvider({ icePort: options.icePort }),
    getUserInfo: () => ({
      id: options.identity.offlineUuid,
      name: options.identity.gameName,
      avatar: '',
      textures: { SKIN: { url: '' } },
    }),
    getSharedManifest: () => undefined,
    onDescription: (description, type, complete) => {
      if (!complete || tokenSettled) return
      tokenSettled = true
      void encodeDescription(description).then(resolveToken, rejectToken)
    },
    onIdentity: () => {},
    onShare: () => {},
    onLan: () => {},
    onState: (current) => {
      if (current.isMetadataOpen) resolveMetadata()
    },
    onPing: () => {},
    onClosed: () => {
      if (!tokenSettled) {
        tokenSettled = true
        rejectToken(new Error('session_closed_before_token'))
      }
      if (!authSettled) {
        authSettled = true
        rejectAuth(new Error('session_closed_before_auth'))
      }
    },
    logger,
  }
  const peer = new TogetherPeer(peerOptions)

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
      if (options.initiator) await peer.initiate()
    },
    async applyRemote(type, token) {
      const description = await decodeDescription(token.trim())
      await peer.applyRemoteDescription({ type, sdp: description.sdp }, description.candidates)
    },
    close() {
      peer.close()
    },
  }
}

const noopLogger: MultiplayerLogger = { emit() {} }
