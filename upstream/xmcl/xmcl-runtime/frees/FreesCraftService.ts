import { installPackTransaction, assertNoPendingPackTransaction, assertRoomPackReady, withPackLaunchGuard } from './packTransaction'
import { resolveMarketPlan } from './marketPlan'
import {
  FreesCraftService as IFreesCraftService,
  FreesCraftServiceKey,
  FreesCraftState,
  type FreesCraftCreateInviteInput,
  type FreesCraftCreateRoomInput,
  type FreesCraftIdentity,
  type FreesCraftInviteSummary,
  type FreesCraftJoinResult,
  type FreesCraftMember,
  type FreesCraftModHit,
  type FreesCraftExportModpackOptions,
  type FreesCraftExportModpackResult,
  type FreesCraftStorageUsage,
  type FreesCraftStorageCategory,
  type FreesCraftStorageCleanupResult,
  type FreesCraftLauncherPreview,
  type FreesCraftIceConfig,
  type FreesCraftSetIceConfigInput,
  type FreesCraftSessionDiagnostics,
  MarketType,
  type FreesCraftPackDiff,
  type FreesCraftPackPublishResult,
  type FreesCraftPackSummary,
  type FreesCraftHostStatus,
  type FreesCraftSnapshotCreateResult,
  type FreesCraftSnapshotSummary,
  type FreesCraftRoomDetail,
  type FreesCraftRoomSummary,
  type FreesCraftRules,
  type SharedState,
  findMatchedVersion,
  getAutoSelectedJava,
  generateLaunchOptionsWithGlobal,
} from '@xmcl/runtime-api'
import {
  diffPack as diffPackCore,
  packDigest,
  scanPackDirectory,
  verifyPack,
  createWorldSnapshot,
  listSnapshots as listWorldSnapshots,
  restoreWorldSnapshot,
  verifySnapshot,
  verifySnapshotManifest,
  readSnapshot,
  snapshotDigest,
  createHostLease,
  updateCommittedSnapshot,
  createHandoffProposal,
  verifyHandoff,
  verifyLease,
  loadHostAuthority,
  observeHostAuthority,
  persistObservedHostAuthority,
  verifyHostAuthorityProof,
  verifyAuthoritativeSnapshot,
  type HostAuthorityProof,
  verifyHandoffProposal,
  signHandoffProposal,
  createHandoffRelease,
  verifyHandoffRelease,
  completeHandoff,
  encodeHandoffToken,
  decodeHandoffToken,
  deleteHostLease,
  hasReleasedHostLease,
  type HandoffProposal,
  type HandoffCertificate,
  type HandoffRelease,
  loadHostLease,
  ensureVanillaServer,
  prepareServerDirectory,
  startVanillaServer,
  startServerProcess,
  applyServerGameRules,
  startLoginGateway,
  type ServerProcess,
  type LoginGateway,
  saveHostLease,
  createManualPeer,
  createProbeLocalNetwork,
  authorizeHost,
  authorizeLocalGuest,
  authorizePeer,
  type ManualPeer,
  FreesCraftStore,
  createNodeSharedFiles,
  hashFile,
  type PackLoader,
  type SignedPackManifest,
  type SignedRoomManifest,
  type SignedWorldSnapshot,
  type RoomMember,
  type RoomSummary,
  type StoredInvite,
  type StoredRoom,
} from '@xmcl/frees-craft'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  createWriteStream,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { totalmem } from 'node:os'
import { createServer } from 'node:net'
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path'
import { generateArgumentsServer, MinecraftFolder } from '@xmcl/core'
import { Inject, kGameDataPath, LauncherApp, LauncherAppKey, type PathResolver } from '~/app'
import { kTasks } from '~/infra'
import { kSettings } from '~/settings'
import { InstanceModsService, InstanceResourcePackService, InstanceService, InstanceShaderPacksService } from '~/instance'
import { ModpackService } from '~/modpack'
import { InstanceIOService, InstanceManifestService } from '~/instanceIO'
import { ModrinthV2Client } from '@xmcl/modrinth'
import { JavaService } from '~/java'
import { LaunchService, VersionService } from '~/launch'
import { VersionInstallService, VersionMetadataService } from '~/install'
import { SessionManager, type ManagedSession } from './SessionManager'
import { getInstanceLoaderVersions, type InstanceLoader } from './instanceLoaders'
import { buildLoaderRuntime, isSameLoaderRuntime, loaderFamilyChanges } from './instanceLoaderChange'
import { computeOrphanVersions, directoryUsage } from './storageUsage'
import { DEFAULT_STUN_URLS, normalizeIceUrls, sanitizeTurnUsername, validateTurnCredential } from './iceConfig'
import { resolveGameLaunchUser } from './gameLaunchUser'
import { UserService, kUserTokenStorage } from '~/user'
import { ExposeServiceKey, ServiceStateManager, StatefulService } from '~/service'

@ExposeServiceKey(FreesCraftServiceKey)
export class FreesCraftService extends StatefulService<FreesCraftState> implements IFreesCraftService {
  private readonly store: FreesCraftStore
  private readonly sessions = new SessionManager()
  private selectedConnectionId = ''
  private updateInstalling = false
  private get session() { return this.sessions.get(this.selectedConnectionId) }
  private packShare: { roomId: string; instancePath: string; pack: SignedPackManifest } | undefined
  private worldShare: { roomId: string; snapshot: SignedWorldSnapshot; digest: string } | undefined
  private handoffShare: {
    roomId: string
    proposal?: HandoffProposal
    certificate?: HandoffCertificate
    release?: HandoffRelease & { authority?: HostAuthorityProof }
  } | undefined
  private serverRuntime: {
    roomId: string
    process: ServerProcess
    gateway: LoginGateway
    players: Set<string>
    logs: string[]
  } | undefined

  constructor(
    @Inject(LauncherAppKey) app: LauncherApp,
    @Inject(ServiceStateManager) store: ServiceStateManager,
    @Inject(kGameDataPath) private readonly getGamePath: PathResolver,
  ) {
    super(
      app,
      () => store.registerStatic(new FreesCraftState(), FreesCraftServiceKey),
      async () => {
        this.store.init()
        await this.reload()
      },
    )
    this.store = new FreesCraftStore(this.getAppDataPath())
  }

  async getFreesCraftState(): Promise<SharedState<FreesCraftState>> {
    await this.initialize()
    return this.state
  }

  async refresh(): Promise<void> {
    await this.initialize()
    await this.reload()
  }

  async completeSetup(displayName: string): Promise<FreesCraftIdentity> {
    await this.initialize()
    this.store.completeSetup(displayName)
    await this.reload()
    return mapIdentity(this.store.getPublicIdentity())
  }

  async updateDisplayName(displayName: string): Promise<FreesCraftIdentity> {
    await this.initialize()
    const identity = mapIdentity(this.store.updateDisplayName(displayName))
    this.state.identitySet(identity)
    return identity
  }

  async createRoom(input: FreesCraftCreateRoomInput): Promise<FreesCraftRoomSummary> {
    await this.initialize()
    const room = this.store.createOwnedRoom({
      name: input.name,
      authMode: input.authMode,
      rules: input.rules ? { ...input.rules } : undefined,
      hostPolicy: input.hostPolicy ? { ...input.hostPolicy } : undefined,
    })
    await this.reload()
    return mapSummary(this.store.summarize(room))
  }

  async getRoom(roomId: string): Promise<FreesCraftRoomDetail> {
    await this.initialize()
    this.ensurePackShare(roomId)
    const room = this.store.getRoom(roomId)
    return mapDetail(room, room.state.localRole === 'owner', this.store.getPublicIdentity().deviceId)
  }

  async getPackSourceInstance(roomId: string): Promise<string | null> {
    await this.initialize()
    this.ensurePackShare(roomId)
    if (this.packShare?.roomId === roomId) return this.packShare.instancePath
    return this.store.getPackSource(roomId) ?? null
  }

  async syncRoomManifest(roomId: string): Promise<void> {
    await this.initialize()
    const session = this.roomSession(roomId)
    if (!session) throw new Error('session_not_started')
    await this.syncRoomManifestFromPeer(session, 1)
  }

  async createInvite(roomId: string, input: FreesCraftCreateInviteInput): Promise<FreesCraftInviteSummary> {
    await this.initialize()
    const invite = this.store.createRoomInvite(roomId, {
      role: input.role,
      canHost: input.canHost,
      canBackup: input.canBackup,
      expiresAt: input.expiresAt === null
        ? null
        : input.expiresAt
          ? new Date(input.expiresAt)
          : undefined,
    })
    return mapInvite(invite, true)
  }

  async revokeInvite(roomId: string, inviteId: string): Promise<void> {
    await this.initialize()
    this.store.revokeInvite(roomId, inviteId)
  }

  async updateRules(roomId: string, rules: Partial<FreesCraftRules>): Promise<FreesCraftRoomSummary> {
    await this.initialize()
    const room = this.store.updateRules(roomId, rules)
    await this.reload()
    return mapSummary(this.store.summarize(room))
  }

  async updateHostPolicy(roomId: string, policy: Partial<import('@xmcl/runtime-api').FreesCraftHostPolicy>): Promise<FreesCraftRoomSummary> {
    await this.initialize()
    const room = this.store.updateHostPolicy(roomId, policy)
    await this.reload()
    return mapSummary(this.store.summarize(room))
  }

  async updateRoomName(roomId: string, name: string): Promise<FreesCraftRoomSummary> {
    await this.initialize()
    const room = this.store.updateName(roomId, name)
    await this.reload()
    return mapSummary(this.store.summarize(room))
  }

  async addMember(roomId: string, member: FreesCraftMember): Promise<FreesCraftRoomSummary> {
    await this.initialize()
    const room = this.store.addMember(roomId, mapMemberInput(member))
    await this.reload()
    this.shareRoomManifest(roomId)
    return mapSummary(this.store.summarize(room))
  }

  async revokeMember(roomId: string, deviceId: string): Promise<FreesCraftRoomSummary> {
    await this.initialize()
    const room = this.store.revokeMember(roomId, deviceId)
    await this.sessions.closeMember(roomId, deviceId)
    this.publishSessions()
    await this.reload()
    this.shareRoomManifest(roomId)
    return mapSummary(this.store.summarize(room))
  }

  async getPack(roomId: string): Promise<FreesCraftPackSummary | null> {
    await this.initialize()
    const pack = this.store.latestPack(roomId)
    return pack ? mapPack(pack) : null
  }

  async publishPack(
    roomId: string,
    instancePath: string,
    minecraft: string,
    loader: PackLoader,
  ): Promise<FreesCraftPackPublishResult> {
    await this.initialize()
    await this.assertInstance(instancePath)
    if (!/^[0-9A-Za-z._+-]{1,32}$/.test(minecraft)) throw new Error('pack_minecraft_invalid')
    const scan = scanPackDirectory(instancePath)
    const pack = this.store.publishPack(roomId, { minecraft, loader }, scan.files)
    this.packShare = { roomId, instancePath: realpathSync(resolve(instancePath)), pack }
    this.store.setPackSource(roomId, this.packShare.instancePath)
    // Advertise immediately so an already authenticated guest can fetch the
    // signed manifest without the host performing a second manual step.
    const manifest = this.sharedManifest(roomId)
    if (manifest) for (const session of this.sessions.list(roomId)) session.manual.share(manifest)
    await this.reload()
    return { pack: mapPack(pack), skipped: scan.skipped }
  }

  /**
   * Prepare an instance for entering a room world. If the local diff is not
   * clean, an authenticated guest pulls and commits the signed host pack
   * through the existing pack transaction before returning. Never launches a
   * mixed or partially staged environment.
   */
  async ensureRoomInstance(roomId: string, instancePath: string): Promise<FreesCraftPackDiff> {
    await this.initialize()
    if (this.updateInstalling) throw new Error('update_install_in_progress')
    await this.assertInstance(instancePath)
    const pack = this.store.latestPack(roomId)
    if (!pack) throw new Error('pack_not_published')
    verifyPack(pack)
    const first = diffPackCore(pack, scanPackDirectory(instancePath))
    if (first.entries.every(entry => entry.action === 'ok')) {
      await this.assertRoomInstanceReady(roomId, instancePath)
      return this.mapDiff(first)
    }
    const session = this.roomSession(roomId)
    if (!session || session.role !== 'guest') throw new Error('pack_sync_requires_host')
    if (!session.authorized) throw new Error('session_not_authenticated')
    await this.syncPackFromPeer(roomId, instancePath)
    const finalDiff = diffPackCore(pack, scanPackDirectory(instancePath))
    if (finalDiff.entries.some(entry => entry.action !== 'ok')) throw new Error('pack_sync_incomplete')
    await this.assertRoomInstanceReady(roomId, instancePath)
    return this.mapDiff(finalDiff)
  }

  async prepareRoomClient(roomId: string, instancePath?: string): Promise<{ instancePath: string }> {
    await this.initialize()
    let pack = this.store.latestPack(roomId)
    if (!pack) {
      // Guests never publish locally. Fetch the owner-signed manifest from the
      // authenticated host, verify it against the room digest, and persist it.
      pack = this.store.adoptPackManifest(roomId, await this.fetchSharedPack(roomId))
    }
    verifyPack(pack)
    const instanceService = await this.app.registry.getOrCreate(InstanceService)
    let instance = instancePath
      ? (await instanceService.getSharedInstancesState()).instances.find(candidate => resolve(candidate.path) === resolve(instancePath!))
      : undefined
    const loaderName = pack.loader.name
    const loaderMatches = (runtime: any) => loaderName === 'vanilla'
      ? !runtime.fabricLoader && !runtime.forge && !runtime.neoForged && !runtime.quiltLoader
      : (loaderName === 'fabric' && runtime.fabricLoader === pack.loader.version) ||
        (loaderName === 'forge' && runtime.forge === pack.loader.version) ||
        (loaderName === 'neoforge' && runtime.neoForged === pack.loader.version)
    if (!instance || instance.runtime.minecraft !== pack.minecraft || !loaderMatches(instance.runtime)) {
      const room = this.store.getRoom(roomId)
      const runtime: any = { minecraft: pack.minecraft }
      if (loaderName === 'fabric') runtime.fabricLoader = pack.loader.version
      if (loaderName === 'forge') runtime.forge = pack.loader.version
      if (loaderName === 'neoforge') runtime.neoForged = pack.loader.version
      const path = await instanceService.createInstance({
        name: `${room.manifest.name} · 房间`.slice(0, 60),
        version: pack.minecraft,
        runtime,
      })
      const installService = await this.app.registry.getOrCreate(VersionInstallService)
      await installService.install({
        type: 'instance',
        instancePath: path,
        runtime,
        selectedVersion: loaderName === 'vanilla' ? pack.minecraft : '',
      })
      await this.reload()
      instance = (await instanceService.getSharedInstancesState()).instances.find(candidate => resolve(candidate.path) === resolve(path))
      if (!instance) throw new Error('room_instance_create_failed')
      instancePath = path
    }
    await this.ensureRoomInstance(roomId, instance.path)
    return { instancePath: instance.path }
  }

  async diffPack(roomId: string, instancePath: string): Promise<FreesCraftPackDiff> {
    await this.initialize()
    await this.assertInstance(instancePath)
    const pack = this.store.latestPack(roomId)
    if (!pack) throw new Error('pack_not_published')
    verifyPack(pack)
    return this.mapDiff(diffPackCore(pack, scanPackDirectory(instancePath)))
  }

  private mapDiff(diff: ReturnType<typeof diffPackCore>): FreesCraftPackDiff {
    return {
      ok: diff.ok,
      missing: diff.entries.filter((entry) => entry.action === 'missing').length,
      reuse: diff.entries.filter((entry) => entry.action === 'reuse').length,
      update: diff.entries.filter((entry) => entry.action === 'update').length,
      missingBytes: diff.missingBytes,
      reuseBytes: diff.reuseBytes,
      updateBytes: diff.updateBytes,
      totalBytes: diff.totalBytes,
      extra: diff.extra,
      entries: diff.entries.map((entry) => ({
        path: entry.path,
        action: entry.action,
        reuseFrom: entry.reuseFrom,
        bytes: entry.bytes,
      })),
    }
  }

  async preparePackTransfer(roomId: string, instancePath: string): Promise<FreesCraftPackSummary> {
    await this.initialize()
    await this.assertInstance(instancePath)
    const pack = this.store.latestPack(roomId)
    if (!pack) throw new Error('pack_not_published')
    verifyPack(pack)
    if (pack.roomId !== roomId) throw new Error('pack_room_mismatch')
    this.packShare = { roomId, instancePath: realpathSync(resolve(instancePath)), pack }
    this.store.setPackSource(roomId, this.packShare.instancePath)
    const manifest = this.sharedManifest(roomId)
    if (manifest) for (const session of this.sessions.list(roomId)) session.manual.share(manifest)
    return mapPack(pack)
  }

  private async fetchSharedPack(roomId: string): Promise<SignedPackManifest> {
    const session = this.roomSession(roomId)
    if (!session) throw new Error('session_not_started')
    const room = this.store.getRoom(roomId)
    await withTimeout(session.manual.auth, 30_000, 'session_not_authenticated')
    const shared = await withTimeout(session.manual.fetchShare(), 30_000, 'pack_share_timeout')
    const signed = (shared as unknown as { freesPack?: SignedPackManifest } | undefined)?.freesPack
    if (!signed) throw new Error('pack_share_missing')
    verifyPack(signed)
    if (signed.ownerPublicKey !== room.manifest.ownerPublicKey) throw new Error('pack_owner_mismatch')
    if (packDigest(signed) !== room.manifest.packDigest) throw new Error('pack_digest_mismatch')
    if (signed.roomId !== roomId) throw new Error('pack_room_mismatch')
    return signed
  }

  async syncPackFromPeer(roomId: string, instancePath: string): Promise<FreesCraftPackDiff> {
    await this.initialize()
    if (this.updateInstalling) throw new Error('update_install_in_progress')
    await this.assertInstance(instancePath)
    const session = this.roomSession(roomId)
    if (!session) throw new Error('session_not_started')
    const room = this.store.getRoom(roomId)
    this.state.packTransferSet({
      packTransferStatus: 'preparing',
      packTransferRoomId: roomId,
      packTransferFile: '',
      packTransferFiles: 0,
      packTransferBytes: 0,
      packTransferTotalBytes: 0,
      packTransferError: '',
    })
    try {
      await withTimeout(session.manual.auth, 30_000, 'session_not_authenticated')
      const shared = await withTimeout(session.manual.fetchShare(), 30_000, 'pack_share_timeout')
      const signed = (shared as unknown as { freesPack?: SignedPackManifest } | undefined)?.freesPack
      if (!signed) throw new Error('pack_share_missing')
      verifyPack(signed)
      if (signed.ownerPublicKey !== room.manifest.ownerPublicKey) throw new Error('pack_owner_mismatch')
      if (packDigest(signed) !== room.manifest.packDigest) throw new Error('pack_digest_mismatch')
      if (signed.roomId !== roomId) throw new Error('pack_room_mismatch')

      let doneBytes = 0
      const finalDiff = await installPackTransaction({
        instancePath,
        manifest: signed,
        assertIdle: async () => {
          const launch = await this.app.registry.getOrCreate(LaunchService)
          if ((await launch.getGameProcesses()).some(process => resolve(process.options.gameDirectory) === resolve(instancePath))) throw new Error('pack_instance_running')
          if (this.serverRuntime?.roomId === roomId) throw new Error('pack_server_running')
        },
        onProgress: (bytes, files, totalBytes) => {
          doneBytes = bytes
          this.state.packTransferSet({ packTransferBytes: bytes, packTransferFiles: files, packTransferTotalBytes: totalBytes })
        },
        download: async (path, stagingFile, bytes, sha256) => {
          if (bytes < 0 || bytes > 2 * 1024 ** 3) throw new Error('pack_file_invalid')
          const stream = createWriteStream(stagingFile, { mode: 0o600 })
          const overflow = Promise.withResolvers<never>()
          // Register completion before sending: very small transfers may finish immediately.
          const finished = new Promise<void>((done, fail) => { stream.once('finish', done); stream.once('error', fail) })
          void finished.catch(() => {})
          let received = 0
          const sink = {
            write: (data: ArrayBuffer) => {
              received += data.byteLength
              if (received > bytes || doneBytes + received > 16 * 1024 ** 3) { overflow.reject(new Error('pack_received_too_large')); return false }
              return stream.write(Buffer.from(data))
            },
            end: () => stream.end(),
            destroy: (error: Error) => stream.destroy(error),
            onDrain: (listener: () => void) => { stream.once('drain', listener) },
          }
          this.state.packTransferSet({ packTransferStatus: 'transferring', packTransferFile: path })
          try {
            await Promise.race([session.manual.downloadShared(path, sink as any), overflow.promise])
            await finished
          } catch (error) { stream.destroy(); session.manual.close(); throw error }
          if (received !== bytes || hashFile(stagingFile, 'sha256') !== sha256) throw new Error(`pack_file_verify_failed:${path}`)
        },
      })
      this.state.packTransferSet({
        packTransferStatus: 'done',
        packTransferFile: '',
        packTransferBytes: doneBytes,
        packTransferError: '',
      })
      return this.mapDiff(finalDiff)
    } catch (error) {
      this.state.packTransferSet({
        packTransferStatus: 'failed',
        packTransferError: errorMessage(error),
      })
      throw error
    }
  }

  async startRoomServer(roomId: string, confirmed: boolean): Promise<void> {
    await this.initialize()
    this.ensurePackShare(roomId)
    if (this.updateInstalling) throw new Error('update_install_in_progress')
    if (!confirmed) throw new Error('server_start_not_confirmed')
    if (this.serverRuntime || this.state.serverStatus === 'starting' || this.state.serverStatus === 'running') {
      throw new Error('server_already_running')
    }
    const room = this.store.getRoom(roomId)
    const summary = this.store.summarize(room)
    if (!summary.canHost) throw new Error('host_not_authorized')
    const identity = this.store.getIdentity()
    const lease = loadHostLease(this.getAppDataPath(), roomId)
    if (lease && lease.holderDeviceId !== identity.deviceId) throw new Error('host_lease_held_by_other')
    // A missing local lease does not prove this device is the authoritative
    // host. Require an explicit signed claim or a completed handoff first.
    if (!lease) throw new Error('host_lease_required')
    const pack = this.store.latestPack(roomId)
    if (!pack || this.packShare?.roomId !== roomId) throw new Error('pack_source_required')
    await this.assertRoomInstanceReady(roomId, this.packShare.instancePath)
    const minecraft = pack.minecraft
    const dir = this.getAppDataPath('rooms', roomId, 'server')
    this.state.serverStatusSet('starting')
    this.state.serverLogsSet([])
    try {
      mkdirSync(dir, { recursive: true, mode: 0o700 })
      const port = await freeTcpPort()
      const prepared = prepareServerDirectory({
        dir,
        port,
        authMode: room.manifest.authMode,
        rules: room.manifest.rules,
        motd: room.manifest.name,
      })
      const players = new Set<string>()
      const logs: string[] = []
      const memory = serverMemoryBudget()
      let server: ServerProcess
      if (!pack || pack.loader.name === 'vanilla') {
        await ensureVanillaServer({ version: minecraft, dir })
        server = await startVanillaServer({
          dir,
          minMemoryMb: memory.min,
          maxMemoryMb: memory.max,
          onLog: (line) => {
            logs.push(line)
            if (logs.length > 4000) logs.splice(0, logs.length - 4000)
            this.state.serverLogsSet(logs)
          },
          onPlayer: (event) => {
            if (event.action === 'join') players.add(event.name)
            else players.delete(event.name)
            this.state.serverPlayersSet([...players])
          },
        })
      } else {
        this.applyPackToServer(pack, dir)
        // Rewrite hardened server settings after pack content so a signed pack
        // can never override eula/server.properties/management files.
        prepareServerDirectory({
          dir,
          port,
          authMode: room.manifest.authMode,
          rules: room.manifest.rules,
          motd: room.manifest.name,
        })
        const runtime: any = { minecraft }
        if (pack.loader.name === 'fabric') runtime.fabricLoader = pack.loader.version
        if (pack.loader.name === 'forge') runtime.forge = pack.loader.version
        if (pack.loader.name === 'neoforge') runtime.neoForged = pack.loader.version
        const installService = await this.app.registry.getOrCreate(VersionInstallService)
        const versionId = await installService.install({ type: 'server', runtime, path: dir })
        const versionService = await this.app.registry.getOrCreate(VersionService)
        const serverVersion = await versionService.resolveServerVersion(versionId)
        const folder = MinecraftFolder.from(this.getGamePath())
        const classPath = serverVersion.libraries.map((library) => join(folder.libraries, library.path))
        // Loader server profiles inherit the vanilla game internally; their
        // server.json only lists loader libraries, so add the bundler jar.
        const baseServer = await versionService.resolveServerVersion(minecraft).catch(() => undefined)
        if (baseServer?.jar) {
          const bundled = join(folder.libraries, baseServer.jar)
          if (existsSync(bundled)) classPath.push(bundled)
        }
        const java = await this.resolveServerJava(runtime)
        const args = generateArgumentsServer({
          javaPath: java,
          minMemory: memory.min,
          maxMemory: memory.max,
          mainClass: serverVersion.mainClass,
          classPath,
          extraJVMArgs: serverVersion.arguments.jvm.filter((arg): arg is string => typeof arg === 'string'),
          extraMCArgs: serverVersion.arguments.game.filter((arg): arg is string => typeof arg === 'string'),
          nogui: true,
        })
        server = await startServerProcess({
          command: args[0],
          args: args.slice(1),
          cwd: dir,
          onLog: (line) => {
            logs.push(line)
            if (logs.length > 4000) logs.splice(0, logs.length - 4000)
            this.state.serverLogsSet(logs)
          },
          onPlayer: (event) => {
            if (event.action === 'join') players.add(event.name)
            else players.delete(event.name)
            this.state.serverPlayersSet([...players])
          },
        })
      }
      await applyServerGameRules(server, prepared.gameRules)
      const gateway = await startLoginGateway({
        expectedGameName: identity.gameName,
        upstreamHost: '127.0.0.1',
        upstreamPort: port,
        listenHost: '127.0.0.1',
        listenPort: 0,
      })
      this.serverRuntime = { roomId, process: server, gateway, players, logs }
      this.state.serverInfoSet({ roomId, pid: server.pid ?? 0, port, gatewayPort: gateway.port })
      this.state.serverStatusSet('running')
      for (const session of this.sessions.list(roomId).filter(session => session.role === 'host' && session.authorized)) {
        await this.startGuestGateway(session).catch((error) => {
          this.app.getLogger('FreesCraftService').warn(`guest gateway failed: ${errorMessage(error)}`)
        })
      }
    } catch (error) {
      this.state.serverStatusSet('failed', errorMessage(error))
      await this.closeServerRuntime()
      throw error
    }
  }

  async createVanillaInstance(name: string, minecraft: string): Promise<string> {
    return this.createInstance(name, minecraft, { name: 'vanilla' })
  }

  async getInstanceLoaderVersions(minecraft: string, loader: InstanceLoader): Promise<string[]> {
    if (!/^[0-9A-Za-z._+-]{1,32}$/.test(minecraft)) throw new Error('minecraft_version_invalid')
    if (!['fabric', 'forge', 'neoforge', 'quilt', 'optifine'].includes(loader)) throw new Error('loader_invalid')
    const metadata = await this.app.registry.getOrCreate(VersionMetadataService)
    return getInstanceLoaderVersions(metadata, minecraft, loader)
  }

  async createInstance(
    name: string,
    minecraft: string,
    loader: { name: 'vanilla' | InstanceLoader; version?: string },
  ): Promise<string> {
    await this.initialize()
    if (!/^[0-9A-Za-z._+-]{1,32}$/.test(minecraft)) throw new Error('minecraft_version_invalid')
    const instanceName = name.trim()
    if (instanceName.length < 1 || instanceName.length > 60) throw new Error('instance_name_invalid')
    if (!loader || !['vanilla', 'fabric', 'forge', 'neoforge', 'quilt', 'optifine'].includes(loader.name)) {
      throw new Error('loader_invalid')
    }
    const loaderVersion = (loader.version ?? '').trim()
    if (loader.name !== 'vanilla' && !/^[0-9A-Za-z._+-]{1,64}$/.test(loaderVersion)) {
      throw new Error('loader_version_invalid')
    }
    if (loader.name !== 'vanilla' && !(await this.getInstanceLoaderVersions(minecraft, loader.name)).includes(loaderVersion)) {
      throw new Error('loader_version_incompatible')
    }
    const runtime: any = { minecraft }
    if (loader.name === 'fabric') runtime.fabricLoader = loaderVersion
    if (loader.name === 'forge') runtime.forge = loaderVersion
    if (loader.name === 'neoforge') runtime.neoForged = loaderVersion
    if (loader.name === 'quilt') runtime.quiltLoader = loaderVersion
    if (loader.name === 'optifine') runtime.optifine = loaderVersion
    const instanceService = await this.app.registry.getOrCreate(InstanceService)
    const path = await instanceService.createInstance({
      name: instanceName,
      version: minecraft,
      runtime,
    })
    const installService = await this.app.registry.getOrCreate(VersionInstallService)
    await installService.install({
      type: 'instance',
      instancePath: path,
      runtime,
      selectedVersion: loader.name === 'vanilla' ? minecraft : '',
    })
    return path
  }

  async searchMods(query: string, instancePath: string, limit = 10): Promise<FreesCraftModHit[]> {
    return this.searchMarket('mod', query, instancePath, limit)
  }

  async searchMarket(
    projectType: 'mod' | 'resourcepack' | 'shader',
    query: string,
    instancePath: string,
    limit = 10,
  ): Promise<FreesCraftModHit[]> {
    await this.initialize()
    const instance = await this.findInstance(instancePath)
    const modrinth = await this.app.registry.getOrCreate(ModrinthV2Client)
    const loaders = projectType === 'mod' ? this.loaderNames(instance.runtime) : []
    const facets: string[][] = [[`project_type:${projectType}`]]
    if (instance.runtime.minecraft) facets.push([`versions:${instance.runtime.minecraft}`])
    for (const loader of loaders) facets.push([`categories:${loader}`])
    const result = await modrinth.searchProjects({
      query: query.trim().slice(0, 100),
      limit: Math.max(1, Math.min(100, limit)),
      facets: JSON.stringify(facets),
    })
    return result.hits.map((hit) => ({
      projectId: hit.project_id,
      slug: hit.slug,
      title: hit.title,
      description: hit.description.slice(0, 240),
      author: hit.author,
      downloads: hit.downloads,
      iconUrl: hit.icon_url,
      projectType: hit.project_type,
    }))
  }

  async installMod(instancePath: string, projectId: string): Promise<string[]> {
    return this.installMarket('mod', instancePath, projectId)
  }

  async getMarketVersions(projectType: 'mod' | 'resourcepack' | 'shader', instancePath: string, projectId: string) {
    await this.initialize()
    const instance = await this.findInstance(instancePath)
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(projectId)) throw new Error('mod_project_invalid')
    const client = await this.app.registry.getOrCreate(ModrinthV2Client)
    const project = await client.getProject(projectId)
    if (project.project_type !== projectType) throw new Error('market_project_type_mismatch')
    return client.getProjectVersions(projectId, {
      loaders: projectType === 'mod' ? this.loaderNames(instance.runtime) : undefined,
      gameVersions: instance.runtime.minecraft ? [instance.runtime.minecraft] : undefined,
    })
  }

  async getMarketInstallPlan(projectType: 'mod' | 'resourcepack' | 'shader', instancePath: string, projectId: string, options: { versionId?: string; filename?: string; optionalProjects?: string[]; replaceProjectId?: string } = {}) {
    await this.initialize()
    const instance = await this.findInstance(instancePath)
    const versions = await this.getMarketVersions(projectType, instancePath, projectId)
    const version = options.versionId ? versions.find(item => item.id === options.versionId) : versions.find(item => item.version_type === 'release') ?? versions[0]
    if (!version) throw new Error('mod_version_unavailable')
    const client = await this.app.registry.getOrCreate(ModrinthV2Client)
    const resourceService = await this.app.registry.getOrCreate(projectType === 'mod' ? InstanceModsService : projectType === 'resourcepack' ? InstanceResourcePackService : InstanceShaderPacksService)
    const state = await resourceService.watch(instance.path)
    const installed = state.files.flatMap(file => file.metadata.modrinth && !(options.replaceProjectId === projectId && file.metadata.modrinth.projectId === projectId) ? [file.metadata.modrinth] : [])
    return resolveMarketPlan(client, version, instance.runtime.minecraft, projectType === 'mod' ? this.loaderNames(instance.runtime) : [], installed, options.filename, options.optionalProjects)
  }

  async installMarket(
    projectType: 'mod' | 'resourcepack' | 'shader',
    instancePath: string,
    projectId: string,
    options: { versionId?: string; filename?: string; optionalProjects?: string[] } = {},
  ): Promise<string[]> {
    await this.initialize()
    const instance = await this.findInstance(instancePath)
    // Recompute at the trust boundary; a renderer preview is not permission to skip compatibility.
    const plan = await this.getMarketInstallPlan(projectType, instancePath, projectId, { versionId: options.versionId, filename: options.filename, optionalProjects: options.optionalProjects })
    const resourceService = await this.app.registry.getOrCreate(projectType === 'mod' ? InstanceModsService : projectType === 'resourcepack' ? InstanceResourcePackService : InstanceShaderPacksService)
    const pending = plan.files.filter(file => !file.reused)
    if (!pending.length) return []
    const installed = await resourceService.installFromMarket({
      market: MarketType.Modrinth,
      instancePath: instance.path,
      version: pending.map(file => ({ versionId: file.versionId, filename: file.filename })),
    })
    if (installed.length !== pending.length) throw new Error('market_install_incomplete')
    return installed
  }

  async updateInstanceLoader(
    instancePath: string,
    loader: { name: 'vanilla' | 'fabric' | 'forge' | 'neoforge' | 'quilt' | 'optifine'; version?: string },
    options: { confirmMods?: boolean } = {},
  ): Promise<void> {
    await this.initialize()
    // findInstance also rejects a pending pack transaction, so a loader swap can
    // never interleave with an in-flight instance pack commit.
    const instance = await this.findInstance(instancePath)
    if (!['vanilla', 'fabric', 'forge', 'neoforge', 'quilt', 'optifine'].includes(loader.name)) throw new Error('loader_invalid')
    const minecraft = instance.runtime?.minecraft ?? ''
    if (!minecraft) throw new Error('loader_minecraft_version_missing')
    const loaderVersion = (loader.version ?? '').trim()
    if (loader.name !== 'vanilla' && !/^[0-9A-Za-z._+-]{1,64}$/.test(loaderVersion)) throw new Error('loader_version_invalid')
    if (loader.name !== 'vanilla' && !(await this.getInstanceLoaderVersions(minecraft, loader.name as any)).includes(loaderVersion)) {
      throw new Error('loader_version_incompatible')
    }

    const runtime = buildLoaderRuntime(instance.runtime, loader.name, loaderVersion)
    if (isSameLoaderRuntime(instance.runtime, runtime)) return

    const launch = await this.app.registry.getOrCreate(LaunchService)
    const running = (await launch.getGameProcesses()).some(process => resolve(process.options.gameDirectory) === resolve(instancePath))
    if (running) throw new Error('loader_change_instance_running')

    const modCount = this.countInstanceMods(instancePath)
    if (modCount > 0 && loaderFamilyChanges(instance.runtime, loader.name, loaderVersion) && !options.confirmMods) {
      throw new Error(`loader_change_mods_confirmation_required:${modCount}`)
    }

    // Install first: the coordinator resolves the target runtime from this
    // request. Only after the files are ready do we persist the new runtime, so
    // a failed install leaves the old working loader untouched.
    const installService = await this.app.registry.getOrCreate(VersionInstallService)
    await installService.install({
      type: 'instance',
      instancePath,
      runtime,
      selectedVersion: loader.name === 'vanilla' ? minecraft : '',
    })

    const versionService = await this.app.registry.getOrCreate(VersionService)
    const local = await versionService.getLocalVersions()
    const matched = findMatchedVersion(local.local, '', runtime)
    const instanceService = await this.app.registry.getOrCreate(InstanceService)
    await instanceService.editInstance({
      instancePath,
      runtime,
      ...(matched ? { version: matched.id } : {}),
    })
  }

  private countInstanceMods(instancePath: string): number {
    try {
      return readdirSync(join(instancePath, 'mods'), { withFileTypes: true })
        .filter(entry => entry.isFile() && /\.jar(\.disabled)?$/i.test(entry.name))
        .length
    } catch {
      return 0
    }
  }

  async importModpack(filePath: string): Promise<{ instancePath: string }> {
    await this.initialize()
    const resolved = resolve(filePath)
    if (!existsSync(resolved) || !statSync(resolved).isFile()) throw new Error('modpack_file_missing')
    if (!/\.(zip|mrpack)$/i.test(resolved) && !/\.mrpack\.zip$/i.test(resolved)) {
      throw new Error('modpack_format_unsupported')
    }
    const modpackService = await this.app.registry.getOrCreate(ModpackService)
    await modpackService.openModpack(resolved)
    const result = await modpackService.importModpack(resolved)
    const instanceService = await this.app.registry.getOrCreate(InstanceService)
    const state = await instanceService.getSharedInstancesState()
    const imported = state.instances.find((instance) => resolve(instance.path) === resolve(result.instancePath))
    if (imported && !imported.version && imported.runtime.minecraft) {
      await instanceService.editInstance({
        instancePath: imported.path,
        version: imported.runtime.minecraft,
      }).catch(() => {})
    }
    await this.reload()
    return { instancePath: result.instancePath }
  }

  async previewLauncherDirectory(directoryPath: string): Promise<FreesCraftLauncherPreview> {
    await this.initialize()
    const resolved = resolve(directoryPath)
    if (!existsSync(resolved) || !statSync(resolved).isDirectory()) throw new Error('launcher_directory_missing')
    const instanceIO = await this.app.registry.getOrCreate(InstanceIOService)
    const data = await instanceIO.parseLauncherData(resolved)
    if (!data.instances.length) throw new Error('launcher_instances_not_found')
    const instanceService = await this.app.registry.getOrCreate(InstanceService)
    const state = await instanceService.getSharedInstancesState()
    const existing = new Set(state.instances.map(instance => basename(instance.path).toLowerCase()))
    const loaderOf = (runtime: { forge?: string, neoForged?: string, fabricLoader?: string, quiltLoader?: string, optifine?: string }) => {
      if (runtime.forge) return `Forge ${runtime.forge}`
      if (runtime.neoForged) return `NeoForge ${runtime.neoForged}`
      if (runtime.fabricLoader) return `Fabric ${runtime.fabricLoader}`
      if (runtime.quiltLoader) return `Quilt ${runtime.quiltLoader}`
      if (runtime.optifine) return `OptiFine ${runtime.optifine}`
      return '原版'
    }
    return {
      instances: data.instances.map(instance => ({
        name: instance.options.name || basename(instance.path),
        path: instance.path,
        minecraft: instance.options.runtime?.minecraft ?? '',
        loader: loaderOf(instance.options.runtime ?? {}),
        collides: existing.has(basename(instance.path).toLowerCase()),
      })),
      shared: {
        assets: Boolean(data.folder?.assets),
        libraries: Boolean(data.folder?.libraries),
        versions: Boolean(data.folder?.versions),
        jre: Boolean(data.folder?.jre),
      },
    }
  }

  async importLauncherDirectory(directoryPath: string): Promise<{ instances: number }> {
    await this.initialize()
    const resolved = resolve(directoryPath)
    if (!existsSync(resolved) || !statSync(resolved).isDirectory()) throw new Error('launcher_directory_missing')
    const instanceIO = await this.app.registry.getOrCreate(InstanceIOService)
    const data = await instanceIO.parseLauncherData(resolved)
    if (!data.instances.length) throw new Error('launcher_instances_not_found')
    await instanceIO.importLauncherData(data)
    await this.reload()
    return { instances: data.instances.length }
  }

  async repairInstance(instancePath: string): Promise<{ version: string }> {
    await this.initialize()
    const instance = await this.findInstance(instancePath)
    const version = await this.resolveInstanceVersion(instance)
    const installService = await this.app.registry.getOrCreate(VersionInstallService)
    await installService.install({ type: 'repair', version, side: 'client' })
    return { version }
  }

  async getActiveTask() {
    const tasks = await this.app.registry.get(kTasks)
    const task = tasks.getActiveTask()
    if (!task) return null
    const progress = task.progress && typeof task.progress === 'object'
      ? task.progress
      : undefined
    const states = ['running', 'cancelled', 'succeeded', 'failed']
    return {
      id: task.id,
      type: task.type,
      state: states[task.state] ?? 'unknown',
      progress: progress && typeof progress.progress === 'number' ? progress.progress : null,
      total: progress && typeof progress.total === 'number' ? progress.total : 0,
      file: progress && 'url' in progress ? String(progress.url) : '',
      error: task.error ? String((task.error as any).message ?? task.error) : '',
    }
  }

  async exportModpack(instancePath: string, options: FreesCraftExportModpackOptions = {}): Promise<FreesCraftExportModpackResult> {
    await this.initialize()
    const instance = await this.findInstance(instancePath)
    const name = (options.name ?? '').trim() || instance.name || 'Frees Craft Instance'
    const author = (options.author ?? '').trim() || this.store.getIdentity().gameName || 'Frees Craft'
    const version = (options.version ?? '').trim() || instance.version || '1.0.0'
    const description = (options.description ?? '').trim()
    if (name.length > 120) throw new Error('modpack_name_invalid')
    if (author.length > 120) throw new Error('modpack_author_invalid')
    if (!/^[0-9A-Za-z._+-]{1,64}$/.test(version)) throw new Error('modpack_version_invalid')
    if (description.length > 4000) throw new Error('modpack_description_too_long')

    const requested = options.formats?.length ? [...new Set(options.formats)] : ['modrinth' as const]
    if (requested.some(format => !['modrinth', 'curseforge', 'offline', 'packwiz'].includes(format))) {
      throw new Error('modpack_format_unsupported')
    }

    const include = {
      mods: true,
      config: true,
      resourcepacks: true,
      shaderpacks: true,
      datapacks: true,
      scripts: true,
      structures: true,
      ...options.include,
    }
    const side = options.side ?? 'client'
    const prefixes: string[] = []
    if (include.mods) prefixes.push('mods/')
    if (include.config) prefixes.push('config/', 'defaultconfigs/')
    if (include.resourcepacks && side === 'client') prefixes.push('resourcepacks/')
    if (include.shaderpacks && side === 'client') prefixes.push('shaderpacks/')
    if (include.datapacks) prefixes.push('datapacks/')
    if (include.scripts) prefixes.push('kubejs/', 'scripts/')
    if (include.structures) prefixes.push('structures/')

    const manifestService = await this.app.registry.getOrCreate(InstanceManifestService)
    const manifest = await manifestService.getInstanceManifest({ path: instance.path })
    const files = manifest.files
      .map((file) => file.path)
      .filter((path) => prefixes.some((prefix) => path.startsWith(prefix)))
    if (!files.length) throw new Error('modpack_export_empty')

    const destinationDirectory = options.destinationDirectory
      ? resolve(options.destinationDirectory)
      : resolve(this.app.host.getPath('downloads'))
    // Never write archives directly into a filesystem root, and never treat an
    // existing file as the destination directory.
    if (destinationDirectory === parse(destinationDirectory).root) throw new Error('modpack_destination_invalid')
    if (existsSync(destinationDirectory)) {
      const info = lstatSync(destinationDirectory)
      if (!info.isDirectory()) throw new Error('modpack_destination_invalid')
    }
    mkdirSync(destinationDirectory, { recursive: true })

    const modpackService = await this.app.registry.getOrCreate(ModpackService)
    const result = await modpackService.exportModpack({
      name,
      version,
      author,
      gameVersion: instance.version || instance.runtime.minecraft,
      files: files.map((path) => ({ path })),
      instancePath: instance.path,
      destinationDirectory,
      emitModrinth: requested.includes('modrinth'),
      emitCurseforge: requested.includes('curseforge'),
      emitOffline: requested.includes('offline'),
      emitPackwiz: requested.includes('packwiz'),
    })

    const byFormat: Record<string, string | undefined> = {
      modrinth: result.modrinth,
      curseforge: result.curseforge,
      offline: result.offline,
      packwiz: result.packwiz,
    }
    const paths = requested.map(format => byFormat[format]).filter((path): path is string => Boolean(path))
    if (result.curseforgeServer) paths.push(result.curseforgeServer)
    // Defense in depth: every exporter output must stay inside the directory the
    // user selected, even if an upstream exporter changes its naming.
    for (const path of paths) {
      const rel = relative(destinationDirectory, resolve(path))
      if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new Error('modpack_export_path_invalid')
    }
    const primary = paths[0]

    let descriptionPath: string | undefined
    if (description && primary) {
      const sidecarName = basename(primary).replace(/\.(mrpack|zip)$/i, '') + '.README.txt'
      descriptionPath = join(destinationDirectory, sidecarName)
      writeFileSync(descriptionPath, [
        `Name: ${name}`,
        `Author: ${author}`,
        `Version: ${version}`,
        '',
        description,
        '',
      ].join('\n'), 'utf8')
    }

    return { path: primary, paths, skipped: result.skippedFiles?.length ?? 0, descriptionPath }
  }

  async getUpdateInstallBlockers(): Promise<string[]> {
    await this.initialize()
    const blockers: string[] = []
    if (this.updateInstalling) blockers.push('软件更新正在安装')
    const launch = await this.app.registry.getOrCreate(LaunchService)
    if ((await launch.getGameProcesses()).length) blockers.push('有 Minecraft 进程正在运行')
    if (this.serverRuntime || this.state.serverStatus === 'starting' || this.state.serverStatus === 'running' || this.state.serverStatus === 'stopping') {
      blockers.push('私人世界服务端正在运行或停止中')
    }
    if (this.sessions.list().length) blockers.push('存在联机会话')
    if (this.state.packTransferStatus === 'preparing' || this.state.packTransferStatus === 'transferring' || this.state.packTransferStatus === 'verifying') {
      blockers.push('整合包正在同步')
    }
    if (this.handoffShare) blockers.push('主机移交尚未完成')
    const tasks = await this.app.registry.get(kTasks)
    if (tasks.getActiveTask()) blockers.push('有下载或安装任务正在运行')
    return blockers
  }

  async beginUpdateInstall(): Promise<string[]> {
    await this.initialize()
    const blockers = await this.getUpdateInstallBlockers()
    if (!blockers.length) this.updateInstalling = true
    return blockers
  }

  async cancelUpdateInstall(): Promise<void> {
    this.updateInstalling = false
  }

  async getStorageUsage(): Promise<FreesCraftStorageUsage> {
    await this.initialize()
    const instanceService = await this.app.registry.getOrCreate(InstanceService)
    const versionService = await this.app.registry.getOrCreate(VersionService)
    const [instanceState, localState] = await Promise.all([
      instanceService.getSharedInstancesState(),
      versionService.getLocalVersions(),
    ])
    const local = localState.local as Array<{ id: string, path: string, inheritances?: string[] }>
    const versionsRoot = resolve(this.getGamePath('versions'))
    const used = instanceState.instances.flatMap((instance) => {
      const matched = findMatchedVersion(local as any, '', instance.runtime)
      return matched ? [matched.id] : []
    })
    const orphanVersions = computeOrphanVersions(local, used).filter((version) => {
      const path = resolve(version.path)
      return dirname(path) === versionsRoot && existsSync(path)
    })
    let orphanBytes = 0
    let orphanFiles = 0
    for (const version of orphanVersions) {
      const usage = await directoryUsage(version.path)
      orphanBytes += usage.bytes
      orphanFiles += usage.files
    }

    const definitions: Array<{
      id: string
      label: string
      path: string
      mode: FreesCraftStorageCategory['mode']
      description: string
      cleanable?: number
    }> = [
      {
        id: 'orphan-versions',
        label: '未使用的游戏版本',
        path: versionsRoot,
        mode: 'safe',
        description: '没有任何实例引用、也不是其他保留版本父级的版本目录。删除后可重新安装。',
        cleanable: orphanBytes,
      },
      { id: 'game-versions', label: '游戏版本文件', path: versionsRoot, mode: 'shared', description: '被实例引用的版本及其继承链；不在自动清理范围。' },
      { id: 'assets', label: '游戏资源 Assets', path: this.getGamePath('assets'), mode: 'shared', description: '多个版本共享；没有完整引用分析前不删除。' },
      { id: 'libraries', label: '依赖库 Libraries', path: this.getGamePath('libraries'), mode: 'shared', description: '多版本共享的原生库；不自动删除。' },
      { id: 'shared-mods', label: '共享模组目录', path: this.getGamePath('mods'), mode: 'shared', description: '可能被多个实例链接使用；不自动删除。' },
      { id: 'java', label: 'Java 运行时', path: this.getGamePath('jre'), mode: 'shared', description: '请在 Java 管理中按引用与运行状态安全卸载。' },
      { id: 'auto-backups', label: '自动备份', path: this.getAppDataPath('backups'), mode: 'user', description: '备份可在备份页按保留策略删除；不要当作普通缓存清理。' },
      { id: 'private-worlds', label: '私人世界与快照', path: this.getAppDataPath('worlds'), mode: 'authority', description: '权威世界数据与快照，禁止作为缓存删除。' },
      { id: 'private-rooms', label: '房间托管与权威记录', path: this.getAppDataPath('rooms'), mode: 'authority', description: '服务端目录、房间授权与快照引用；禁止作为缓存删除。' },
      { id: 'app-logs', label: '启动器日志', path: this.getAppDataPath('logs'), mode: 'safe', description: '诊断日志；清理后不影响世界或实例。' },
      { id: 'game-logs', label: '游戏日志', path: this.getGamePath('logs'), mode: 'safe', description: '游戏运行日志；清理后会丢失历史诊断线索。' },
      { id: 'update-packages', label: '软件更新安装包', path: join(this.app.host.getPath('downloads'), 'Frees Craft Updates'), mode: 'safe', description: '已下载的安装包，可在需要时重新下载。' },
    ]

    const categories: FreesCraftStorageCategory[] = []
    for (const definition of definitions) {
      if (!definition.path) continue
      const usage = definition.id === 'orphan-versions'
        ? { bytes: orphanBytes, files: orphanFiles }
        : await directoryUsage(definition.path)
      categories.push({
        id: definition.id,
        label: definition.label,
        path: definition.path,
        bytes: usage.bytes,
        files: usage.files,
        mode: definition.mode,
        cleanableBytes: definition.cleanable ? Math.min(definition.cleanable, usage.bytes) : 0,
        description: definition.description,
      })
    }

    return {
      categories,
      totalBytes: categories.reduce((sum, category) => sum + category.bytes, 0),
      cleanableBytes: categories.reduce((sum, category) => sum + category.cleanableBytes, 0),
      orphanVersions: orphanVersions.map(version => version.id),
      computedAt: new Date().toISOString(),
    }
  }

  async cleanStorage(categories: string[]): Promise<FreesCraftStorageCleanupResult> {
    await this.initialize()
    const tasks = await this.app.registry.get(kTasks)
    if (tasks.getActiveTask()) throw new Error('storage_cleanup_task_active')
    const launch = await this.app.registry.getOrCreate(LaunchService)
    if ((await launch.getGameProcesses()).length) throw new Error('storage_cleanup_game_running')

    const allowed = new Set(['app-logs', 'game-logs', 'update-packages', 'orphan-versions'])
    const selected = [...new Set(Array.isArray(categories) ? categories.filter(value => typeof value === 'string') : [])]
    const result: FreesCraftStorageCleanupResult = {
      removedBytes: 0,
      removedFiles: 0,
      categories: [],
      orphanVersions: [],
      skipped: selected.filter(category => !allowed.has(category)),
    }

    const emptyDirectory = async (path: string) => {
      if (!path || !existsSync(path)) return
      const info = lstatSync(path)
      if (info.isSymbolicLink() || !info.isDirectory()) return
      const before = await directoryUsage(path)
      for (const entry of readdirSync(path)) {
        rmSync(join(path, entry), { recursive: true, force: true })
      }
      mkdirSync(path, { recursive: true })
      result.removedBytes += before.bytes
      result.removedFiles += before.files
    }

    for (const category of selected) {
      if (!allowed.has(category)) continue
      if (category === 'app-logs') {
        await emptyDirectory(this.getAppDataPath('logs'))
      } else if (category === 'game-logs') {
        await emptyDirectory(this.getGamePath('logs'))
      } else if (category === 'update-packages') {
        await emptyDirectory(join(this.app.host.getPath('downloads'), 'Frees Craft Updates'))
      } else if (category === 'orphan-versions') {
        const instanceService = await this.app.registry.getOrCreate(InstanceService)
        const versionService = await this.app.registry.getOrCreate(VersionService)
        const instanceState = await instanceService.getSharedInstancesState()
        const local = (await versionService.getLocalVersions()).local as Array<{ id: string, path: string, inheritances?: string[] }>
        const versionsRoot = resolve(this.getGamePath('versions'))
        const used = instanceState.instances.flatMap((instance) => {
          const matched = findMatchedVersion(local as any, '', instance.runtime)
          return matched ? [matched.id] : []
        })
        for (const version of computeOrphanVersions(local, used)) {
          const path = resolve(version.path)
          // Only direct children of the versions folder, never symlinks.
          if (dirname(path) !== versionsRoot || !existsSync(path)) continue
          const info = lstatSync(path)
          if (info.isSymbolicLink() || !info.isDirectory()) continue
          const usage = await directoryUsage(path)
          rmSync(path, { recursive: true, force: true })
          result.removedBytes += usage.bytes
          result.removedFiles += usage.files
          result.orphanVersions.push(version.id)
        }
      }
      result.categories.push(category)
    }
    return result
  }

  private async resolveInstanceVersion(instance: { version: string; runtime: any }) {
    const versionService = await this.app.registry.getOrCreate(VersionService)
    await versionService.refreshVersions()
    const local = await versionService.getLocalVersions()
    const matched = findMatchedVersion(local.local, '', instance.runtime)
    if (matched) return matched.id
    const hasLoader = Boolean(
      instance.runtime.fabricLoader ||
      instance.runtime.forge ||
      instance.runtime.neoForged ||
      instance.runtime.quiltLoader)
    if (hasLoader) throw new Error('version_not_installed')
    if (!instance.version) throw new Error('version_not_installed')
    return instance.version
  }

  private async findInstance(instancePath: string) {
    await this.assertInstance(instancePath)
    assertNoPendingPackTransaction(instancePath)
    const instanceService = await this.app.registry.getOrCreate(InstanceService)
    const state = await instanceService.getSharedInstancesState()
    const instance = state.instances.find((candidate) => resolve(candidate.path) === resolve(instancePath))
    if (!instance) throw new Error('instance_not_found')
    return instance
  }

  private loaderNames(runtime: { fabricLoader?: string; forge?: string; neoForged?: string; quiltLoader?: string }) {
    const loaders: string[] = []
    if (runtime.fabricLoader) loaders.push('fabric')
    if (runtime.forge) loaders.push('forge')
    if (runtime.neoForged) loaders.push('neoforge')
    if (runtime.quiltLoader) loaders.push('quilt')
    return loaders
  }

  async launchClient(roomId: string, instancePath: string, accountUserId?: string): Promise<number> {
    await this.initialize()
    await this.assertRoomInstanceReady(roomId, instancePath)
    const instance = await this.findInstance(instancePath)
    return withPackLaunchGuard(instance.path, async () => {
      const runtime = this.serverRuntime
      let server = runtime?.roomId === roomId
        ? { host: '127.0.0.1' as const, port: runtime.gateway.port }
        : undefined
      const remoteHost = this.sessions.list(roomId).find(session => session.role === 'guest' && session.authorized && session.joinPort)
      if (!server && remoteHost?.joinPort) server = { host: '127.0.0.1', port: remoteHost.joinPort }
      if (!server) throw new Error('room_not_reachable')
      const room = this.store.getRoom(roomId)
      const identity = this.store.getIdentity()
      const member = room.manifest.members.find(member => member.deviceId === identity.deviceId)
      if (room.manifest.revokedDeviceIds.includes(identity.deviceId)) throw new Error('room_member_not_authorized')
      if (!member && room.manifest.authMode === 'official-online') throw new Error('room_official_account_binding_required')
      return this.launchResolved(instancePath, server, accountUserId, { authMode: room.manifest.authMode, boundGameName: member?.gameName ?? identity.gameName })
    })
  }

  async launchInstance(instancePath: string, accountUserId?: string): Promise<number> {
    await this.initialize()
    const instance = await this.findInstance(instancePath)
    return withPackLaunchGuard(instance.path, () => this.launchResolved(instancePath, undefined, accountUserId))
  }

  /**
   * Install a runtime satisfying the launcher metadata requirement using the
   * existing vendor catalog and VersionInstallService. Never hardcodes Java 17.
   */
  private async installJavaForRequirement(requirement: string) {
    const installer = await this.app.registry.getOrCreate(VersionInstallService)
    const supported = (await installer.getSupportedMajorJavaVersions())
      .filter(major => Number.isFinite(major) && major > 0)
      .sort((a, b) => a - b)
    const requiredMajor = Number(/\d+/.exec(requirement)?.[0] ?? 0)
    // Prefer the exact requirement; otherwise the smallest version that meets
    // it, so a newer JDK does not silently replace an exact-Java game.
    const major = requiredMajor && supported.includes(requiredMajor)
      ? requiredMajor
      : supported.find(candidate => !requiredMajor || candidate >= requiredMajor)
    if (!major) throw new Error(`java_incompatible:${requirement}`)
    const vendors = await installer.getJavaVendors()
    const vendor = vendors.find(entry => entry.uid && /temurin|adoptium|zulu|corretto|liberica/i.test(entry.uid))
      ?? vendors.find(entry => entry.uid)
    if (!vendor?.uid) throw new Error('java_vendor_unavailable')
    const versions = await installer.getMajorJavaVersionsFromVendor(vendor.uid)
    const entry = versions
      .filter(candidate => Number(/\d+/.exec(candidate.version)?.[0] ?? 0) === major)
      .sort((a, b) => (b.recommended ? 1 : 0) - (a.recommended ? 1 : 0) ||
        String(b.version).localeCompare(String(a.version), undefined, { numeric: true }))[0]
    if (!entry) throw new Error('java_version_unavailable')
    const runtimes = await installer.getJavaRuntimes(vendor.uid, entry.version, entry.sha256)
    const runtime = runtimes.find(candidate => candidate.runtimeUrl)
    if (!runtime) throw new Error('java_runtime_unavailable')
    await installer.install({
      type: 'java',
      vendor: vendor.uid,
      version: entry.version,
      metadataSha256: entry.sha256,
      runtimeUrl: runtime.runtimeUrl,
    })
  }

  private async launchResolved(
    instancePath: string,
    server?: { host: '127.0.0.1'; port: number },
    accountUserId?: string,
    room?: { authMode: 'offline-private' | 'official-online'; boundGameName: string },
  ): Promise<number> {
    await this.assertInstance(instancePath)
    if (this.updateInstalling) throw new Error('update_install_in_progress')
    const instanceService = await this.app.registry.getOrCreate(InstanceService)
    const instanceState = await instanceService.getSharedInstancesState()
    const instance = instanceState.instances.find((candidate) => resolve(candidate.path) === resolve(instancePath))
    if (!instance) throw new Error('instance_not_found')
    const versionService = await this.app.registry.getOrCreate(VersionService)
    const versionId = await this.resolveInstanceVersion(instance)
    const resolvedVersion = await versionService.resolveLocalVersion(versionId).catch(() => undefined)
    if (!resolvedVersion) throw new Error('version_not_installed')
    const javaService = await this.app.registry.getOrCreate(JavaService)
    const settings = await this.app.registry.get(kSettings)
    const preferredJavaPath = instance.java || settings.globalJava || undefined
    let javaState = await javaService.getJavaState()
    let auto = getAutoSelectedJava(
      javaState.all,
      instance.runtime.minecraft,
      instance.runtime.forge || undefined,
      resolvedVersion,
      preferredJavaPath,
    )
    if (!auto.java) {
      await javaService.refreshLocalJava(true)
      javaState = await javaService.getJavaState()
      auto = getAutoSelectedJava(
        javaState.all,
        instance.runtime.minecraft,
        instance.runtime.forge || undefined,
        resolvedVersion,
        preferredJavaPath,
      )
    }
    // Auto-prepare a compatible runtime only when the user did not pin one.
    // A manually selected incompatible Java must stay an explicit error.
    if (!auto.java && !instance.java) {
      await this.installJavaForRequirement(auto.preference.requirement)
      await javaService.refreshLocalJava(true)
      javaState = await javaService.getJavaState()
      auto = getAutoSelectedJava(
        javaState.all,
        instance.runtime.minecraft,
        instance.runtime.forge || undefined,
        resolvedVersion,
        preferredJavaPath,
      )
    }
    if (!auto.java) throw new Error(`java_incompatible:${auto.preference.requirement}`)
    if (instance.java) {
      const manual = await javaService.resolveJava(instance.java)
      if (!manual || !auto.preference.match(manual)) throw new Error(`java_incompatible:${auto.preference.requirement}`)
      auto.java = { ...manual, valid: true }
    }
    const identity = this.store.getIdentity()
    const user = await resolveGameLaunchUser(identity, accountUserId, room, {
      getUser: async id => {
        const service = await this.app.registry.getOrCreate(UserService)
        return (await service.getUserState()).users[id]
      },
      refresh: async id => (await this.app.registry.getOrCreate(UserService)).refreshUser(id, { silent: true, validate: true }),
      hasToken: async user => Boolean(await (await this.app.registry.get(kUserTokenStorage)).get(user)),
    })
    const launchService = await this.app.registry.getOrCreate(LaunchService)
    this.state.clientSet(0, '')
    try {
      // Earlier Frees Craft versions persisted memory bounds without the
      // upstream assignMemory flag. Preserve those explicit overrides.
      const configuredInstance = instance.assignMemory === undefined && (instance.minMemory !== undefined || instance.maxMemory !== undefined)
        ? { ...instance, assignMemory: true as const }
        : instance
      const options = await generateLaunchOptionsWithGlobal(configuredInstance, user, versionId, {
        token: '',
        operationId: `frees-launch-${Date.now()}`,
        side: 'client',
        javaPath: auto.java.path,
        globalEnv: settings.globalEnv,
        globalPrependCommand: settings.globalPrependCommand,
        globalPreExecuteCommand: settings.globalPreExecuteCommand,
        globalVmOptions: settings.globalVmOptions,
        globalJavaPrependCommand: auto.java.prependCommand,
        globalJavaVmOptions: auto.java.vmOptions,
        globalMcOptions: settings.globalMcOptions,
        globalAssignMemory: settings.globalAssignMemory,
        globalMinMemory: settings.globalMinMemory,
        globalMaxMemory: settings.globalMaxMemory,
        globalHideLauncher: settings.globalHideLauncher,
        globalShowLog: settings.globalShowLog,
        globalResolution: settings.globalResolution,
        // Offline room identity remains independent of Minecraft account systems.
        globalDisableAuthlibInjector: true,
        modCount: (() => { try { return readdirSync(join(instance.path, 'mods')).filter(name => name.endsWith('.jar')).length } catch { return 0 } })(),
        track: async (_, operation) => operation(),
        getOrInstallAuthlibInjector: async () => { throw new Error('offline_authlib_not_required') },
      })
      const pid = await launchService.launch({
        ...options,
        server,
        launcherName: 'Frees Craft',
        launcherBrand: 'Frees Craft',
      })
      if (!pid) throw new Error('game_launch_failed')
      this.state.clientSet(pid)
      return pid
    } catch (error) {
      this.state.clientSet(0, errorMessage(error))
      throw error
    }
  }

  async stopRoomServer(): Promise<void> {
    await this.initialize()
    if (!this.serverRuntime) {
      this.state.serverReset()
      return
    }
    const roomId = this.serverRuntime.roomId
    this.state.serverStatusSet('stopping')
    await this.closeServerRuntime()
    this.state.serverReset()
    try {
      const { snapshot, digest } = this.snapshotRoomServerWorld(roomId, '安全停止自动备份')
      this.commitSnapshotToLease(roomId, digest, snapshot.sequence)
    } catch (error) {
      this.app.getLogger('FreesCraftService').warn(`auto snapshot after stop failed: ${errorMessage(error)}`)
    }
  }

  private readIceConfig() {
    try {
      const raw = JSON.parse(readFileSync(this.getAppDataPath('frees-network.json'), 'utf8'))
      return {
        stun: typeof raw?.stun === 'string' ? raw.stun : '',
        turnUrls: typeof raw?.turnUrls === 'string' ? raw.turnUrls : '',
        turnUsername: typeof raw?.turnUsername === 'string' ? raw.turnUsername : '',
      }
    } catch {
      return { stun: '', turnUrls: '', turnUsername: '' }
    }
  }

  async getIceConfig(): Promise<FreesCraftIceConfig> {
    const config = this.readIceConfig()
    const credential = await this.app.secretStorage.get('frees-network', 'turn-credential').catch(() => undefined)
    return { ...config, hasTurnCredential: Boolean(credential) }
  }

  async setIceConfig(input: FreesCraftSetIceConfigInput): Promise<FreesCraftIceConfig> {
    const current = this.readIceConfig()
    const next = {
      stun: input.stun !== undefined ? normalizeIceUrls(input.stun, ['stun', 'stuns']) : current.stun,
      turnUrls: input.turnUrls !== undefined ? normalizeIceUrls(input.turnUrls, ['turn', 'turns']) : current.turnUrls,
      turnUsername: input.turnUsername !== undefined ? sanitizeTurnUsername(input.turnUsername) : current.turnUsername,
    }
    if (input.turnCredential !== undefined) {
      if (input.turnCredential === null || input.turnCredential === '') {
        await this.app.secretStorage.put('frees-network', 'turn-credential', '')
      } else {
        await this.app.secretStorage.put('frees-network', 'turn-credential', validateTurnCredential(input.turnCredential))
      }
    }
    const configPath = this.getAppDataPath('frees-network.json')
    writeFileSync(configPath, JSON.stringify(next, null, 2), { mode: 0o600 })
    try { chmodSync(configPath, 0o600) } catch { /* best effort on platforms without POSIX modes */ }
    return this.getIceConfig()
  }

  private async buildIceServers(): Promise<Array<{ urls: string, username?: string, credential?: string }>> {
    const config = this.readIceConfig()
    const servers: Array<{ urls: string, username?: string, credential?: string }> = []
    // A normal user never has to know or enter a STUN URL.
    for (const urls of (config.stun || DEFAULT_STUN_URLS).split(',').filter(Boolean)) servers.push({ urls })
    if (config.turnUrls) {
      const credential = await this.app.secretStorage.get('frees-network', 'turn-credential').catch(() => undefined)
      for (const urls of config.turnUrls.split(',').filter(Boolean)) {
        servers.push({ urls, username: config.turnUsername || undefined, credential: credential || undefined })
      }
    }
    return servers
  }

  async createOffer(roomId: string): Promise<string> {
    await this.initialize()
    if (this.updateInstalling) throw new Error('update_install_in_progress')
    const room = this.store.getRoom(roomId)
    if (!this.store.summarize(room).canHost) throw new Error('host_not_authorized')
    const network = createProbeLocalNetwork({ bindAddress: '127.0.0.1', connectAddress: '127.0.0.1' })
    const share = this.packShare?.roomId === roomId ? this.packShare : undefined
    const world = this.worldShare?.roomId === roomId ? this.worldShare : undefined
    const worldRoots = world ? [{ prefix: 'world-objects/', root: join(this.worldStore(roomId), 'objects') }] : []
    let session: ManagedSession | undefined
    const manual = createManualPeer({
      identity: this.store.getIdentity(), roomId, initiator: true, localNetwork: network,
      iceServers: await this.buildIceServers(),
      logger: this.sessionLogger(),
      sharedFiles: share || world ? createNodeSharedFiles(share?.instancePath ?? this.getAppDataPath('worlds', roomId), worldRoots) : undefined,
      getSharedManifest: () => this.sharedManifest(roomId),
      onClosed: () => { if (session && this.sessions.isCurrent(session)) void this.closeSessionInternal(session.connectionId).catch(() => {}) },
    })
    session = this.sessions.add({ manual, network, roomId, role: 'host' })
    this.selectedConnectionId = session.connectionId
    this.publishSessions()
    try {
      await manual.start()
      return await withTimeout(manual.localToken, 20_000, 'session_offer_timeout')
    } catch (error) {
      await this.closeSessionInternal(session.connectionId)
      throw error
    }
  }

  async acceptOffer(roomId: string, offerToken: string, inviteCode?: string): Promise<string> {
    await this.initialize()
    if (this.updateInstalling) throw new Error('update_install_in_progress')
    const room = this.store.getRoom(roomId)
    authorizeLocalGuest(room.manifest, this.store.getIdentity(), inviteCode)
    const offerDigest = createHash('sha256').update(offerToken.trim()).digest('hex')
    const existing = this.sessions.list(roomId).find(session => session.role === 'guest' && session.offerDigest === offerDigest)
    if (existing) {
      this.selectedConnectionId = existing.connectionId
      this.publishSessions()
      return withTimeout(existing.manual.localToken, 20_000, 'session_answer_timeout')
    }
    const network = createProbeLocalNetwork({ bindAddress: '127.0.0.1', connectAddress: '127.0.0.1' })
    let session: ManagedSession | undefined
    const manual = createManualPeer({
      identity: this.store.getIdentity(), roomId, initiator: false, localNetwork: network, inviteCode,
      iceServers: await this.buildIceServers(),
      authorizeHost: (remote) => {
        const currentRoom = this.store.getRoom(roomId)
        const member = currentRoom.manifest.members.find(candidate => candidate.deviceId === remote.deviceId)
        return Boolean(member && member.canHost && member.publicKey === remote.publicKey && member.gameName === remote.gameName && !currentRoom.manifest.revokedDeviceIds.includes(remote.deviceId))
      },
      logger: this.sessionLogger(),
      onClosed: () => { if (session && this.sessions.isCurrent(session)) void this.closeSessionInternal(session.connectionId).catch(() => {}) },
    })
    session = this.sessions.add({ manual, network, roomId, role: 'guest' })
    session.offerDigest = offerDigest
    this.selectedConnectionId = session.connectionId
    this.publishSessions()
    try {
      await manual.applyRemote('offer', offerToken)
      const token = await withTimeout(manual.localToken, 20_000, 'session_answer_timeout')
      void this.completeGuestAuth(session)
      return token
    } catch (error) {
      await this.closeSessionInternal(session.connectionId)
      throw error
    }
  }

  async getSessionDiagnostics(connectionId?: string): Promise<FreesCraftSessionDiagnostics | null> {
    await this.initialize()
    const session = this.sessions.get(connectionId ?? this.selectedConnectionId)
    if (!session) return null
    const describe = (value: unknown) => {
      const candidate = typeof value === 'string'
        ? value
        : (value as any)?.candidate
      if (typeof candidate !== 'string') return { type: 'unknown', protocol: 'unknown' }
      const type = / typ (\w+)/.exec(candidate)?.[1] ?? 'unknown'
      const protocol = /a=candidate:\S+ \d+ (\w+)/.exec(candidate)?.[1] ?? 'unknown'
      return { type, protocol: protocol.toLowerCase() }
    }
    let selected: FreesCraftSessionDiagnostics['selected']
    try {
      const pair = await (session.manual as any).peer?.selectedCandidate?.()
      if (pair) {
        const local = describe(pair.local)
        const remote = describe(pair.remote)
        selected = { localType: local.type, remoteType: remote.type, protocol: local.protocol }
      }
    } catch {
      // Diagnostics are best-effort; never fail the session UI.
    }
    const iceConfig = this.readIceConfig()
    const iceServers = (iceConfig.stun || DEFAULT_STUN_URLS).split(',').filter(Boolean).length +
      iceConfig.turnUrls.split(',').filter(Boolean).length
    return {
      connectionId: session.connectionId,
      role: session.role,
      status: session.status,
      remoteGameName: session.remoteGameName ?? '',
      joinPort: session.joinPort ?? 0,
      iceServers,
      selected,
    }
  }

  async applyAnswer(answerToken: string, connectionId?: string): Promise<void> {
    await this.initialize()
    const selected = this.session
    // The main "apply answer" action targets the most recently created host
    // offer, even before it is authorized. Per-session buttons still pass an id.
    const fallbackId = selected?.role === 'host' ? this.selectedConnectionId : undefined
    const session = this.sessions.forAnswer(connectionId ?? fallbackId)
    if (!session.authorized) this.updateSession(session, 'authenticating')
    try {
      await session.manual.applyRemote('answer', answerToken)
      await withTimeout(Promise.all([session.manual.metadata, session.manual.auth]), 30_000, 'session_auth_timeout')
      if (!this.sessions.isCurrent(session)) throw new Error('session_closed')
      const auth = await session.manual.auth
      const authorization = authorizePeer(this.store.getRoom(session.roomId).manifest, auth, { inviteCode: auth.remoteInvite ?? undefined })
      this.sessions.bindAuthenticated(session, auth.remote)
      session.remoteOfflineUuid = auth.remote.offlineUuid
      session.provisional = authorization.provisional
      this.updateSession(session, 'authorized')
      // Fold a verified invitee into the signed member list. Only the owner can
      // sign a manifest, so a non-owner host leaves the peer provisional.
      if (authorization.provisional) {
        const current = this.store.getRoom(session.roomId)
        if (current.state.localRole === 'owner') {
          try {
            this.store.addMember(session.roomId, authorization.member)
          } catch (error) {
            if (!/member_already_exists/.test(errorMessage(error))) throw error
          }
          await this.reload()
        }
      }
      // An authenticated peer may now fetch the signed room/pack/world manifest.
      this.shareRoomManifest(session.roomId)
    } catch (error) {
      // A duplicate/conflicting token must not tear down an already valid member.
      if (!session.authorized) await this.closeSessionInternal(session.connectionId)
      else this.updateSession(session, 'authorized', errorMessage(error))
      throw error
    }
  }

  async closeSession(connectionId?: string): Promise<void> {
    await this.initialize()
    const selected = connectionId ?? this.selectedConnectionId
    if (selected) await this.closeSessionInternal(selected)
  }

  async getHostStatus(roomId: string): Promise<FreesCraftHostStatus | null> {
    await this.initialize()
    const room = this.store.getRoom(roomId)
    const lease = loadHostLease(this.getAppDataPath(), roomId)
    if (!lease) return null
    const holder = room.manifest.members.find((member) => member.deviceId === lease.holderDeviceId)
    return {
      term: lease.term,
      holderDeviceId: lease.holderDeviceId,
      holderGameName: holder?.gameName,
      committedSnapshotDigest: lease.committedSnapshotDigest,
      committedSequence: lease.committedSequence,
      updatedAt: lease.updatedAt,
    }
  }

  async claimInitialHost(roomId: string, confirm: boolean): Promise<FreesCraftHostStatus> {
    await this.initialize()
    if (!confirm) throw new Error('host_claim_not_confirmed')
    const room = this.store.getRoom(roomId)
    const summary = this.store.summarize(room)
    if (!summary.canHost) throw new Error('host_not_authorized')
    // Initial authority belongs to the room owner only. Invited hosts must go
    // through a signed handoff from the current holder.
    if (summary.localRole !== 'owner') throw new Error('host_initial_claim_owner_only')
    if (hasReleasedHostLease(this.getAppDataPath(), roomId)) {
      throw new Error('host_initial_claim_consumed')
    }
    const existing = loadHostLease(this.getAppDataPath(), roomId)
    if (existing) throw new Error('host_lease_already_exists')
    const identity = this.store.getIdentity()
    const lease = createHostLease(roomId, identity, room.manifest.revision)
    saveHostLease(this.getAppDataPath(), lease)
    return {
      term: lease.term,
      holderDeviceId: lease.holderDeviceId,
      holderGameName: identity.gameName,
      committedSnapshotDigest: lease.committedSnapshotDigest,
      committedSequence: lease.committedSequence,
      updatedAt: lease.updatedAt,
    }
  }

  async prepareHandoff(roomId: string, targetDeviceId: string) {
    await this.initialize()
    if (this.serverRuntime) throw new Error('server_still_running')
    const identity = this.store.getIdentity()
    const room = this.store.getRoom(roomId)
    const lease = loadHostLease(this.getAppDataPath(), roomId)
    if (!lease || lease.holderDeviceId !== identity.deviceId) throw new Error('host_not_holder')
    const summary = this.store.summarize(room)
    if (!summary.canHost && summary.localRole !== 'owner') throw new Error('host_not_authorized')
    const target = room.manifest.members.find((member) =>
      member.deviceId === targetDeviceId &&
      member.canHost &&
      !room.manifest.revokedDeviceIds.includes(member.deviceId))
    if (!target) throw new Error('handoff_target_not_authorized')
    const created = this.snapshotRoomServerWorld(roomId, '移交前最终快照')
    const proposal = createHandoffProposal(
      lease,
      identity,
      { deviceId: target.deviceId, publicKey: target.publicKey },
      created.digest,
      created.snapshot.sequence,
    )
    // The final signed snapshot and the proposal travel over the authenticated
    // peer channel, so the target never has to copy a token for the normal path.
    this.worldShare = { roomId, snapshot: created.snapshot, digest: created.digest }
    this.handoffShare = { roomId, proposal }
    const manifest = this.sharedManifest(roomId)
    if (manifest) for (const session of this.sessions.list(roomId)) session.manual.share(manifest)
    return {
      token: encodeHandoffToken(proposal),
      snapshot: this.mapSnapshot(created.snapshot, created.digest),
    }
  }

  /** Target side: pull the verified proposal + final snapshot and sign acceptance. */
  async acceptHandoffFromPeer(roomId: string) {
    await this.initialize()
    const session = this.roomSession(roomId)
    if (!session || session.role !== 'guest') throw new Error('handoff_requires_guest_session')
    if (!session.authorized) throw new Error('session_not_authenticated')
    await withTimeout(session.manual.auth, 30_000, 'session_not_authenticated')
    const shared = await withTimeout(session.manual.fetchShare(), 30_000, 'handoff_share_timeout')
    const proposal = (shared as any)?.freesHandoff?.proposal as HandoffProposal | undefined
    if (!proposal) throw new Error('handoff_proposal_missing')
    if (proposal.roomId !== roomId) throw new Error('handoff_room_mismatch')
    verifyHandoffProposal(proposal)
    const identity = this.store.getIdentity()
    if (proposal.toDeviceId !== identity.deviceId || proposal.toPublicKey !== identity.publicKey) {
      throw new Error('handoff_not_for_this_device')
    }
    // The acceptance path requires the final snapshot objects locally; sync and
    // verify them before signing anything.
    await this.syncWorldSnapshot(roomId)
    const result = await this.acceptHandoff(encodeHandoffToken(proposal))
    this.handoffShare = { roomId, certificate: decodeHandoffToken<HandoffCertificate>(result.token) }
    const manifest = this.sharedManifest(roomId)
    if (manifest) session.manual.share(manifest)
    return result
  }

  /** Old host side: pull the signed certificate and persist the release. */
  async finalizeHandoffFromPeer(roomId: string) {
    await this.initialize()
    const session = this.roomSession(roomId)
    if (!session || session.role !== 'host') throw new Error('handoff_requires_host_session')
    if (!session.authorized) throw new Error('session_not_authenticated')
    const shared = await withTimeout(session.manual.fetchShare(), 30_000, 'handoff_share_timeout')
    const certificate = (shared as any)?.freesHandoff?.certificate as HandoffCertificate | undefined
    if (!certificate) throw new Error('handoff_certificate_missing')
    // Peer data is untrusted input: verify its signature and binding before it
    // reaches finalization, which verifies again.
    verifyHandoff(certificate)
    if (certificate.roomId !== roomId) throw new Error('handoff_room_mismatch')
    if (certificate.fromDeviceId !== this.store.getIdentity().deviceId) throw new Error('handoff_not_from_this_device')
    const result = await this.finalizeHandoff(roomId, encodeHandoffToken(certificate))
    // The old host is no longer the authority: stop advertising its snapshot.
    if (this.worldShare?.roomId === roomId) this.worldShare = undefined
    this.handoffShare = {
      roomId,
      release: decodeHandoffToken<HandoffRelease & { authority?: HostAuthorityProof }>(result.token),
    }
    const manifest = this.sharedManifest(roomId)
    if (manifest) for (const member of this.sessions.list(roomId)) member.manual.share(manifest)
    return result
  }

  /** Target side: pull the signed release and activate the new term. */
  async activateHandoffFromPeer(roomId: string) {
    await this.initialize()
    const session = this.roomSession(roomId)
    if (!session || session.role !== 'guest') throw new Error('handoff_requires_guest_session')
    if (!session.authorized) throw new Error('session_not_authenticated')
    const shared = await withTimeout(session.manual.fetchShare(), 30_000, 'handoff_share_timeout')
    const release = (shared as any)?.freesHandoff?.release as (HandoffRelease & { authority?: HostAuthorityProof }) | undefined
    if (!release) throw new Error('handoff_release_missing')
    // Verify the release signature and target binding before activation, which
    // verifies the full lease/authority chain again.
    verifyHandoffRelease(release)
    if (release.certificate.roomId !== roomId) throw new Error('handoff_room_mismatch')
    if (release.certificate.toDeviceId !== this.store.getIdentity().deviceId) throw new Error('handoff_not_for_this_device')
    const status = await this.activateHandoff(encodeHandoffToken(release))
    if (this.handoffShare?.roomId === roomId) this.handoffShare = undefined
    return status
  }

  async acceptHandoff(token: string) {
    await this.initialize()
    const proposal = decodeHandoffToken<HandoffProposal>(token)
    verifyHandoffProposal(proposal)
    const identity = this.store.getIdentity()
    if (proposal.toDeviceId !== identity.deviceId || proposal.toPublicKey !== identity.publicKey) {
      throw new Error('handoff_not_for_this_device')
    }
    const room = this.store.getRoom(proposal.roomId)
    const member = room.manifest.members.find((candidate) => candidate.deviceId === identity.deviceId)
    if (!member) throw new Error('handoff_member_missing')
    if (!listWorldSnapshots(this.worldStore(proposal.roomId)).some((snapshot) => snapshot.digest === proposal.finalSnapshotDigest)) {
      throw new Error('handoff_snapshot_missing')
    }
    const certificate = signHandoffProposal(proposal, identity)
    return {
      token: encodeHandoffToken(certificate),
      roomId: certificate.roomId,
      nextTerm: certificate.nextTerm,
      snapshotDigest: certificate.finalSnapshotDigest,
      snapshotSequence: certificate.finalSequence,
    }
  }

  async finalizeHandoff(roomId: string, token: string) {
    await this.initialize()
    if (this.serverRuntime) throw new Error('server_still_running')
    const identity = this.store.getIdentity()
    const certificate = decodeHandoffToken<HandoffCertificate>(token)
    verifyHandoff(certificate)
    if (certificate.roomId !== roomId) throw new Error('handoff_room_mismatch')
    if (certificate.fromDeviceId !== identity.deviceId || certificate.fromPublicKey !== identity.publicKey) {
      throw new Error('handoff_not_from_this_device')
    }
    const lease = loadHostLease(this.getAppDataPath(), roomId)
    if (!lease || lease.holderDeviceId !== identity.deviceId || lease.term !== certificate.previousTerm) {
      throw new Error('host_lease_stale')
    }
    if (!listWorldSnapshots(this.worldStore(roomId)).some((snapshot) => snapshot.digest === certificate.finalSnapshotDigest)) {
      throw new Error('handoff_snapshot_missing')
    }
    const release = createHandoffRelease(certificate, lease, identity)
    const authority = loadHostAuthority(this.getAppDataPath(), roomId)
    if (!authority) throw new Error('host_authority_history_required')
    deleteHostLease(this.getAppDataPath(), roomId)
    const releaseWithAuthority = { ...release, authority: { initialLease: authority.initialLease, history: authority.history } }
    return { token: encodeHandoffToken(releaseWithAuthority), roomId, nextTerm: certificate.nextTerm }
  }

  async activateHandoff(token: string) {
    await this.initialize()
    const release = decodeHandoffToken<HandoffRelease & { authority?: HostAuthorityProof }>(token)
    verifyHandoffRelease(release)
    const identity = this.store.getIdentity()
    const certificate = release.certificate
    if (certificate.toDeviceId !== identity.deviceId || certificate.toPublicKey !== identity.publicKey) {
      throw new Error('handoff_not_for_this_device')
    }
    const room = this.store.getRoom(certificate.roomId)
    const member = room.manifest.members.find((candidate) => candidate.deviceId === identity.deviceId)
    if (!member) throw new Error('handoff_member_missing')
    if (!listWorldSnapshots(this.worldStore(certificate.roomId)).some((snapshot) => snapshot.digest === certificate.finalSnapshotDigest)) {
      throw new Error('handoff_snapshot_missing')
    }
    const existing = loadHostLease(this.getAppDataPath(), certificate.roomId)
    if (existing) throw new Error('host_lease_already_exists')
    if (!member.canHost || room.manifest.revokedDeviceIds.includes(member.deviceId)) throw new Error('host_not_authorized')
    const authority = release.authority ?? loadHostAuthority(this.getAppDataPath(), certificate.roomId)
    if (!authority) throw new Error('host_authority_history_required')
    verifyHostAuthorityProof(room.manifest, release.previousLease, authority)
    const next = completeHandoff(release.previousLease, certificate, identity)
    saveHostLease(this.getAppDataPath(), next, release, authority)
    return {
      term: next.term,
      holderDeviceId: next.holderDeviceId,
      holderGameName: identity.gameName,
      committedSnapshotDigest: next.committedSnapshotDigest,
      committedSequence: next.committedSequence,
      updatedAt: next.updatedAt,
    }
  }

  async listWorlds(instancePath: string): Promise<Array<{ name: string }>> {
    await this.initialize()
    await this.assertInstance(instancePath)
    const saves = resolve(instancePath, 'saves')
    try {
      return readdirSync(saves, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
        .map((entry) => ({ name: entry.name }))
        .sort((a, b) => a.name.localeCompare(b.name))
    } catch {
      return []
    }
  }

  async listSnapshots(roomId: string): Promise<FreesCraftSnapshotSummary[]> {
    await this.initialize()
    this.store.getRoom(roomId)
    return this.mapSnapshots(roomId)
  }

  async createSnapshot(
    roomId: string,
    instancePath: string,
    worldName: string,
    note: string,
    confirmedStopped: boolean,
  ): Promise<FreesCraftSnapshotCreateResult> {
    await this.initialize()
    if (!confirmedStopped) throw new Error('server_must_be_stopped')
    await this.assertInstance(instancePath)
    const room = this.store.getRoom(roomId)
    const summary = this.store.summarize(room)
    if (!summary.canBackup && summary.localRole !== 'owner') throw new Error('backup_not_authorized')
    const worldDir = this.resolveWorldDir(instancePath, worldName)
    const existing = listWorldSnapshots(this.backupStore(roomId))
    const latest = existing[0]
    const created = createWorldSnapshot({
      sourceDir: worldDir,
      storeDir: this.backupStore(roomId),
      roomId,
      sequence: (latest?.sequence ?? 0) + 1,
      parentDigest: latest?.digest ?? null,
      packDigest: room.manifest.packDigest,
      host: this.store.getIdentity(),
      note: note.trim().slice(0, 200) || undefined,
    })
    return { snapshot: this.mapSnapshot(created.snapshot, created.digest) }
  }

  async shareWorldSnapshot(roomId: string): Promise<FreesCraftSnapshotSummary> {
    await this.initialize()
    const room = this.store.getRoom(roomId)
    const summary = this.store.summarize(room)
    if (!summary.canHost && summary.localRole !== 'owner') throw new Error('host_not_authorized')
    const latest = listWorldSnapshots(this.worldStore(roomId))[0]
    if (!latest) throw new Error('snapshot_not_found')
    const snapshot = readSnapshot(latest.file)
    verifySnapshot(this.worldStore(roomId), snapshot, true)
    this.worldShare = { roomId, snapshot, digest: latest.digest }
    const manifest = this.sharedManifest(roomId)
    if (manifest) for (const session of this.sessions.list(roomId)) session.manual.share(manifest)
    return this.mapSnapshot(snapshot, latest.digest)
  }

  async syncWorldSnapshot(roomId: string): Promise<FreesCraftSnapshotSummary> {
    await this.initialize()
    const session = this.roomSession(roomId)
    if (!session) throw new Error('session_not_started')
    const room = this.store.getRoom(roomId)
    await withTimeout(session.manual.auth, 30_000, 'session_not_authenticated')
    const shared = await withTimeout(session.manual.fetchShare(), 30_000, 'pack_share_timeout') as any
    const world = shared?.freesWorld as {
      digest?: string
      snapshot?: SignedWorldSnapshot
      lease?: ReturnType<typeof loadHostLease>
      proof?: HostAuthorityProof
      history?: SignedWorldSnapshot[]
    } | undefined
    const snapshot = world?.snapshot
    if (!snapshot) throw new Error('world_share_missing')
    verifySnapshotManifest(snapshot)
    const digest = snapshotDigest(snapshot)
    if (world?.digest && world.digest !== digest) throw new Error('world_digest_mismatch')
    if (snapshot.roomId !== roomId) throw new Error('world_room_mismatch')
    if (snapshot.packDigest !== room.manifest.packDigest) throw new Error('world_pack_mismatch')
    const authorized = room.manifest.members.some((member) =>
      member.publicKey === snapshot.hostPublicKey &&
      member.canHost &&
      !room.manifest.revokedDeviceIds.includes(member.deviceId))
    if (!authorized) throw new Error('world_host_not_authorized')
    const store = this.worldStore(roomId)
    const localLatest = listWorldSnapshots(store)[0]
    const authority = loadHostAuthority(this.getAppDataPath(), roomId)
    const history = (world?.history ?? []).filter(entry => !localLatest || entry.sequence > localLatest.sequence)
    verifyAuthoritativeSnapshot({ room: room.manifest, lease: world?.lease ?? undefined, proof: world?.proof, snapshot, previous: localLatest, history, minimumTerm: authority?.highestObservedTerm })
    // NOTE: observed authority is persisted only AFTER all world objects are
    // downloaded and verified below. A snapshot whose objects are missing must
    // not be recorded as complete/recoverable state.
    const objects = join(store, 'objects')
    mkdirSync(objects, { recursive: true, mode: 0o700 })
    const tempDir = join(store, '.transfer')
    mkdirSync(tempDir, { recursive: true, mode: 0o700 })
    let tempFile = ''
    try {
      for (const file of snapshot.files) {
        if (!/^[a-f0-9]{64}$/.test(file.sha256) || file.bytes < 0 || file.bytes > 2 * 1024 * 1024 * 1024) {
          throw new Error('world_object_invalid')
        }
        const target = join(objects, file.sha256.slice(0, 2), file.sha256)
        if (existsSync(target) && statSync(target).size === file.bytes && hashFile(target, 'sha256') === file.sha256) continue
        mkdirSync(join(objects, file.sha256.slice(0, 2)), { recursive: true, mode: 0o700 })
        tempFile = join(tempDir, `${file.sha256}.part`)
        rmSync(tempFile, { force: true })
        const stream = createWriteStream(tempFile, { mode: 0o600 })
        const overflow = Promise.withResolvers<never>()
        let received = 0
        const sink = {
          write: (data: ArrayBuffer) => {
            received += data.byteLength
            if (received > file.bytes) {
              overflow.reject(new Error('world_object_too_large'))
              return false
            }
            return stream.write(Buffer.from(data))
          },
          end: () => stream.end(),
          destroy: (error: Error) => stream.destroy(error),
          onDrain: (listener: () => void) => { stream.once('drain', listener) },
        }
        try {
          await Promise.race([
            session.manual.downloadShared(`world-objects/${file.sha256.slice(0, 2)}/${file.sha256}`, sink as any),
            overflow.promise,
          ])
        } catch (error) {
          stream.destroy()
          session.manual.close()
          throw error
        }
        await new Promise<void>((resolveDone, rejectDone) => {
          stream.once('finish', resolveDone)
          stream.once('error', rejectDone)
        })
        if (statSync(tempFile).size !== file.bytes || hashFile(tempFile, 'sha256') !== file.sha256) {
          throw new Error(`world_object_verify_failed:${file.sha256}`)
        }
        renameSync(tempFile, target)
        tempFile = ''
      }
      verifySnapshot(store, snapshot, true)
      // All world objects are now present and verified. Only after this point
      // may the observed remote authority be persisted: an interrupted
      // download must leave no record implying the snapshot is recoverable.
      if (world?.proof && world.lease) {
        observeHostAuthority(this.getAppDataPath(), { room: room.manifest, lease: world.lease, proof: world.proof, snapshot, previous: localLatest, history, minimumTerm: authority?.highestObservedTerm })
      }
      const snapshotDir = join(store, 'snapshots')
      mkdirSync(snapshotDir, { recursive: true, mode: 0o700 })
      for (const manifest of [...history, snapshot]) {
        const manifestDigest = snapshotDigest(manifest)
        const file = join(snapshotDir, `${String(manifest.sequence).padStart(8, '0')}-${manifestDigest.slice(0, 16)}.json`)
        if (!existsSync(file)) {
          const staging = file + '.part'
          writeFileSync(staging, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 })
          renameSync(staging, file)
        }
      }
      rmSync(tempDir, { recursive: true, force: true })
      return this.mapSnapshot(snapshot, digest)
    } catch (error) {
      if (tempFile) rmSync(tempFile, { force: true })
      throw error
    }
  }

  async createServerSnapshot(
    roomId: string,
    note: string,
    confirmedStopped: boolean,
  ): Promise<FreesCraftSnapshotCreateResult> {
    await this.initialize()
    if (!confirmedStopped) throw new Error('server_must_be_stopped')
    if (this.serverRuntime) throw new Error('server_still_running')
    const room = this.store.getRoom(roomId)
    const summary = this.store.summarize(room)
    if (!summary.canBackup && summary.localRole !== 'owner') throw new Error('backup_not_authorized')
    const created = this.snapshotRoomServerWorld(roomId, note)
    this.commitSnapshotToLease(roomId, created.digest, created.snapshot.sequence)
    return { snapshot: this.mapSnapshot(created.snapshot, created.digest) }
  }

  async restoreServerSnapshot(
    roomId: string,
    snapshotDigest: string,
    confirmRestore: boolean,
  ): Promise<{ backup?: string }> {
    await this.initialize()
    if (!confirmRestore) throw new Error('restore_not_confirmed')
    if (this.serverRuntime) throw new Error('server_still_running')
    const room = this.store.getRoom(roomId)
    const summary = this.store.summarize(room)
    if (!summary.canHost && summary.localRole !== 'owner') throw new Error('host_not_authorized')
    const match = listWorldSnapshots(this.worldStore(roomId)).find((snapshot) => snapshot.digest === snapshotDigest)
    if (!match) throw new Error('snapshot_not_found')
    return restoreWorldSnapshot({
      snapshotFile: match.file,
      storeDir: this.worldStore(roomId),
      targetDir: this.serverWorldDir(roomId),
      keepBackup: true,
    })
  }

  async restoreSnapshot(
    roomId: string,
    snapshotDigest: string,
    instancePath: string,
    worldName: string,
    confirmRestore: boolean,
  ): Promise<{ backup?: string }> {
    await this.initialize()
    if (!confirmRestore) throw new Error('restore_not_confirmed')
    await this.assertInstance(instancePath)
    const room = this.store.getRoom(roomId)
    const summary = this.store.summarize(room)
    if (!summary.canHost && summary.localRole !== 'owner') throw new Error('host_not_authorized')
    const store = [this.worldStore(roomId), this.backupStore(roomId)].find(dir => listWorldSnapshots(dir).some(snapshot => snapshot.digest === snapshotDigest))
    if (!store) throw new Error('snapshot_not_found')
    const match = listWorldSnapshots(store).find(snapshot => snapshot.digest === snapshotDigest)
    if (!match) throw new Error('snapshot_not_found')
    const worldDir = this.resolveWorldDir(instancePath, worldName)
    return restoreWorldSnapshot({
      snapshotFile: match.file,
      storeDir: store,
      targetDir: worldDir,
      keepBackup: true,
    })
  }

  async joinWithInvite(code: string): Promise<FreesCraftJoinResult> {
    await this.initialize()
    const joined = this.store.joinWithInvite(code.trim())
    await this.reload()
    return {
      room: mapSummary(this.store.summarize(joined.room)),
      member: mapMember(joined.member),
      provisional: joined.provisional,
    }
  }

  async leaveRoom(roomId: string): Promise<void> {
    await this.initialize()
    await this.sessions.closeRoom(roomId)
    this.publishSessions()
    this.store.leaveRoom(roomId)
    await this.reload()
  }

  private async completeGuestAuth(session: ManagedSession) {
    try {
      this.updateSession(session, 'authenticating')
      await withTimeout(Promise.all([session.manual.metadata, session.manual.auth]), 30_000, 'session_auth_timeout')
      if (!this.sessions.isCurrent(session)) return
      const auth = await session.manual.auth
      authorizeHost(this.store.getRoom(session.roomId).manifest, auth)
      this.sessions.bindAuthenticated(session, auth.remote)
      session.remoteOfflineUuid = auth.remote.offlineUuid
      // Guest receives a local proxy; authenticated host cannot open arbitrary
      // outbound TCP connections to services on this device.
      session.network.setConnectOverride('127.0.0.1', 0)
      session.network.setAuthorized()
      this.updateSession(session, 'authorized')
      // The host registers us in a new signed manifest right after auth.
      void this.syncRoomManifestFromPeer(session).catch(() => {})
      void session.manual.proxyPort.then((port) => {
        if (!this.sessions.isCurrent(session) || !session.authorized) return
        session.joinPort = port
        this.publishSessions()
      }).catch(() => {})
    } catch (error) {
      if (this.sessions.isCurrent(session)) await this.closeSessionInternal(session.connectionId).catch(() => {})
      if (!this.sessions.list().length) this.state.sessionStatusSet('failed', errorMessage(error))
    }
  }

  private async closeServerRuntime() {
    const runtime = this.serverRuntime
    this.serverRuntime = undefined
    if (!runtime) return
    await runtime.gateway.close().catch(() => {})
    for (const session of this.sessions.list(runtime.roomId)) {
      const gateway = session.gateway
      session.gateway = undefined
      session.network.setConnectOverride('127.0.0.1', 0)
      await gateway?.close().catch(() => {})
    }
    await runtime.process.stop(30_000).catch(() => 0)
  }

  private async startGuestGateway(session: ManagedSession) {
    if (!this.sessions.isCurrent(session) || !session.authorized || session.role !== 'host' || session.gateway) return
    const runtime = this.serverRuntime
    if (!runtime || runtime.roomId !== session.roomId) return
    const gateway = await startLoginGateway({
      expectedGameName: session.remoteGameName!, upstreamHost: '127.0.0.1', upstreamPort: this.state.serverPort,
      listenHost: '127.0.0.1', listenPort: 0,
    })
    if (!this.sessions.isCurrent(session) || this.serverRuntime !== runtime || !session.authorized || session.gateway) {
      await gateway.close()
      return
    }
    session.gateway = gateway
    session.network.setConnectOverride('127.0.0.1', gateway.port)
    session.network.setAuthorized()
    session.manual.sendLan(gateway.port, this.store.getRoom(session.roomId).manifest.name)
  }

  private roomSession(roomId: string) {
    const selected = this.session
    if (selected?.roomId === roomId && selected.authorized) return selected
    const candidates = this.sessions.list(roomId).filter(session => session.authorized)
    if (candidates.length > 1) throw new Error('session_connection_id_required')
    return candidates[0]
  }

  private updateSession(session: ManagedSession, status: ManagedSession['status'], error = '') {
    if (!this.sessions.isCurrent(session)) return
    session.status = status
    session.error = error
    this.publishSessions()
  }

  private publishSessions() {
    if (!this.session) this.selectedConnectionId = this.sessions.list().at(-1)?.connectionId ?? ''
    this.state.sessionsSet(this.sessions.list().map(session => ({
      connectionId: session.connectionId, roomId: session.roomId, role: session.role, status: session.status,
      remoteDeviceId: session.remoteDeviceId ?? '', remoteGameName: session.remoteGameName ?? '', remoteOfflineUuid: session.remoteOfflineUuid ?? '',
      provisional: session.provisional ?? false, joinPort: session.joinPort ?? 0, error: session.error ?? '',
    })), this.selectedConnectionId)
    const selected = this.session
    this.state.sessionReset()
    if (!selected) return
    this.state.sessionPeerSet({ roomId: selected.roomId, role: selected.role, remoteDeviceId: selected.remoteDeviceId ?? '', remoteGameName: selected.remoteGameName ?? '', remoteOfflineUuid: selected.remoteOfflineUuid ?? '', provisional: selected.provisional ?? false })
    this.state.sessionStatusSet(selected.status, selected.error)
    this.state.sessionJoinSet(selected.joinPort ?? 0, this.store.getRoom(selected.roomId).manifest.name)
  }

  private async closeSessionInternal(connectionId: string) {
    try { await this.sessions.close(connectionId) } finally { this.publishSessions() }
  }

  private sessionLogger() {
    const logger = this.app.getLogger('FreesCraftSession')
    return {
      emit(event: { level: string; event: string }) {
        if (event.event.includes('description') || event.event.includes('candidate')) return
        logger.log(`${event.level} ${event.event}`)
      },
    }
  }

  private backupStore(roomId: string) {
    return this.getAppDataPath('rooms', roomId, 'backups')
  }

  private worldStore(roomId: string) {
    return this.getAppDataPath('worlds', roomId)
  }

  private ensurePackShare(roomId: string) {
    if (this.packShare?.roomId === roomId) return
    const pack = this.store.latestPack(roomId)
    const source = this.store.getPackSource(roomId)
    if (!pack || !source) return
    try {
      const resolved = realpathSync(resolve(source))
      if (existsSync(join(resolved, 'instance.json'))) {
        this.packShare = { roomId, instancePath: resolved, pack }
      }
    } catch {
      // A removed source instance is not silently recreated; publishing again is required.
    }
  }

  private shareRoomManifest(roomId: string) {
    const manifest = this.sharedManifest(roomId)
    if (manifest) for (const session of this.sessions.list(roomId)) session.manual.share(manifest)
  }

  /** Pull a newer owner-signed room manifest over an authenticated peer. */
  private async syncRoomManifestFromPeer(session: ManagedSession, attempts = 6) {
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        const shared = await withTimeout(session.manual.fetchShare(), 8_000, 'room_share_timeout') as any
        const manifest = shared?.freesRoom as SignedRoomManifest | undefined
        if (manifest) {
          this.store.adoptRoomManifest(session.roomId, manifest)
          await this.reload()
          return
        }
      } catch {
        // Manifest may not be shared yet while the host signs the join.
      }
      await new Promise(resolve => setTimeout(resolve, 500))
    }
  }

  private sharedManifest(roomId: string) {
    const share = this.packShare?.roomId === roomId ? this.packShare : undefined
    const world = this.worldShare?.roomId === roomId ? this.worldShare : undefined
    const handoff = this.handoffShare?.roomId === roomId ? this.handoffShare : undefined
    const room = this.store.getRoom(roomId)
    const files: Array<{ path: string; size: number; hashes: { sha256: string } }> = []
    if (share) {
      for (const file of share.pack.files) {
        files.push({ path: file.path, size: file.bytes, hashes: { sha256: file.sha256 } })
      }
    }
    if (world) {
      for (const file of world.snapshot.files) {
        files.push({
          path: `world-objects/${file.sha256.slice(0, 2)}/${file.sha256}`,
          size: file.bytes,
          hashes: { sha256: file.sha256 },
        })
      }
    }
    return {
      runtime: { minecraft: share?.pack.minecraft ?? '1.20.1' },
      files,
      fingerprint: share ? packDigest(share.pack) : world?.digest,
      freesRoom: room.manifest,
      ...(share ? { freesPack: share.pack } : {}),
      ...(world ? { freesWorld: { digest: world.digest, snapshot: world.snapshot, lease: loadHostLease(this.getAppDataPath(), roomId), proof: loadHostAuthority(this.getAppDataPath(), roomId), history: listWorldSnapshots(this.worldStore(roomId)).filter(entry => entry.sequence < world.snapshot.sequence).sort((a, b) => a.sequence - b.sequence).map(entry => readSnapshot(entry.file)) } } : {}),
      ...(handoff ? { freesHandoff: handoff } : {}),
    } as any
  }

  private applyPackToServer(pack: SignedPackManifest, serverDir: string) {
    const share = this.packShare
    if (!share || share.roomId !== pack.roomId) {
      this.app.getLogger('FreesCraftService').warn('server pack files skipped: pack source instance is not prepared')
      return
    }
    const sourceRoot = realpathSync(share.instancePath)
    const targetRoot = realpathSync(serverDir)
    // Only content directories may reach the server. Launcher-managed files
    // (server.properties, eula, ops/whitelist/bans, jars) are never pack input.
    const allowed = ['mods/', 'config/', 'defaultconfigs/', 'kubejs/', 'scripts/', 'datapacks/', 'structures/']
    for (const file of pack.files) {
      if (file.side === 'client') continue
      if (!allowed.some((prefix) => file.path.startsWith(prefix))) continue
      const source = resolve(sourceRoot, file.path)
      if (!source.startsWith(sourceRoot + sep) || !existsSync(source)) continue
      if (lstatSync(source).isSymbolicLink()) continue
      if (statSync(source).size !== file.bytes || hashFile(source, 'sha256') !== file.sha256) continue
      const target = this.packTargetPath(targetRoot, file.path)
      if (existsSync(target) && statSync(target).size === file.bytes && hashFile(target, 'sha256') === file.sha256) {
        continue
      }
      copyFileSync(source, target)
    }
  }

  private async resolveServerJava(runtime: { minecraft: string; forge?: string }) {
    const javaService = await this.app.registry.getOrCreate(JavaService)
    const versionService = await this.app.registry.getOrCreate(VersionService)
    const resolved = await versionService.resolveLocalVersion(runtime.minecraft).catch(() => undefined)
    let state = await javaService.getJavaState()
    let auto = getAutoSelectedJava(state.all, runtime.minecraft, runtime.forge, resolved)
    if (!auto.java) {
      await javaService.refreshLocalJava(true)
      state = await javaService.getJavaState()
      auto = getAutoSelectedJava(state.all, runtime.minecraft, runtime.forge, resolved)
    }
    if (!auto.java) throw new Error(`java_incompatible:${auto.preference.requirement}`)
    return auto.java.path
  }

  private packTargetPath(rootReal: string, relative: string) {
    if (!relative || relative.length > 512 || relative.includes('\u0000') || relative.includes('\\') || relative.startsWith('/')) {
      throw new Error('pack_path_invalid')
    }
    const parts = relative.split('/')
    if (parts.some((part) =>
      !part ||
      part === '.' ||
      part === '..' ||
      /^\.+$/.test(part) ||
      part !== part.trim() ||
      part.endsWith('.'))) {
      throw new Error('pack_path_invalid')
    }
    let current = rootReal
    for (let index = 0; index < parts.length - 1; index++) {
      current = join(current, parts[index])
      if (existsSync(current)) {
        const stat = lstatSync(current)
        if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error('pack_path_escape')
      } else {
        mkdirSync(current, { mode: 0o700 })
      }
    }
    const target = join(current, parts[parts.length - 1])
    if (existsSync(target) && lstatSync(target).isSymbolicLink()) throw new Error('pack_path_escape')
    if (!target.startsWith(rootReal + sep)) throw new Error('pack_path_escape')
    // symlink swaps can happen between the lstat checks above and the rename;
    // verify the canonical parent is still inside the instance root.
    const realParent = realpathSync(dirname(target))
    if (realParent !== rootReal && !realParent.startsWith(rootReal + sep)) {
      throw new Error('pack_path_escape')
    }
    return target
  }

  private snapshotRoomServerWorld(roomId: string, note: string) {
    const room = this.store.getRoom(roomId)
    const lease = loadHostLease(this.getAppDataPath(), roomId)
    if (!lease || lease.holderDeviceId !== this.store.getIdentity().deviceId) throw new Error('host_lease_required')
    const proof = loadHostAuthority(this.getAppDataPath(), roomId)
    if (!proof) throw new Error('host_authority_history_required')
    verifyHostAuthorityProof(room.manifest, lease, proof)
    const worldDir = this.serverWorldDir(roomId)
    if (!existsSync(join(worldDir, 'level.dat'))) throw new Error('server_world_missing')
    const existing = listWorldSnapshots(this.worldStore(roomId))
    const latest = existing[0]
    return createWorldSnapshot({
      sourceDir: worldDir,
      storeDir: this.worldStore(roomId),
      roomId,
      sequence: (latest?.sequence ?? 0) + 1,
      parentDigest: latest?.digest ?? null,
      packDigest: room.manifest.packDigest,
      host: this.store.getIdentity(),
      hostTerm: lease.term,
      membershipEpoch: lease.membershipEpoch,
      note: note.trim().slice(0, 200) || undefined,
    })
  }

  private serverWorldDir(roomId: string) {
    const serverDir = this.getAppDataPath('rooms', roomId, 'server')
    const propertiesFile = join(serverDir, 'server.properties')
    if (!existsSync(serverDir) || !existsSync(propertiesFile)) throw new Error('server_not_prepared')
    let levelName = 'world'
    for (const line of readFileSync(propertiesFile, 'utf8').split(/\r?\n/)) {
      if (line.startsWith('level-name=')) levelName = line.slice('level-name='.length).trim()
    }
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(levelName) || levelName === '.' || levelName === '..') {
      throw new Error('world_name_invalid')
    }
    const serverReal = realpathSync(serverDir)
    const candidate = resolve(serverReal, levelName)
    if (!candidate.startsWith(serverReal + sep)) throw new Error('world_path_escape')
    if (existsSync(candidate)) {
      if (lstatSync(candidate).isSymbolicLink()) throw new Error('world_name_invalid')
      const worldReal = realpathSync(candidate)
      if (!worldReal.startsWith(serverReal + sep)) throw new Error('world_path_escape')
      return worldReal
    }
    return candidate
  }

  private commitSnapshotToLease(roomId: string, digest: string, sequence: number) {
    const identity = this.store.getIdentity()
    const lease = loadHostLease(this.getAppDataPath(), roomId)
    if (!lease || lease.holderDeviceId !== identity.deviceId || sequence <= lease.committedSequence) return
    saveHostLease(this.getAppDataPath(), updateCommittedSnapshot(lease, identity, digest, sequence))
  }

  private mapSnapshots(roomId: string): FreesCraftSnapshotSummary[] {
    return [
      ...listWorldSnapshots(this.worldStore(roomId)).map(snapshot => ({ ...snapshot, kind: 'authoritative' as const })),
      ...listWorldSnapshots(this.backupStore(roomId)).map(snapshot => ({ ...snapshot, kind: 'backup' as const })),
    ].map((snapshot) => ({
      kind: snapshot.kind,
      digest: snapshot.digest,
      sequence: snapshot.sequence,
      parentDigest: snapshot.parentDigest,
      files: snapshot.files,
      bytes: snapshot.bytes,
      createdAt: snapshot.createdAt,
      note: snapshot.note,
    }))
  }

  private mapSnapshot(snapshot: SignedWorldSnapshot, digest: string): FreesCraftSnapshotSummary {
    return {
      digest,
      sequence: snapshot.sequence,
      parentDigest: snapshot.parentDigest,
      files: snapshot.files.length,
      bytes: snapshot.files.reduce((sum, file) => sum + file.bytes, 0),
      createdAt: snapshot.createdAt,
      note: snapshot.note,
    }
  }

  private resolveWorldDir(instancePath: string, worldName: string) {
    if (!worldName || worldName.length > 128 || /[\u0000\/\\]/.test(worldName) || worldName === '.' || worldName === '..') {
      throw new Error('world_name_invalid')
    }
    const saves = resolve(instancePath, 'saves')
    if (!existsSync(saves)) throw new Error('world_saves_missing')
    const savesReal = realpathSync(saves)
    const candidate = resolve(savesReal, worldName)
    if (!candidate.startsWith(savesReal + sep)) throw new Error('world_path_escape')
    if (existsSync(candidate)) {
      const stat = lstatSync(candidate)
      if (stat.isSymbolicLink()) throw new Error('world_name_invalid')
      const worldReal = realpathSync(candidate)
      if (!worldReal.startsWith(savesReal + sep)) throw new Error('world_path_escape')
      return worldReal
    }
    return candidate
  }

  private async assertRoomInstanceReady(roomId: string, instancePath: string) {
    const room = this.store.getRoom(roomId)
    const manifest = this.store.latestPack(roomId)
    if (!manifest) throw new Error('pack_not_published')
    const instance = await this.findInstance(instancePath)
    return assertRoomPackReady({ instancePath, manifest, roomId, ownerPublicKey: room.manifest.ownerPublicKey, expectedDigest: room.manifest.packDigest, runtime: instance.runtime })
  }

  private async assertInstance(instancePath: string) {
    const resolved = resolve(instancePath)
    const instances = await this.app.registry.getOrCreate(InstanceService)
    const state = await instances.getSharedInstancesState()
    if (!state.instances.some((instance) => resolve(instance.path) === resolved)) {
      throw new Error('instance_not_found')
    }
  }

  private async reload() {
    const identity = mapIdentity(this.store.getPublicIdentity())
    const list = this.store.listRooms()
    this.state.identitySet(identity)
    this.state.roomsSet(list.rooms.map((room) => mapSummary(room)), list.invalid)
    this.state.initializedSet(true)
    this.state.needsSetupSet(this.store.needsSetup())
  }
}

function memoryBudget(ratio: number, minMax: number, maxMax: number) {
  const totalMb = Math.max(2048, Math.floor(totalmem() / 1024 / 1024))
  const max = Math.max(minMax, Math.min(maxMax, Math.floor((totalMb * ratio) / 256) * 256))
  return { min: Math.min(512, max), max }
}

function serverMemoryBudget() {
  return memoryBudget(0.15, 512, 4096)
}

async function freeTcpPort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolveListen())
  })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()))
  return port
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

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function mapPack(pack: SignedPackManifest): FreesCraftPackSummary {
  return {
    roomId: pack.roomId,
    revision: pack.revision,
    digest: packDigest(pack),
    parentDigest: pack.parentDigest,
    minecraft: pack.minecraft,
    loader: pack.loader,
    files: pack.files.map((file) => ({
      path: file.path,
      sha256: file.sha256,
      bytes: file.bytes,
      side: file.side,
      required: file.required,
      redistribution: file.redistribution,
    })),
    bytes: pack.files.reduce((sum, file) => sum + file.bytes, 0),
    createdAt: pack.createdAt,
  }
}

function mapIdentity(identity: ReturnType<FreesCraftStore['getPublicIdentity']>): FreesCraftIdentity {
  return {
    deviceId: identity.deviceId,
    gameName: identity.gameName,
    displayName: identity.displayName,
    offlineUuid: identity.offlineUuid,
    publicKey: identity.publicKey,
  }
}

function mapSummary(summary: RoomSummary): FreesCraftRoomSummary {
  return {
    roomId: summary.roomId,
    name: summary.name,
    revision: summary.revision,
    authMode: summary.authMode,
    ownerDeviceId: summary.ownerDeviceId,
    memberCount: summary.memberCount,
    role: summary.role,
    canHost: summary.canHost,
    canBackup: summary.canBackup,
    packDigest: summary.packDigest,
    updatedAt: summary.updatedAt,
    localRole: summary.localRole,
    provisional: summary.provisional,
  }
}

function mapMember(member: RoomMember): FreesCraftMember {
  return {
    deviceId: member.deviceId,
    publicKey: member.publicKey,
    gameName: member.gameName,
    offlineUuid: member.offlineUuid,
    displayName: member.displayName,
    role: member.role,
    canHost: member.canHost,
    canBackup: member.canBackup,
    inviteId: member.inviteId,
  }
}

function mapMemberInput(member: FreesCraftMember): RoomMember {
  if (!member || typeof member !== 'object') throw new Error('member_invalid')
  return {
    deviceId: member.deviceId,
    publicKey: member.publicKey,
    gameName: member.gameName,
    offlineUuid: member.offlineUuid,
    displayName: member.displayName,
    role: member.role,
    canHost: member.canHost,
    canBackup: member.canBackup,
    inviteId: member.inviteId,
  }
}

function mapInvite(invite: StoredInvite, includeCode: boolean): FreesCraftInviteSummary {
  return {
    inviteId: invite.inviteId,
    createdAt: invite.createdAt,
    expiresAt: invite.expiresAt,
    revoked: invite.revoked,
    code: includeCode ? invite.code : undefined,
  }
}

function mapDetail(room: StoredRoom, includeCodes: boolean, localDeviceId: string): FreesCraftRoomDetail {
  const local = room.manifest.members.find((member) => member.deviceId === localDeviceId)
  return {
    summary: mapSummary({
      roomId: room.manifest.roomId,
      name: room.manifest.name,
      revision: room.manifest.revision,
      authMode: room.manifest.authMode,
      ownerDeviceId: room.manifest.members.find((member) => member.role === 'owner')?.deviceId ?? '',
      memberCount: room.manifest.members.length,
      role: local?.role ?? 'member',
      canHost: local?.canHost ?? false,
      canBackup: local?.canBackup ?? false,
      packDigest: room.manifest.packDigest,
      updatedAt: room.manifest.updatedAt,
      localRole: room.state.localRole,
      provisional: room.state.provisional ?? false,
    }),
    rules: room.manifest.rules,
    hostPolicy: room.manifest.hostPolicy,
    members: room.manifest.members.map(mapMember),
    invites: room.state.invites.map((invite) => mapInvite(invite, includeCodes)),
    createdAt: room.manifest.createdAt,
    updatedAt: room.manifest.updatedAt,
    ownerPublicKey: room.manifest.ownerPublicKey,
    revokedDeviceIds: room.manifest.revokedDeviceIds,
    revokedInviteIds: room.manifest.revokedInviteIds,
  }
}
