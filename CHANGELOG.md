# Changelog

## 0.1.0-alpha.17 — 2026-12-17（候选，未发布）

- 在首页、实例与房间启动后提供跨页准备栏，按请求取消；共享下载不中断，已开始创建进程的请求不能再撤销。修正固定 Java、版本约束与下载参数、日志尾部及房间错误 PID 显示。
- 安装时检查分段传输、写入结果和 Fabric / Quilt 版本元数据；本地导入整合包与市场安装共用依赖安装流程。
- 删除实例前保护单人存档；导入世界先暂存；批量启停模组冲突回滚；修正 ZIP 缓存与房间包同步中断处理。
- 修正新实例首页空白、安装筛选失效、跨实例资源写入与下载历史；更新检查统一走本项目渠道，安装前重新验签并校验文件。
- 统一桌面 CI 与发布前回归测试范围，新增 [对照与手工验收说明](docs/15-pcl2-acceptance.md)。

## 0.1.0-alpha.16 — 2026-12-08

- Sidebar: manual collapse now hides brand, group, nav, account and version
  text like the narrow responsive layout; icons stay visible and centered, the
  toggle remains usable, and expanding restores the 212px sidebar. Verified in
  a real Electron window at 1200px, 1470px fullscreen and a 700px viewport.
- Same-host multiplayer: each guest's TCP bridge asks the OS for a free
  loopback port instead of binding the host's advertised gateway port; the
  production adapter reports the actual assigned port, and the proxy stays
  loopback-only. Two isolated clients on one Mac now enter the same real
  Fabric server through distinct ports.
- Room packs no longer include volatile `instance.json`; legacy manifests that
  still list it are tolerated. Previously XMCL's path/playtime rewrite made a
  pack permanently "not ready" and could overwrite a peer's local path.
- Guests with no local pack manifest fetch the owner-signed pack from the
  authenticated host, verify the room digest, persist it, then create/install
  the room instance. Guests with no selected instance may now enter directly.
- Verified end-to-end on real Electron/JVM: host and guest authenticated,
  Fabric server running, host and `Frees_5d22` both joined the game; guest
  auto-created `P0 测试世界 · 房间` and used a dynamic proxy port.
- User's own large modpack path is still not provided: recorded as blocked,
  not claimed playable. Cross-device/public-network play remains unverified.

## 0.1.0-alpha.15 — 2026-12-07

- Room pack publishing now reads `instance.runtime` instead of undefined
  top-level fields; Fabric/Forge/NeoForge packs are no longer mislabeled as
  vanilla and the server/client loader check passes.
- The published pack source instance is persisted and restored after restart;
  the host room page selects it automatically, so entering the world no longer
  fails with `pack_sync_requires_host` or binds the wrong instance.
- Guests without a compatible instance get a room-specific instance created and
  installed from the signed pack metadata, then sync the pack before launch.
- Applying an answer targets the most recently created host offer even when
  multiple sessions exist; joined invites are marked consumed.
- Verified in two isolated clients: authenticated sessions, owner-signed member
  registration (host and guest both show 2 members), and a real Fabric server
  reaching "Done" with the host client joining the world. Cross-device proxy
  entry remains to be verified on a second machine.

## 0.1.0-alpha.14 — 2026-12-07

- P0 crash fix: production renderer crashed on the game library with
  `AnyVersionPredicate is not defined`. The minifier dropped the class while
  keeping `new AnyVersionPredicate`; the wildcard range now uses a module
  constant, and releases run a renderer-bundle guard for the dangling class.
- P0 native packaging: macOS x64 and Linux ARM64 build on matching native
  runners; cross-built x64 macOS embedded an arm64 node_datachannel that failed
  to load at runtime.
- P0 launch verification on real Electron/JVM: Minecraft 1.20.1 vanilla, a
  Fabric 0.16.14 instance and the imported Fabric pack all reached the main
  menu with correct Java 17 arm64 arguments on macOS ARM64.
- P0 member registration: a verified invitee is folded into the owner-signed
  room manifest on authenticated join, the new manifest is shared over P2P,
  guests adopt newer revisions, and the room page refreshes members/sessions
  when the revision changes.
- Java: launching without a compatible runtime now installs the matching
  vendor/runtime from metadata instead of failing with `java_incompatible`
  (manual incompatible overrides remain an explicit error).
- Update install rejects assets for the wrong platform/arch.

## 0.1.0-alpha.13 — 2026-12-07

- First end-to-end automated public release completed for alpha.12: main push
  triggered required checks, three-platform builds from one SHA, Ed25519
  signing, anonymous asset verification and publication as a prerelease.
- Multiplayer diagnostics: candidate-pair type/protocol and ICE server count
  (no addresses), plus clearer connection-code copy/steps and mapped timeouts.
- Top bar now distinguishes "新版本" from "新版本已下载" so users know the
  verified package is ready without reopening settings.
- Built-in STUN list covered by tests; ICE config file forced to 0600.
- Release builds are now native per architecture (macOS x64 on an Intel runner,
  Linux ARM64 on an ARM runner). Cross-built x64 macOS bundles previously
  embedded an arm64 `node_datachannel.node` and failed at runtime.

## 0.1.0-alpha.12 — 2026-12-07

- Multiplayer: STUN is now actually passed into manual peer creation. A built-in
  public STUN list is used when the user has not configured one; optional TURN
  URL/username/credential can be saved locally (credential in OS secret storage)
  for strict NAT. Offer/Answer, per-member gateways and pack transactions are
  unchanged.
- Private world: peer handoff proposal/certificate/release inputs are verified
  before encoding (signature, room and target device binding).
- Auto release: main pushes now resolve VERSION, skip already-published
  versions, recover same-commit drafts, reject tag/commit conflicts, run core/
  runtime/renderer/electron/secret checks, build all required platforms from one
  SHA, sign with the pinned key, verify, upload to a draft, verify asset sizes,
  and only then publish. Global concurrency prevents version races; older builds
  cannot downgrade a newer feed. Modpack export destinations are constrained.
- Updates: Alpha/Beta/Stable channel filtering (stable never receives alpha),
  release notes, 30-minute checks with jitter/backoff, cached results,
  downloaded-package reuse across restarts, strict setup-only Windows install,
  and a maintenance lock that blocks new games/worlds/pack syncs during install.
- Release signing: the existing trusted Ed25519 key was verified against both
  `tools/release/update-public-key.txt` and the client-pinned key, then
  configured as the `FREES_UPDATE_SIGNING_KEY` GitHub secret without exposing it.

## 0.1.0-alpha.11 — 2026-12-07

- Loader upgrade/change/removal: running and pending-transaction guards, loader
  family mod confirmation, Forge+OptiFine combination handling, install-before-
  metadata ordering so a failed install never leaves a mixed runtime, and
  matched version refresh. Vanilla/Fabric/Forge/NeoForge/Quilt/OptiFine.
- Modpack export wizard: user name/author/version/description, destination,
  client/server scope, per-category file scope and MRPACK/CurseForge/offline/
  Packwiz formats; never exports saves, tokens, keys or invites.
- Resource packs: local import, real options.txt enable/disable and priority,
  pack_format compatibility, verified Modrinth updates with rollback. Shader
  packs: import/delete, OptiFine/Iris/Oculus detection, real config writes with
  backup+restore; unsupported backends say so instead of faking a selection.
- Datapacks per world: list, import, delete and real level.dat enable/disable
  with running-game guard, atomic write, timestamped backup and restore-on-fail.
- Java management: live usage (running/instances/global, managed size), update
  query/download/verify/switch, and safe uninstall rules (external Java only
  removed from the list; managed Java refuses while referenced or running).
- Game library: persistent favorites pinned above the sort order, groups with
  filtering, custom icon/cover picker, playtime totals and sorting; launcher
  directory import now has a read-only preview with collisions and shared dirs.
- Download history persists across restarts with state filters and redaction of
  task sources and error text (signed URLs/tokens are never written to local
  storage, including legacy entries read back); pause is reported as unsupported
  rather than faked.
- Auto backup UI with interval/retention count/age/size limits, per-instance and
  category selection, manifest preview, transactional restore and delete.
- Storage usage/cleanup: real directory sizes, safe/shared/user/authority modes,
  task/game guards, symlink-safe deletes, orphan-version pruning only when no
  instance or retained inheritance references them.
- Private world: publish/authorize now auto-advertises the signed pack; entering
  a world pulls and commits missing pack files before any launch; host handoff
  proposal/certificate/release now exchange over the authenticated peer channel,
  with manual tokens kept as an advanced fallback.
- Updates: platform/arch asset selection, optional auto-download, re-hash before
  install, safety blockers (games, rooms, pack sync, tasks), Windows silent NSIS
  install/quit, macOS/Linux verified manual install instead of false automation.

All notable changes to the Frees Craft launcher are recorded here. Development
specification versions (V1.x) are not application versions.

## 0.1.0-alpha.10 — 2026-12-07

- Refined all five private-world detail tabs with a compact world summary,
  consistent forms, full-width snapshot history and expandable hosting tools.
- Moved UUIDs, public keys and integrity hashes into advanced details; migrated
  the page from legacy fc styles to the current tokens and components.
- Local JAR import and a mod-folder action now use InstanceModsService directly;
  invalid selections and installer failures are surfaced without false success.

## 0.1.0-alpha.9 — 2026-12-07

- Fixed clipped instance menus in grid/list layouts using a viewport-positioned
  floating menu with scrolling and keyboard navigation.
- Aligned library list columns and corrected search-icon placement.
- Added Home instance actions and shared explicit deletion confirmation;
  grid, list and Home deletion entries remain visible without deleting data
  during verification.

## 0.1.0-alpha.8 — 2026-12-07

- Running Games page tracks each launcher-managed client by events, with
  separate normal/forced stop confirmations. Server processes are excluded;
  runtime checks the expected launch ID before sending a stop signal.
- Global game settings now expose memory mode/bounds, JVM and Minecraft
  arguments, window/fullscreen, launcher visibility and log behavior. Instance
  overrides continue to take priority; unrelated settings are preserved.
- Confirmed alpha.7 Core CI and all Desktop checks passed on GitHub Actions.

## 0.1.0-alpha.7 — 2026-12-07

- V1.7 takeover: one current recovery point, public-repository guidance and a
  source-backed feature matrix separating implementation from verification.
- Java management: system scan, executable import/validation, vendor download
  catalogs, global/per-instance preferences and upstream compatibility diagnosis.
- Dynamic Quilt and standalone OptiFine installation alongside the existing
  loaders, with version compatibility validation before instance creation.
- Download center now uses the runtime's complete task list and session history,
  filters, cancellation, clearing finished records, download speed and honest ETA.
  One app-level feed replaces per-page polling; credentials are redacted from
  displayed download URLs and common error messages.
- Public update checks and signed downloads work anonymously; saved historical
  PATs are ignored by default. Added transport bounds, trusted asset locations
  and release-tag binding while preserving Ed25519 and SHA-256 verification.
- Ordinary Modrinth modpack center with search, versions, import previews and
  runtime-complete installation; local log rules with redacted copy/export.
- Removed Agent/MCP and remote telemetry/Flights from the Electron startup;
  deleted the orphan AgentControl module while retaining shared Minecraft APIs.
- Account and local skin management; Microsoft device-code login is available
  only with an explicitly configured authorized public-client ID.
- VERSION consistency check, layered desktop CI and immutable Alpha releases;
  macOS builds use a native ARM64 runner. Full release remains gated on the
  existing trusted signing secret and real platform acceptance.

## 0.1.0-alpha.6 — 2026-12-07

- UI 2.0 design system: dark-first semantic tokens, light/system themes, compact
  sidebar, top bar, shared buttons/inputs/dialogs/tabs/progress and game covers.
- New player-facing Home: continue playing the real most-recent instance, quick
  library, private worlds and only actionable notices.
- New Game Library: search/sort/grid-list, cover cards, per-game launch and a
  more menu for rename, memory, copy, directory, repair, export and delete.
- Four-step install wizard driven by live Minecraft/loader metadata; tasks keep
  running after the dialog closes.
- New instance detail route with overview, mods, logs and settings tabs.
- New private-world list and real "start and enter world" action on room detail.
- Removed technical identifiers from the default room overview; updated stale
  development-batch copy; scoped component error handling no longer bricks the
  whole launcher for an ordinary page failure.
- Category-based settings with working dark/light/system themes, grouped
  identity, download and signed-update controls.
- Steam-style download center, Modrinth-style resource center with project
  icons, private-world pack/sync entry pages, and removal of the replaced
  legacy home/storage components.
- Shared Modrinth market surface for mods, resource packs and shaders with a
  dedicated mod-market navigation entry.
- Bind exchanged world snapshots to the current signed host lease and reject
  stale/forked snapshots against local history.
- Keep component and unhandled task errors local instead of replacing the
  launcher with the global fatal screen.

## 0.1.0-alpha.5 — 2026-12-07

- Per-member P2P gateways and TCP proxies: an authenticated guest joins the
  host world through a loopback proxy bound to that member's game name.
- Signed world snapshot exchange over the same peer file channel, with object
  size/hash checks and verification before the snapshot enters the local store.
- Modpack export to MRPACK, launcher-directory import (PCL/HMCL/MultiMC/Prism),
  and instance search/open/rename/duplicate/delete with confirmation.
- Resource center for resource packs and shaders with Modrinth search/install.
- Download Center showing the active runtime task with real progress.
- Repair resolves the actual loader version (e.g. 1.20.1-fabric0.16.14) after
  refreshing local version metadata.
- Server packs can only write allowlisted content directories, sources are
  hash-checked, and eula/server.properties are rewritten afterwards.

## 0.1.0-alpha.4 — 2026-12-07

- Dynamic Minecraft and loader version lists from VersionMetadataService
  (releases, snapshots, Forge, Fabric, NeoForge) instead of hardcoded lists.
- Java selection now uses the upstream compatibility matcher against the
  resolved version and loader; launch memory defaults derive from device RAM.
- Separate single-player launch and room launch; a room client connects only
  to that room's live gateway, never a stale global port.
- Forge, Fabric and NeoForge room servers install through VersionInstallService
  and launch with the resolved classpath; verified a real Fabric 1.20.1 server
  and a Fabric GUI client joining the world.
- Local mod management (list, enable, disable, delete) and Modrinth search and
  install through InstanceModsService; verified a real Sodium install.
- Modpack import (.mrpack / .zip) through ModpackService, with the imported
  instance version normalized for launch.
- Missing host leases no longer auto-create authority; start requires an
  explicit signed claim or completed handoff.

## 0.1.0-alpha.3 — 2026-12-07

- Real GUI Minecraft 1.20.1 client launched through `LaunchService` with the
  local Ed25519 identity, connected through the login gateway and entered a
  real server world; netty logs show join, entity spawn and a clean world save
  after safe stop.
- Server-world snapshots: safe stop writes an automatic snapshot, snapshots
  commit to the signed host lease, and restore replaces the real server world
  only while the server is stopped.
- Out-of-band host handoff: proposal → target certificate → host release →
  target activation, each step Ed25519-signed and checked against the lease
  and final snapshot.
- P2P pack sync over the authenticated peer file channel: signed pack manifest
  exchange, SHA-256 diff, per-file size/hash verification and atomic replace.
- Signed software update metadata: pinned Ed25519 public key, private-repo
  GitHub release check with a token in system secret storage, and a release
  workflow that signs `update-manifest.json` and publishes hashes.
- Unsigned packaging targets: Windows x64 NSIS + portable, macOS ARM64/x64
  DMG + ZIP (no identity, no notarization), Linux x64/arm64 AppImage.
- Branded standalone game-log and data-migration windows; removed the legacy
  browser window, old Vuetify/i18n/UnoCSS renderer plugins and FREES_DIAG
  dependency tracing.

## 0.1.0-alpha.2 — 2026-12-07

- Fixed the first-launch hang: the main process now selects the standard
  Minecraft data directory instead of waiting for the deleted XMCL setup UI's
  bootstrap IPC. `InstanceService` and game data path resolve immediately.
- Restored the real vanilla instance install entry and started downloading
  Minecraft 1.20.1 through upstream installer modules.
- Real 1.20.1 server lifecycle, signed rules, login-name gateway and safe stop
  verified on macOS ARM64.

## 0.1.0-alpha.1 — 2026-12-07

- Standalone Frees Craft renderer, router, shell, setup/loading/error/404 pages.
- Removed the XMCL main window, routes, pages and page-only UI logic.
- Local Ed25519 identity, fixed offline name/UUID, signed rooms, invites,
  member revocation and host leases.
- Manual SDP session with device authentication and signed-room authorization.
- Signed pack scan/publish/diff and confirmed-stopped snapshots with verified
  atomic restore.
- Real vanilla 1.20.1 server download, configuration, JVM lifecycle, game
  rules, login-name gateway and safe stop verified on macOS ARM64.
- Brand: Frees Craft app name, app id, data directory, Deep Link, icons.
