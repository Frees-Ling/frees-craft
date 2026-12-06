# Changelog

All notable changes to the Frees Craft launcher are recorded here. Development
specification versions (V1.x) are not application versions.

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
