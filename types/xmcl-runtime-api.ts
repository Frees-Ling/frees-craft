/**
 * Narrow type shim for the vendored XMCL sources used by the D0 probe.
 *
 * The probe imports `@xmcl/multiplayer-core` source files directly. Those
 * files only use these types from the much larger `@xmcl/runtime-api` package,
 * which itself depends on the whole XMCL workspace. Pulling the real type graph
 * into this repository's CI would require installing every upstream package.
 *
 * Upstream's own `pnpm check` remains the authority for these types. The probe
 * only needs the names to exist; runtime behaviour never imports them.
 */
export type ConnectionUserInfo = any
export type InstanceManifest = {
  fingerprint?: string
  files: Array<{
    path: string
    size?: number
    downloads?: string[]
    [key: string]: any
  }>
  [key: string]: any
}
export type MultiplayerTelemetryFailureCode = any
export type MultiplayerTelemetryOutcome = any
export type SelectedCandidateInfo = any
export type TransferDescription = {
  id: string
  session: string
  sdp: string
  candidates: Array<{ candidate: string; mid: string }>
}
