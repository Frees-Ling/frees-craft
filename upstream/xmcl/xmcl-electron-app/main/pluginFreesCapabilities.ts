import type { LauncherAppPlugin } from '@xmcl/runtime/app'
import { kFlights } from '@xmcl/runtime/infra/flights'
import { setRuntimeTelemetryEnabled } from '@xmcl/runtime/infra/telemetry_context'

/**
 * XMCL services consume this store for optional capabilities. Frees Craft
 * supplies local defaults only: never read cached XMCL experiments or contact
 * its rollout endpoint, and never install an upstream telemetry exporter.
 */
export const pluginFreesCapabilities: LauncherAppPlugin = (app) => {
  setRuntimeTelemetryEnabled(false)
  app.registry.register(kFlights, Object.freeze({}))
}
