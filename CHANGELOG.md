# Changelog

All notable changes to the Frees Craft launcher are recorded here. Development
specification versions (V1.x) are not application versions.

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
