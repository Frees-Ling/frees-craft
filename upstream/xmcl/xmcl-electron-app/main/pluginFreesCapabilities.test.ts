import { afterEach, describe, expect, it, vi } from 'vitest'
import { kFlights } from '@xmcl/runtime/infra/flights'
import { isRuntimeTelemetryEnabled, setRuntimeTelemetryEnabled } from '@xmcl/runtime/infra/telemetry_context'
import { pluginFreesCapabilities } from './pluginFreesCapabilities'

import { readFileSync } from 'node:fs'

afterEach(() => { vi.unstubAllGlobals(); setRuntimeTelemetryEnabled(false) })

describe('Frees Craft local startup capabilities', () => {
  it('registers immutable local defaults without network requests or cached remote flags', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const register = vi.fn()
    const app = { registry: { register }, fetch }
    setRuntimeTelemetryEnabled(true)
    await pluginFreesCapabilities(app as never, {} as never)
    expect(register).toHaveBeenCalledWith(kFlights, {})
    expect(Object.isFrozen(register.mock.calls[0][1])).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
    expect(isRuntimeTelemetryEnabled()).toBe(false)
  })
  it('does not register AI protocols, agent services, remote rollout or telemetry exporters', () => {
    const plugins = readFileSync(new URL('./definedPlugins.ts', import.meta.url), 'utf8')
    const html = readFileSync(new URL('../../xmcl-keystone-ui/src/index.html', import.meta.url), 'utf8')
    expect(html).not.toContain('http://launcher/flights')
    const services = readFileSync(new URL('./definedServices.ts', import.meta.url), 'utf8')
    expect(plugins).not.toMatch(/pluginAgent|pluginFlights|pluginTelemetry/)
    expect(services).not.toMatch(/AgentService|AgentControlService/)
    // Game and instance services remain on their real IPC path.
    expect(services).toContain('VersionInstallService')
    expect(services).toContain('LaunchService')
    expect(services).toContain('JavaService')
  })
})
