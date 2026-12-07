import { PeerConnection } from 'node-datachannel'
import { RTCPeerConnection } from 'node-datachannel/polyfill'
import type { PeerConnectionProvider } from '../../../multiplayer-core/lib/peerConnection'

/**
 * node-datachannel backed RTCPeerConnection provider, matching the adapter
 * XMCL uses for the Electron main process. Each probe process gets its own
 * optional explicit UDP mux port for isolated probes. Production connections
 * leave the port range unset so libdatachannel allocates independent sockets.
 */
export interface ProbeProviderOptions {
  icePort?: number
}

export function createProbePeerConnectionProvider(
  options: ProbeProviderOptions = {},
): PeerConnectionProvider {
  const icePort = options.icePort
  if (icePort !== undefined && (!Number.isInteger(icePort) || icePort < 1 || icePort > 65535)) throw new Error('session_ice_port_invalid')
  return {
    createPeerConnection(configuration) {
      return new (RTCPeerConnection as any)(
        {
          ...configuration,
          iceTransportPolicy: 'all',
          ...(icePort === undefined ? { enableIceUdpMux: false } : {
            portRangeBegin: icePort,
            portRangeEnd: icePort,
            enableIceUdpMux: true,
          }),
        },
        PeerConnection,
      ) as unknown as ReturnType<PeerConnectionProvider['createPeerConnection']>
    },
  }
}
