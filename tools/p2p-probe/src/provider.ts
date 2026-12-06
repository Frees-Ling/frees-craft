import { PeerConnection } from 'node-datachannel'
import { RTCPeerConnection } from 'node-datachannel/polyfill'
import type { PeerConnectionProvider } from '../../../upstream/xmcl/packages/multiplayer-core/lib/peerConnection.ts'

/**
 * node-datachannel backed RTCPeerConnection provider, matching the adapter
 * XMCL uses for the Electron main process. Each probe process gets its own
 * single UDP mux port so two processes can run on one machine.
 */
export interface ProbeProviderOptions {
  icePort?: number
}

export function createProbePeerConnectionProvider(
  options: ProbeProviderOptions = {},
): PeerConnectionProvider {
  const icePort = options.icePort ?? 35_565
  return {
    createPeerConnection(configuration) {
      return new (RTCPeerConnection as any)(
        {
          ...configuration,
          iceTransportPolicy: 'all',
          portRangeBegin: icePort,
          portRangeEnd: icePort,
          enableIceUdpMux: true,
        },
        PeerConnection,
      ) as unknown as ReturnType<PeerConnectionProvider['createPeerConnection']>
    },
  }
}
