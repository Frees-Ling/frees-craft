import { randomBytes, randomUUID } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { createServer as createTcpServer, type Server as TcpServer } from 'node:net'
import { join, resolve } from 'node:path'
import { decodeDescription, encodeDescription } from '../../../upstream/xmcl/packages/multiplayer-core/lib/codec.ts'
import {
  TogetherPeer,
  type TogetherPeerOptions,
} from '../../../upstream/xmcl/packages/multiplayer-core/lib/peer.ts'
import type { MultiplayerLogger } from '../../../upstream/xmcl/packages/multiplayer-core/lib/logger.ts'
import type { LocalLanServer } from '../../../upstream/xmcl/packages/multiplayer-core/lib/localNetwork.ts'
import { authChannelLabel, authProtocol, startInitiatorAuth, startResponderAuth, type AuthResult } from '../../../upstream/xmcl/packages/frees-craft/src/auth.ts'
import {
  loadOrCreateIdentity,
  publicIdentity,
  readIdentity,
  type IdentityFile,
  type PublicIdentity,
} from '../../../upstream/xmcl/packages/frees-craft/src/identity.ts'
import { createProbeLocalNetwork, type ProbeLocalNetwork } from '../../../upstream/xmcl/packages/frees-craft/src/game/localNetwork.ts'
import { createProbePeerConnectionProvider } from '../../../upstream/xmcl/packages/frees-craft/src/game/provider.ts'
import {
  assertLocalHost,
  authorizeHost,
  authorizeLocalGuest,
  authorizePeer,
} from '../../../upstream/xmcl/packages/frees-craft/src/rooms/session.ts'
import { verifyRoomManifest, type SignedRoomManifest } from '../../../upstream/xmcl/packages/frees-craft/src/rooms/room.ts'
import { startLoginGateway, type LoginGateway } from '../../../upstream/xmcl/packages/frees-craft/src/game/gateway.ts'
import { buildLoginAttempt } from '../../../upstream/xmcl/packages/frees-craft/src/game/gateway.ts'

/**
 * D0 two-end connectivity probe.
 *
 * offer  — host side: generates an offer token, waits for an answer token,
 *          authenticates the peer, announces the local game port, and waits
 *          until the client has round-tripped bytes through the TCP bridge.
 * answer — guest side: consumes the offer token, produces an answer token,
 *          authenticates the peer, receives the announced port, connects to
 *          the local proxy, and verifies the echoed payload.
 *
 * Token files simulate the copy/paste channel a user has without any public
 * signaling service. The token format is the same `m1.` token XMCL's manual
 * connection dialog copies, so this path stays compatible with upstream.
 */

const defaultRoomId = 'frees-d0-probe-room'
const defaultPort = 34_631

type Flags = Record<string, string | boolean>
interface Args {
  command: string
  flags: Flags
}

interface ProbeResult {
  role: 'offer' | 'answer'
  roomId: string
  identity: PublicIdentity
  remote: PublicIdentity
  authenticated: true
  metadataOpen: true
  gamePort: number
  bridgeOutboundConnections: number
  selectedCandidate: unknown
  tokenBytes: { local: number; remote: number }
  authorization?: {
    local?: { deviceId: string; gameName: string; role: string; provisional?: boolean }
    remote?: { deviceId: string; gameName: string; role: string; canHost?: boolean }
  }
  elapsedMs: number
  timestamp: string
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (!args.command || args.command === 'help' || args.flags.help) {
    printHelp()
    return
  }
  if (args.command === 'identity') return runIdentity(args)
  if (args.command === 'offer') return runOffer(args)
  if (args.command === 'answer') return runAnswer(args)
  throw new Error(`unknown_command:${args.command}`)
}

function runIdentity(args: Args) {
  const dir = stringFlag(args, 'identity-dir', '.local/identity')
  const identity = loadOrCreateIdentity(dir, {
    gameName: optionalString(args, 'name'),
    displayName: optionalString(args, 'display-name'),
  })
  console.log(JSON.stringify({ path: resolve(dir, 'identity.json'), identity: publicIdentity(identity) }, null, 2))
}

async function runOffer(args: Args) {
  const exchange = prepareExchange(args, 'offer')
  const identity = loadIdentityForRun(args)
  const manifest = loadRoomManifest(args)
  const roomId = manifest ? manifest.roomId : stringFlag(args, 'room', defaultRoomId)
  const localAuthorization = manifest ? assertLocalHost(manifest, identity) : undefined
  const port = portFlag(args, 'port', defaultPort)
  const localTest = booleanFlag(args, 'local-test')
  const timeout = numberFlag(args, 'timeout', 60_000)
  const startedAt = Date.now()
  const logger = createLogger('offer')

  const echoHost = localTest ? '::1' : '127.0.0.1'
  const connectAddress = localTest ? '::1' : '127.0.0.1'
  const echoServer = await startEchoServer(echoHost, port)
  const localNetwork = createProbeLocalNetwork({ bindAddress: '127.0.0.1', connectAddress })
  let gateway: LoginGateway | undefined
  const peer = createPeer({
    identity,
    roomId,
    initiator: true,
    localNetwork,
    icePort: portFlag(args, 'ice-port', 35_565),
    stun: optionalString(args, 'stun'),
    logger,
  })

  try {
    const authChannel = peer.connection.createDataChannel(authChannelLabel, {
      ordered: true,
      protocol: authProtocol,
    })
    logger.emit({
      level: 'info',
      event: 'probe.auth_channel_created',
      data: { label: authChannel.label, protocol: authChannel.protocol, state: authChannel.readyState },
    })
    const auth = startInitiatorAuth(authChannel, identity, roomId)

    let offerToken = ''
    let resolveOffer!: () => void
    const offerWritten = new Promise<void>((resolve) => { resolveOffer = resolve })
    let resolveMetadata!: () => void
    const metadataOpen = new Promise<void>((resolve) => { resolveMetadata = resolve })

    attachCommonCallbacks(peer, {
      logger,
      onState: () => resolveMetadata(),
      onDescription: async (description, type, complete) => {
        if (type === 'offer' && complete && !offerToken) {
          offerToken = await encodeDescription(description)
          writeAtomic(join(exchange, 'offer.m1'), offerToken)
          logger.emit({ level: 'info', event: 'probe.offer_token_written', data: { bytes: offerToken.length } })
          resolveOffer()
        }
      },
    })

    await peer.initiate()
    await withTimeout(offerWritten, timeout, 'offer_token_timeout')
    logger.emit({ level: 'info', event: 'probe.offer_ready', data: { exchange } })

    const answerToken = await waitForFile(join(exchange, 'answer.m1'), timeout, 'answer_token_timeout')
    const answer = await decodeDescription(answerToken.trim())
    await peer.applyRemoteDescription({ type: 'answer', sdp: answer.sdp }, answer.candidates)

    const authResult = await withTimeout(auth, timeout, 'auth_timeout')
    await withTimeout(metadataOpen, timeout, 'metadata_timeout')
    // Only the invite sent by the authenticated responder is used here; a
    // host-local --invite value must never authorize the remote.
    const peerAuthorization = manifest
      ? authorizePeer(manifest, authResult, {
          inviteCode: authResult.remoteInvite ?? undefined,
        })
      : undefined
    const expectedGameName = peerAuthorization?.member.gameName ?? authResult.remote.gameName
    gateway = await startLoginGateway({
      expectedGameName,
      upstreamHost: echoHost,
      upstreamPort: port,
      listenHost: '127.0.0.1',
      listenPort: 0,
      allowStatus: false,
    })
    localNetwork.setConnectOverride('127.0.0.1', gateway.port)
    localNetwork.setAuthorized()
    logger.emit({
      level: 'info',
      event: 'probe.authenticated',
      data: {
        remoteDeviceId: authResult.remote.deviceId,
        remoteGameName: authResult.remote.gameName,
        authorized: Boolean(peerAuthorization),
        provisional: peerAuthorization?.provisional,
        inviteReceived: authResult.remoteInvite !== null && authResult.remoteInvite !== undefined,
        gatewayPort: gateway.port,
        expectedGameName,
      },
    })

    peer.sendLan(port, 'Frees Craft D0 Probe')
    logger.emit({ level: 'info', event: 'probe.lan_announced', data: { port } })

    await waitForFile(join(exchange, 'client.done'), timeout, 'client_roundtrip_timeout')
    await sleep(300)

    const selectedCandidate = await peer.selectedCandidate().catch(() => undefined)
    writeResult(args, exchange, {
      role: 'offer',
      roomId,
      identity: publicIdentity(identity),
      remote: authResult.remote,
      authenticated: true,
      metadataOpen: true,
      gamePort: port,
      bridgeOutboundConnections: localNetwork.outboundConnections,
      selectedCandidate: selectedCandidate ?? null,
      tokenBytes: { local: offerToken.length, remote: answerToken.trim().length },
      authorization: manifest
        ? {
            local: localAuthorization
              ? { deviceId: localAuthorization.deviceId, gameName: localAuthorization.gameName, role: localAuthorization.role }
              : undefined,
            remote: peerAuthorization
              ? {
                  deviceId: peerAuthorization.member.deviceId,
                  gameName: peerAuthorization.member.gameName,
                  role: peerAuthorization.member.role,
                  canHost: peerAuthorization.member.canHost,
                }
              : undefined,
          }
        : undefined,
      elapsedMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    })
  } finally {
    peer.close()
    await gateway?.close()
    await localNetwork.dispose()
    await closeTcpServer(echoServer)
  }
}

async function runAnswer(args: Args) {
  const exchange = prepareExchange(args, 'answer')
  const identity = loadIdentityForRun(args)
  const manifest = loadRoomManifest(args)
  const roomId = manifest ? manifest.roomId : stringFlag(args, 'room', defaultRoomId)
  const inviteCode = optionalString(args, 'invite')
  const localAuthorization = manifest ? authorizeLocalGuest(manifest, identity, inviteCode) : undefined
  const port = portFlag(args, 'port', defaultPort)
  const timeout = numberFlag(args, 'timeout', 60_000)
  const startedAt = Date.now()
  const logger = createLogger('answer')

  const localNetwork = createProbeLocalNetwork({ bindAddress: '127.0.0.1', connectAddress: '127.0.0.1' })
  const peer = createPeer({
    identity,
    roomId,
    initiator: false,
    localNetwork,
    icePort: portFlag(args, 'ice-port', 35_566),
    stun: optionalString(args, 'stun'),
    logger,
  })

  try {
    let resolveAuth!: (result: AuthResult) => void
    let rejectAuth!: (error: unknown) => void
    const authReady = new Promise<AuthResult>((resolve, reject) => {
      resolveAuth = resolve
      rejectAuth = reject
    })
    peer.connection.addEventListener('datachannel', (event) => {
      const channel = (event as unknown as { channel: RTCDataChannel }).channel
      logger.emit({
        level: 'info',
        event: 'probe.datachannel_received',
        data: { label: channel?.label, protocol: channel?.protocol, state: channel?.readyState },
      })
      if (channel?.protocol === authProtocol) {
        startResponderAuth(channel, identity, roomId, { inviteCode }).then(resolveAuth, rejectAuth)
      }
    })
    peer.connection.addEventListener('connectionstatechange', () => {
      if (peer.connection.connectionState === 'failed' || peer.connection.connectionState === 'closed') {
        rejectAuth(new Error(`peer_${peer.connection.connectionState}_before_auth_channel`))
      }
    })

    let answerToken = ''
    let resolveAnswer!: () => void
    const answerWritten = new Promise<void>((resolve) => { resolveAnswer = resolve })
    let resolveMetadata!: () => void
    const metadataOpen = new Promise<void>((resolve) => { resolveMetadata = resolve })
    let resolveLan!: (info: LocalLanServer) => void
    const lanReceived = new Promise<LocalLanServer>((resolve) => { resolveLan = resolve })

    attachCommonCallbacks(peer, {
      logger,
      onState: () => resolveMetadata(),
      onDescription: async (description, type, complete) => {
        if (type === 'answer' && complete && !answerToken) {
          answerToken = await encodeDescription(description)
          writeAtomic(join(exchange, 'answer.m1'), answerToken)
          logger.emit({ level: 'info', event: 'probe.answer_token_written', data: { bytes: answerToken.length } })
          resolveAnswer()
        }
      },
      onLan: (_peer, info) => resolveLan(info),
    })

    const offerToken = await waitForFile(join(exchange, 'offer.m1'), timeout, 'offer_token_timeout')
    const offer = await decodeDescription(offerToken.trim())
    await peer.applyRemoteDescription({ type: 'offer', sdp: offer.sdp }, offer.candidates)
    await withTimeout(answerWritten, timeout, 'answer_token_timeout')
    logger.emit({ level: 'info', event: 'probe.answer_ready', data: { exchange } })

    const authResult = await withTimeout(authReady, timeout, 'auth_timeout')
    await withTimeout(metadataOpen, timeout, 'metadata_timeout')
    const hostAuthorization = manifest ? authorizeHost(manifest, authResult) : undefined
    logger.emit({
      level: 'info',
      event: 'probe.authorized',
      data: {
        hostDeviceId: hostAuthorization?.deviceId,
        hostGameName: hostAuthorization?.gameName,
        hostCanHost: hostAuthorization?.canHost,
      },
    })
    // No proxy listen or bridge connect is allowed before this point.
    localNetwork.setAuthorized()

    const lan = await withTimeout(lanReceived, timeout, 'lan_timeout')
    logger.emit({ level: 'info', event: 'probe.lan_received', data: { port: lan.port, motd: lan.motd } })

    // Send a real Minecraft login-start through the host's login-name gateway.
    // The echo upstream returns the exact bytes, so a mismatch in the gateway
    // parser or a rejected name fails the round trip.
    // The guest's local proxy is OS-assigned; connect to the announced port,
    // not to the remote host's original port.
    const payload = buildLoginAttempt('localhost', lan.port, identity.gameName)
    const echoed = await roundTrip('127.0.0.1', lan.port, payload, 15_000)
    if (!echoed.equals(payload)) {
      throw new Error(`roundtrip_mismatch:got=${echoed.toString('hex')}:want=${payload.toString('hex')}`)
    }
    logger.emit({
      level: 'info',
      event: 'probe.roundtrip_ok',
      data: { bytes: payload.byteLength, port: lan.port },
    })
    writeAtomic(join(exchange, 'client.done'), JSON.stringify({ ok: true, bytes: payload.byteLength }))

    const selectedCandidate = await peer.selectedCandidate().catch(() => undefined)
    writeResult(args, exchange, {
      role: 'answer',
      roomId,
      identity: publicIdentity(identity),
      remote: authResult.remote,
      authenticated: true,
      metadataOpen: true,
      gamePort: port,
      bridgeOutboundConnections: localNetwork.outboundConnections,
      selectedCandidate: selectedCandidate ?? null,
      tokenBytes: { local: answerToken.length, remote: offerToken.trim().length },
      authorization: manifest
        ? {
            local: localAuthorization
              ? {
                  deviceId: localAuthorization.member.deviceId,
                  gameName: localAuthorization.member.gameName,
                  role: localAuthorization.member.role,
                  provisional: localAuthorization.provisional,
                }
              : undefined,
            remote: hostAuthorization
              ? {
                  deviceId: hostAuthorization.deviceId,
                  gameName: hostAuthorization.gameName,
                  role: hostAuthorization.role,
                  canHost: hostAuthorization.canHost,
                }
              : undefined,
          }
        : undefined,
      elapsedMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    })
  } finally {
    peer.close()
    await localNetwork.dispose()
  }
}

function createPeer(options: {
  identity: IdentityFile
  roomId: string
  initiator: boolean
  localNetwork: ProbeLocalNetwork
  icePort: number
  stun?: string
  logger: MultiplayerLogger
}) {
  const { identity, initiator, localNetwork, logger } = options
  const iceServers: RTCIceServer[] = options.stun ? [{ urls: options.stun }] : []
  const peerOptions: TogetherPeerOptions = {
    id: randomUUID(),
    localId: identity.deviceId,
    initiator,
    iceServers,
    localNetwork,
    peerConnectionProvider: createProbePeerConnectionProvider({ icePort: options.icePort }),
    getUserInfo: () => ({
      id: identity.offlineUuid,
      name: identity.gameName,
      avatar: '',
      textures: { SKIN: { url: '' } },
    }),
    getSharedManifest: () => undefined,
    onDescription: () => {},
    onIdentity: () => {},
    onShare: () => {},
    onLan: () => {},
    onState: () => {},
    onPing: () => {},
    onClosed: () => {},
    logger,
  }
  return new TogetherPeer(peerOptions)
}

function attachCommonCallbacks(
  peer: TogetherPeer,
  callbacks: {
    logger: MultiplayerLogger
    onState: () => void
    onDescription: TogetherPeerOptions['onDescription']
    onLan?: TogetherPeerOptions['onLan']
  },
) {
  peer.options.onState = (current) => {
    callbacks.logger.emit({ level: 'info', event: 'probe.metadata_open', data: { session: current.id } })
    callbacks.onState()
  }
  peer.options.onDescription = callbacks.onDescription
  if (callbacks.onLan) peer.options.onLan = callbacks.onLan
  peer.options.onClosed = () => {
    callbacks.logger.emit({ level: 'warn', event: 'probe.peer_closed', data: {} })
  }
  // TogetherPeer captures callbacks in its constructor; these assignments only
  // work because options is the same object instance. Guard in case upstream
  // copies the object instead.
}

async function startEchoServer(host: string, port: number): Promise<TcpServer> {
  const server = createTcpServer((socket) => {
    socket.on('data', (data) => socket.write(data))
  })
  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => reject(error)
    server.once('error', onError)
    server.listen({ host, port }, () => {
      server.off('error', onError)
      resolve()
    })
  })
  return server
}

async function closeTcpServer(server: TcpServer) {
  ;(server as unknown as { closeAllConnections?: () => void }).closeAllConnections?.()
  await new Promise<void>((resolve) => server.close(() => resolve()))
}

async function roundTrip(host: string, port: number, payload: Buffer, timeout: number): Promise<Buffer> {
  const net = await import('node:net')
  return new Promise<Buffer>((resolve, reject) => {
    const socket = net.connect({ host, port })
    const chunks: Buffer[] = []
    let size = 0
    const timer = setTimeout(() => {
      socket.destroy()
      reject(new Error(`roundtrip_timeout:${size}/${payload.length}`))
    }, timeout)
    socket.on('connect', () => socket.write(payload))
    socket.on('data', (data) => {
      chunks.push(data)
      size += data.length
      if (size >= payload.length) {
        clearTimeout(timer)
        socket.end()
        resolve(Buffer.concat(chunks).subarray(0, payload.length))
      }
    })
    socket.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
  })
}

function loadRoomManifest(args: Args): SignedRoomManifest | undefined {
  const path = optionalString(args, 'manifest')
  if (!path) return undefined
  const parsed = JSON.parse(readFileSync(resolve(path), 'utf8')) as SignedRoomManifest
  verifyRoomManifest(parsed)
  return parsed
}

function loadIdentityForRun(args: Args): IdentityFile {
  const dir = stringFlag(args, 'identity-dir', '.local/identity')
  const identity = loadOrCreateIdentity(dir, {
    gameName: optionalString(args, 'name'),
    displayName: optionalString(args, 'display-name'),
  })
  const requested = optionalString(args, 'name')
  if (requested && requested !== identity.gameName) {
    console.error(`warning: game name is fixed to ${identity.gameName}; ignoring --name ${requested}`)
  }
  return identity
}

function prepareExchange(args: Args, role: string) {
  const exchange = resolve(stringFlag(args, 'exchange', `.local/probe-exchange/${role}`))
  mkdirSync(exchange, { recursive: true })
  return exchange
}

function writeResult(args: Args, exchange: string, result: ProbeResult) {
  const target = join(exchange, `${result.role}.result.json`)
  writeAtomic(target, `${JSON.stringify(result, null, 2)}\n`)
  console.log(JSON.stringify({
    ok: true,
    result: target,
    role: result.role,
    remoteGameName: result.remote.gameName,
    remoteDeviceId: result.remote.deviceId,
    selectedCandidate: result.selectedCandidate,
    elapsedMs: result.elapsedMs,
  }))
}

function createLogger(role: string): MultiplayerLogger {
  return {
    emit(event) {
      if (event.level === 'info' && event.event.startsWith('together.ice.local_candidate')) return
      const data = event.data ? ` ${JSON.stringify(event.data)}` : ''
      console.error(`[${role}] ${event.level} ${event.event}${data}`)
    },
  }
}

function writeAtomic(file: string, content: string) {
  const temporary = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
  writeFileSync(temporary, content, { mode: 0o600 })
  renameSync(temporary, file)
}

async function waitForFile(file: string, timeout: number, code: string) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (existsSync(file)) {
      const content = readFileSync(file, 'utf8')
      if (content.trim()) return content
    }
    await sleep(100)
  }
  throw new Error(code)
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

async function withTimeout<T>(promise: Promise<T>, ms: number, code: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(code)), ms)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function parseArgs(argv: string[]): Args {
  const flags: Flags = {}
  let command = ''
  for (let index = 0; index < argv.length; index++) {
    const value = argv[index]
    if (!value.startsWith('--')) {
      if (!command) command = value
      continue
    }
    const withoutPrefix = value.slice(2)
    const equals = withoutPrefix.indexOf('=')
    if (equals >= 0) {
      flags[withoutPrefix.slice(0, equals)] = withoutPrefix.slice(equals + 1)
      continue
    }
    const next = argv[index + 1]
    if (next !== undefined && !next.startsWith('--')) {
      flags[withoutPrefix] = next
      index++
    } else {
      flags[withoutPrefix] = true
    }
  }
  return { command, flags }
}

function stringFlag(args: Args, name: string, fallback: string) {
  const value = args.flags[name]
  return typeof value === 'string' ? value : fallback
}

function optionalString(args: Args, name: string) {
  const value = args.flags[name]
  return typeof value === 'string' ? value : undefined
}

function numberFlag(args: Args, name: string, fallback: number) {
  const value = args.flags[name]
  if (typeof value !== 'string') return fallback
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`invalid_${name}:${value}`)
  }
  return parsed
}

function portFlag(args: Args, name: string, fallback: number) {
  const parsed = numberFlag(args, name, fallback)
  if (parsed > 65_535) throw new Error(`invalid_${name}:${parsed}`)
  return parsed
}

function booleanFlag(args: Args, name: string) {
  return args.flags[name] === true || args.flags[name] === 'true'
}

function printHelp() {
  console.log(`Frees Craft D0 P2P probe

Usage:
  pnpm probe identity [--identity-dir <dir>] [--name <gameName>] [--display-name <name>]
  pnpm probe offer    --exchange <dir> --identity-dir <dir> [options]
  pnpm probe answer   --exchange <dir> --identity-dir <dir> [options]

Options:
  --room <id>        Shared room binding (default: ${defaultRoomId})
  --manifest <file>  Owner-signed room manifest; overrides --room and enables
                     D2 member/invite authorization after device authentication
  --invite <code>    Guest only: FR1 invite code sent over the authenticated
                     frees-auth channel. The host never uses a local invite.
  --port <n>         Minecraft LAN port to bridge (default: ${defaultPort})
  --ice-port <n>     Single UDP mux port, must differ per process (offer 35565, answer 35566)
  --stun <url>       Optional STUN URL, e.g. stun:stun.l.google.com:19302
  --local-test       Run both ends on one machine (host echo binds ::1, guest proxy 127.0.0.1)
  --timeout <ms>     Operation timeout (default: 60000)

Tokens are written to <exchange>/offer.m1 and <exchange>/answer.m1. In a real
invite flow the user copies these tokens by hand; no signaling service is used.
`)
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(JSON.stringify({ ok: false, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }))
    process.exit(1)
  },
)
