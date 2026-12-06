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
  type ProbeLocalNetwork,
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
import { dirname, join, resolve, sep } from 'node:path'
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
import { getInstanceLoaderVersions, type InstanceLoader } from './instanceLoaders'
import { resolveGameLaunchUser } from './gameLaunchUser'
import { UserService, kUserTokenStorage } from '~/user'
import { ExposeServiceKey, ServiceStateManager, StatefulService } from '~/service'

@ExposeServiceKey(FreesCraftServiceKey)
export class FreesCraftService extends StatefulService<FreesCraftState> implements IFreesCraftService {
  private readonly store: FreesCraftStore
  private session: { manual: ManualPeer; network: ProbeLocalNetwork; roomId: string } | undefined
  private packShare: { roomId: string; instancePath: string; pack: SignedPackManifest } | undefined
  private worldShare: { roomId: string; snapshot: SignedWorldSnapshot; digest: string } | undefined
  private serverRuntime: {
    roomId: string
    process: ServerProcess
    gateway: LoginGateway
    guestGateways: LoginGateway[]
    players: Set<string>
    logs: string[]
  } | undefined
  private pendingGuest: { roomId: string; gameName: string; manual: ManualPeer } | undefined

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
    const room = this.store.getRoom(roomId)
    return mapDetail(room, room.state.localRole === 'owner', this.store.getPublicIdentity().deviceId)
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
    return mapSummary(this.store.summarize(room))
  }

  async revokeMember(roomId: string, deviceId: string): Promise<FreesCraftRoomSummary> {
    await this.initialize()
    const room = this.store.revokeMember(roomId, deviceId)
    await this.reload()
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
    await this.reload()
    return { pack: mapPack(pack), skipped: scan.skipped }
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
    if (this.session?.roomId === roomId) {
      const manifest = this.sharedManifest(roomId)
      if (manifest) this.session.manual.share(manifest)
    }
    return mapPack(pack)
  }

  async syncPackFromPeer(roomId: string, instancePath: string): Promise<FreesCraftPackDiff> {
    await this.initialize()
    await this.assertInstance(instancePath)
    const session = this.session
    if (!session || session.roomId !== roomId) throw new Error('session_not_started')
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
    let tempFile = ''
    try {
      await withTimeout(session.manual.auth, 30_000, 'session_not_authenticated')
      const shared = await withTimeout(session.manual.fetchShare(), 30_000, 'pack_share_timeout')
      const signed = (shared as unknown as { freesPack?: SignedPackManifest } | undefined)?.freesPack
      if (!signed) throw new Error('pack_share_missing')
      verifyPack(signed)
      if (signed.ownerPublicKey !== room.manifest.ownerPublicKey) throw new Error('pack_owner_mismatch')
      if (packDigest(signed) !== room.manifest.packDigest) throw new Error('pack_digest_mismatch')
      if (signed.roomId !== roomId) throw new Error('pack_room_mismatch')

      const rootReal = realpathSync(resolve(instancePath))
      const diff = diffPackCore(signed, scanPackDirectory(instancePath))
      const transfer = diff.entries.filter((entry) => entry.action === 'missing' || entry.action === 'update')
      const totalBytes = transfer.reduce((sum, entry) => sum + entry.bytes, 0)
      if (totalBytes > 16 * 1024 * 1024 * 1024) throw new Error('pack_transfer_too_large')
      this.state.packTransferSet({
        packTransferStatus: 'transferring',
        packTransferFiles: transfer.length,
        packTransferTotalBytes: totalBytes,
      })
      const temporaryDir = join(rootReal, '.frees-transfer')
      mkdirSync(temporaryDir, { recursive: true, mode: 0o700 })
      let doneBytes = 0
      let doneFiles = 0
      for (const entry of transfer) {
        if (!entry.sha256 || entry.bytes < 0 || entry.bytes > 2 * 1024 * 1024 * 1024) {
          throw new Error('pack_file_invalid')
        }
        const target = this.packTargetPath(rootReal, entry.path)
        tempFile = join(temporaryDir, `${entry.sha256}.part`)
        rmSync(tempFile, { force: true })
        const stream = createWriteStream(tempFile, { mode: 0o600 })
        const overflow = Promise.withResolvers<never>()
        let received = 0
        const sink = {
          write: (data: ArrayBuffer) => {
            received += data.byteLength
            // Never trust the manifest size for the disk budget: a malicious
            // host can send more bytes than it announced.
            if (received > entry.bytes || doneBytes + received > 16 * 1024 * 1024 * 1024) {
              overflow.reject(new Error('pack_received_too_large'))
              return false
            }
            return stream.write(Buffer.from(data))
          },
          end: () => stream.end(),
          destroy: (error: Error) => stream.destroy(error),
          onDrain: (listener: () => void) => { stream.once('drain', listener) },
        }
        this.state.packTransferSet({ packTransferFile: entry.path })
        try {
          await Promise.race([session.manual.downloadShared(entry.path, sink as any), overflow.promise])
        } catch (error) {
          stream.destroy()
          session.manual.close()
          throw error
        }
        await new Promise<void>((resolveDone, rejectDone) => {
          stream.once('finish', resolveDone)
          stream.once('error', rejectDone)
        })
        if (statSync(tempFile).size !== entry.bytes || hashFile(tempFile, 'sha256') !== entry.sha256) {
          throw new Error(`pack_file_verify_failed:${entry.path}`)
        }
        renameSync(tempFile, target)
        tempFile = ''
        doneBytes += entry.bytes
        doneFiles += 1
        this.state.packTransferSet({ packTransferBytes: doneBytes, packTransferFiles: doneFiles })
      }
      rmSync(temporaryDir, { recursive: true, force: true })
      const finalDiff = diffPackCore(signed, scanPackDirectory(instancePath))
      this.state.packTransferSet({
        packTransferStatus: 'done',
        packTransferFile: '',
        packTransferBytes: doneBytes,
        packTransferError: '',
      })
      return this.mapDiff(finalDiff)
    } catch (error) {
      if (tempFile) rmSync(tempFile, { force: true })
      this.state.packTransferSet({
        packTransferStatus: 'failed',
        packTransferError: errorMessage(error),
      })
      throw error
    }
  }

  async startRoomServer(roomId: string, confirmed: boolean): Promise<void> {
    await this.initialize()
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
    const minecraft = pack?.minecraft ?? '1.20.1'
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
      this.serverRuntime = { roomId, process: server, gateway, guestGateways: [], players, logs }
      this.state.serverInfoSet({ roomId, pid: server.pid ?? 0, port, gatewayPort: gateway.port })
      this.state.serverStatusSet('running')
      if (this.pendingGuest?.roomId === roomId) {
        const guest = this.pendingGuest
        this.pendingGuest = undefined
        await this.startGuestGateway(roomId, guest.gameName, guest.manual).catch((error) => {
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
      limit: Math.max(1, Math.min(20, limit)),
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

  async installMarket(
    projectType: 'mod' | 'resourcepack' | 'shader',
    instancePath: string,
    projectId: string,
  ): Promise<string[]> {
    await this.initialize()
    const instance = await this.findInstance(instancePath)
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(projectId)) throw new Error('mod_project_invalid')
    const modrinth = await this.app.registry.getOrCreate(ModrinthV2Client)
    const versions = await modrinth.getProjectVersions(projectId, {
      loaders: projectType === 'mod' ? this.loaderNames(instance.runtime) : undefined,
      gameVersions: instance.runtime.minecraft ? [instance.runtime.minecraft] : undefined,
    })
    const version = versions.find((candidate) => candidate.files?.length)
    if (!version) throw new Error('mod_version_unavailable')
    const file = version.files[0]
    const target = projectType === 'mod'
      ? InstanceModsService
      : projectType === 'resourcepack'
        ? InstanceResourcePackService
        : InstanceShaderPacksService
    const resourceService = await this.app.registry.getOrCreate(target)
    return resourceService.installFromMarket({
      market: MarketType.Modrinth,
      instancePath: instance.path,
      version: { versionId: version.id, filename: file.filename },
    })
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

  async exportModpack(instancePath: string): Promise<{ path?: string; skipped: number }> {
    await this.initialize()
    const instance = await this.findInstance(instancePath)
    const manifestService = await this.app.registry.getOrCreate(InstanceManifestService)
    const manifest = await manifestService.getInstanceManifest({ path: instance.path })
    const allowed = ['mods/', 'config/', 'defaultconfigs/', 'kubejs/', 'scripts/', 'resourcepacks/', 'shaderpacks/', 'datapacks/', 'structures/']
    const files = manifest.files
      .map((file) => file.path)
      .filter((path) => allowed.some((prefix) => path.startsWith(prefix)))
    const modpackService = await this.app.registry.getOrCreate(ModpackService)
    const result = await modpackService.exportModpack({
      name: instance.name || 'Frees Craft Instance',
      version: '1.0.0',
      author: 'Frees Craft',
      gameVersion: instance.version || instance.runtime.minecraft,
      files: files.map((path) => ({ path })),
      instancePath: instance.path,
      destinationDirectory: this.app.host.getPath('downloads'),
      emitModrinth: true,
    })
    return { path: result.modrinth, skipped: result.skippedFiles?.length ?? 0 }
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
    const runtime = this.serverRuntime
    let server = runtime?.roomId === roomId
      ? { host: '127.0.0.1' as const, port: runtime.gateway.port }
      : undefined
    if (!server &&
      this.session?.roomId === roomId &&
      this.state.sessionRole === 'guest' &&
      this.state.sessionStatus === 'authorized' &&
      this.state.sessionJoinPort > 0) {
      server = { host: '127.0.0.1', port: this.state.sessionJoinPort }
    }
    if (!server) throw new Error('room_not_reachable')
    const room = this.store.getRoom(roomId)
    const identity = this.store.getIdentity()
    const member = room.manifest.members.find(member => member.deviceId === identity.deviceId)
    if (room.manifest.revokedDeviceIds.includes(identity.deviceId)) throw new Error('room_member_not_authorized')
    if (!member && room.manifest.authMode === 'official-online') throw new Error('room_official_account_binding_required')
    // An authorized invitation session may be provisional until the owner
    // republishes its member list. Its offline identity was checked at admission.
    return this.launchResolved(instancePath, server, accountUserId, { authMode: room.manifest.authMode, boundGameName: member?.gameName ?? identity.gameName })
  }

  async launchInstance(instancePath: string, accountUserId?: string): Promise<number> {
    await this.initialize()
    return this.launchResolved(instancePath, undefined, accountUserId)
  }

  private async launchResolved(
    instancePath: string,
    server?: { host: '127.0.0.1'; port: number },
    accountUserId?: string,
    room?: { authMode: 'offline-private' | 'official-online'; boundGameName: string },
  ): Promise<number> {
    await this.assertInstance(instancePath)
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

  async createOffer(roomId: string): Promise<string> {
    await this.initialize()
    const room = this.store.getRoom(roomId)
    const summary = this.store.summarize(room)
    if (!summary.canHost) throw new Error('host_not_authorized')
    await this.closeSessionInternal()
    const network = createProbeLocalNetwork({ bindAddress: '127.0.0.1', connectAddress: '127.0.0.1' })
    const share = this.packShare?.roomId === roomId ? this.packShare : undefined
    const world = this.worldShare?.roomId === roomId ? this.worldShare : undefined
    const worldRoots = world
      ? [{ prefix: 'world-objects/', root: join(this.worldStore(roomId), 'objects') }]
      : []
    const shareRoot = share?.instancePath ?? this.getAppDataPath('worlds', roomId)
    const manual = createManualPeer({
      identity: this.store.getIdentity(),
      roomId,
      initiator: true,
      localNetwork: network,
      icePort: 35_565,
      logger: this.sessionLogger(),
      sharedFiles: share || world ? createNodeSharedFiles(shareRoot, worldRoots) : undefined,
      getSharedManifest: () => this.sharedManifest(roomId),
    })
    this.session = { manual, network, roomId }
    this.state.sessionReset()
    this.state.sessionRoomSet(roomId, 'host')
    this.state.sessionStatusSet('offering')
    try {
      await manual.start()
      return await withTimeout(manual.localToken, 20_000, 'session_offer_timeout')
    } catch (error) {
      await this.closeSessionInternal()
      this.state.sessionStatusSet('failed', errorMessage(error))
      throw error
    }
  }

  async acceptOffer(roomId: string, offerToken: string, inviteCode?: string): Promise<string> {
    await this.initialize()
    const room = this.store.getRoom(roomId)
    authorizeLocalGuest(room.manifest, this.store.getIdentity(), inviteCode)
    await this.closeSessionInternal()
    const network = createProbeLocalNetwork({ bindAddress: '127.0.0.1', connectAddress: '127.0.0.1' })
    const manual = createManualPeer({
      identity: this.store.getIdentity(),
      roomId,
      initiator: false,
      localNetwork: network,
      icePort: 35_566,
      inviteCode,
      authorizeHost: (remote) => {
        const member = room.manifest.members.find((candidate) => candidate.deviceId === remote.deviceId)
        return Boolean(
          member &&
          member.canHost &&
          member.publicKey === remote.publicKey &&
          member.gameName === remote.gameName &&
          !room.manifest.revokedDeviceIds.includes(remote.deviceId),
        )
      },
      logger: this.sessionLogger(),
    })
    this.session = { manual, network, roomId }
    this.state.sessionReset()
    this.state.sessionRoomSet(roomId, 'guest')
    this.state.sessionStatusSet('answering')
    try {
      await manual.applyRemote('offer', offerToken)
      const token = await withTimeout(manual.localToken, 20_000, 'session_answer_timeout')
      void this.completeGuestAuth(room.manifest, manual)
      return token
    } catch (error) {
      await this.closeSessionInternal()
      this.state.sessionStatusSet('failed', errorMessage(error))
      throw error
    }
  }

  async applyAnswer(answerToken: string): Promise<void> {
    await this.initialize()
    const session = this.session
    if (!session) throw new Error('session_not_started')
    this.state.sessionStatusSet('authenticating')
    try {
      await session.manual.applyRemote('answer', answerToken)
      await withTimeout(Promise.all([session.manual.metadata, session.manual.auth]), 30_000, 'session_auth_timeout')
      const auth = await session.manual.auth
      const roomRecord = this.store.getRoom(session.roomId)
      const authorization = authorizePeer(roomRecord.manifest, auth, {
        inviteCode: auth.remoteInvite ?? undefined,
      })
      this.state.sessionPeerSet({
        roomId: session.roomId,
        role: 'host',
        remoteDeviceId: auth.remote.deviceId,
        remoteGameName: auth.remote.gameName,
        remoteOfflineUuid: auth.remote.offlineUuid,
        provisional: authorization.provisional,
      })
      this.state.sessionStatusSet('authorized')
      await this.startGuestGateway(session.roomId, auth.remote.gameName, session.manual).catch((error) => {
        this.app.getLogger('FreesCraftService').warn(`guest gateway failed: ${errorMessage(error)}`)
      })
    } catch (error) {
      this.state.sessionStatusSet('failed', errorMessage(error))
      throw error
    }
  }

  async closeSession(): Promise<void> {
    await this.initialize()
    await this.closeSessionInternal()
    this.state.sessionReset()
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
    return {
      token: encodeHandoffToken(proposal),
      snapshot: this.mapSnapshot(created.snapshot, created.digest),
    }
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
    deleteHostLease(this.getAppDataPath(), roomId)
    return { token: encodeHandoffToken(release), roomId, nextTerm: certificate.nextTerm }
  }

  async activateHandoff(token: string) {
    await this.initialize()
    const release = decodeHandoffToken<HandoffRelease>(token)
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
    const next = completeHandoff(release.previousLease, certificate, identity)
    saveHostLease(this.getAppDataPath(), next)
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
    const existing = listWorldSnapshots(this.worldStore(roomId))
    const latest = existing[0]
    const created = createWorldSnapshot({
      sourceDir: worldDir,
      storeDir: this.worldStore(roomId),
      roomId,
      sequence: (latest?.sequence ?? 0) + 1,
      parentDigest: latest?.digest ?? null,
      packDigest: room.manifest.packDigest,
      host: this.store.getIdentity(),
      note: note.trim().slice(0, 200) || undefined,
    })
    this.commitSnapshotToLease(roomId, created.digest, created.snapshot.sequence)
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
    if (this.session?.roomId === roomId) {
      const manifest = this.sharedManifest(roomId)
      if (manifest) this.session.manual.share(manifest)
    }
    return this.mapSnapshot(snapshot, latest.digest)
  }

  async syncWorldSnapshot(roomId: string): Promise<FreesCraftSnapshotSummary> {
    await this.initialize()
    const session = this.session
    if (!session || session.roomId !== roomId) throw new Error('session_not_started')
    const room = this.store.getRoom(roomId)
    await withTimeout(session.manual.auth, 30_000, 'session_not_authenticated')
    const shared = await withTimeout(session.manual.fetchShare(), 30_000, 'pack_share_timeout') as any
    const world = shared?.freesWorld as {
      digest?: string
      snapshot?: SignedWorldSnapshot
      lease?: ReturnType<typeof loadHostLease>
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
    if (world?.lease) {
      verifyLease(world.lease)
      if (world.lease.roomId !== roomId) throw new Error('world_lease_room_mismatch')
      if (world.lease.holderPublicKey !== snapshot.hostPublicKey) throw new Error('world_lease_holder_mismatch')
      if (snapshot.sequence < world.lease.committedSequence) throw new Error('world_snapshot_before_lease')
      const localLease = loadHostLease(this.getAppDataPath(), roomId)
      if (localLease && localLease.term > world.lease.term) throw new Error('world_lease_stale')
    }
    const store = this.worldStore(roomId)
    const localLatest = listWorldSnapshots(store)[0]
    if (localLatest && localLatest.digest !== digest) {
      if (snapshot.sequence < localLatest.sequence) throw new Error('world_snapshot_rollback')
      // Same sequence with a different digest is equivocation/forking.
      if (snapshot.sequence === localLatest.sequence) throw new Error('world_snapshot_fork')
      if (snapshot.parentDigest !== localLatest.digest) throw new Error('world_snapshot_fork')
    }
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
      const snapshotDir = join(store, 'snapshots')
      mkdirSync(snapshotDir, { recursive: true, mode: 0o700 })
      const snapshotFile = join(snapshotDir, `${String(snapshot.sequence).padStart(8, '0')}-${digest.slice(0, 16)}.json`)
      if (!existsSync(snapshotFile)) {
        writeFileSync(snapshotFile, `${JSON.stringify(snapshot, null, 2)}\n`, { mode: 0o600 })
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
    const match = listWorldSnapshots(this.worldStore(roomId)).find((snapshot) => snapshot.digest === snapshotDigest)
    if (!match) throw new Error('snapshot_not_found')
    const worldDir = this.resolveWorldDir(instancePath, worldName)
    return restoreWorldSnapshot({
      snapshotFile: match.file,
      storeDir: this.worldStore(roomId),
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
    this.store.leaveRoom(roomId)
    await this.reload()
  }

  private async completeGuestAuth(manifest: SignedRoomManifest, manual: ManualPeer) {
    try {
      this.state.sessionStatusSet('authenticating')
      await withTimeout(Promise.all([manual.metadata, manual.auth]), 30_000, 'session_auth_timeout')
      const auth = await manual.auth
      const host = authorizeHost(manifest, auth)
      this.state.sessionPeerSet({
        roomId: manifest.roomId,
        role: 'guest',
        remoteDeviceId: auth.remote.deviceId,
        remoteGameName: auth.remote.gameName,
        remoteOfflineUuid: auth.remote.offlineUuid,
        provisional: false,
      })
      void host
      this.state.sessionStatusSet('authorized')
      // The host advertises its per-guest gateway port once the server is up;
      // the peer creates a loopback proxy that the client can join.
      void manual.proxyPort.then((port) => {
        this.state.sessionJoinSet(port, manifest.name)
      }).catch(() => {})
    } catch (error) {
      this.state.sessionStatusSet('failed', errorMessage(error))
    }
  }

  private async closeServerRuntime() {
    const runtime = this.serverRuntime
    this.serverRuntime = undefined
    this.pendingGuest = undefined
    if (!runtime) return
    await runtime.gateway.close().catch(() => {})
    for (const gateway of runtime.guestGateways) await gateway.close().catch(() => {})
    await runtime.process.stop(30_000).catch(() => 0)
  }

  private async startGuestGateway(roomId: string, gameName: string, manual: ManualPeer) {
    const runtime = this.serverRuntime
    if (!runtime || runtime.roomId !== roomId) {
      this.pendingGuest = { roomId, gameName, manual }
      return
    }
    const gateway = await startLoginGateway({
      expectedGameName: gameName,
      upstreamHost: '127.0.0.1',
      upstreamPort: this.state.serverPort,
      listenHost: '127.0.0.1',
      listenPort: 0,
    })
    runtime.guestGateways.push(gateway)
    manual.sendLan(gateway.port, this.store.getRoom(roomId).manifest.name)
  }

  private async closeSessionInternal() {
    const session = this.session
    this.session = undefined
    if (session) {
      session.manual.close()
      await session.network.dispose()
    }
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

  private worldStore(roomId: string) {
    return this.getAppDataPath('worlds', roomId)
  }

  private sharedManifest(roomId: string) {
    const share = this.packShare?.roomId === roomId ? this.packShare : undefined
    const world = this.worldShare?.roomId === roomId ? this.worldShare : undefined
    if (!share && !world) return undefined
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
      ...(share ? { freesPack: share.pack } : {}),
      ...(world ? { freesWorld: { digest: world.digest, snapshot: world.snapshot, lease: loadHostLease(this.getAppDataPath(), roomId) } } : {}),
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
    return listWorldSnapshots(this.worldStore(roomId)).map((snapshot) => ({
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
