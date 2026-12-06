import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  authorizeHost,
  authorizePeer,
  createInvite,
  createProbeLocalNetwork,
  createManualPeer,
  createRoom,
  createIdentity,
} from '../../../upstream/xmcl/packages/frees-craft/src/index.ts'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'frees-session-'))
}

describe('manual SDP session library', () => {
  it('exchanges tokens, authenticates devices and authorizes the signed room', async () => {
    const owner = createIdentity(tempDir(), { gameName: 'FreesHost' })
    const guest = createIdentity(tempDir(), { gameName: 'FreesGuest' })
    const manifest = createRoom(owner)
    const { code } = createInvite(manifest, owner)
    const hostNetwork = createProbeLocalNetwork()
    const guestNetwork = createProbeLocalNetwork()
    const host = createManualPeer({
      identity: owner,
      roomId: manifest.roomId,
      initiator: true,
      localNetwork: hostNetwork,
      icePort: 35_701,
    })
    const member = createManualPeer({
      identity: guest,
      roomId: manifest.roomId,
      initiator: false,
      localNetwork: guestNetwork,
      icePort: 35_702,
      inviteCode: code,
    })

    try {
      await host.start()
      const offer = await host.localToken
      await member.applyRemote('offer', offer)
      const answer = await member.localToken
      await host.applyRemote('answer', answer)
      const [hostAuth, guestAuth] = await Promise.all([host.auth, member.auth])
      expect(hostAuth.remote.deviceId).toBe(guest.deviceId)
      expect(hostAuth.remoteInvite).toBe(code)
      expect(guestAuth.remote.deviceId).toBe(owner.deviceId)

      const joined = authorizePeer(manifest, hostAuth, { inviteCode: hostAuth.remoteInvite ?? undefined })
      expect(joined.provisional).toBe(true)
      expect(joined.expectedGameName).toBe('FreesGuest')
      expect(authorizeHost(manifest, guestAuth)).toMatchObject({ deviceId: owner.deviceId, canHost: true })
    } finally {
      host.close()
      member.close()
      await hostNetwork.dispose()
      await guestNetwork.dispose()
    }
  }, 60_000)
})
