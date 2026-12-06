import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  authorizeHost,
  authorizePeer,
  createInvite,
  createNodeSharedFiles,
  createProbeLocalNetwork,
  createManualPeer,
  createRoom,
  createIdentity,
} from '../../../upstream/xmcl/packages/frees-craft/src/index.ts'

import { encodeDescription } from '../../../upstream/xmcl/packages/multiplayer-core/lib/codec.ts'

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

  it('shares a signed manifest and transfers a file over the authenticated peer', async () => {
    const owner = createIdentity(tempDir(), { gameName: 'FreesHost' })
    const guest = createIdentity(tempDir(), { gameName: 'FreesGuest' })
    const manifest = createRoom(owner)
    const { code } = createInvite(manifest, owner)
    const hostDir = tempDir()
    mkdirSync(join(hostDir, 'mods'), { recursive: true })
    writeFileSync(join(hostDir, 'mods', 'sample.jar'), 'frees-pack-content')
    const freesPack = {
      schemaVersion: 1,
      roomId: manifest.roomId,
      revision: 1,
      ownerPublicKey: owner.publicKey,
      minecraft: '1.20.1',
      loader: { name: 'vanilla', version: '' },
      files: [{ path: 'mods/sample.jar', sha256: 'a'.repeat(64), bytes: 17, side: 'client', required: true, redistribution: 'allowed' }],
      createdAt: new Date().toISOString(),
      signature: 'placeholder',
    }
    const shared = {
      runtime: { minecraft: '1.20.1' },
      files: [{ path: 'mods/sample.jar', size: 17, hashes: { sha256: 'a'.repeat(64) } }],
      freesPack,
    }
    const hostNetwork = createProbeLocalNetwork()
    const guestNetwork = createProbeLocalNetwork()
    const host = createManualPeer({
      identity: owner,
      roomId: manifest.roomId,
      initiator: true,
      localNetwork: hostNetwork,
      icePort: 35_711,
      sharedFiles: createNodeSharedFiles(hostDir),
      getSharedManifest: () => shared as any,
    })
    const member = createManualPeer({
      identity: guest,
      roomId: manifest.roomId,
      initiator: false,
      localNetwork: guestNetwork,
      icePort: 35_712,
      inviteCode: code,
    })
    try {
      await host.start()
      await member.applyRemote('offer', await host.localToken)
      await host.applyRemote('answer', await member.localToken)
      await Promise.all([host.auth, member.auth])
      const remote = await member.fetchShare()
      expect((remote as any).freesPack.roomId).toBe(manifest.roomId)
      const chunks: Uint8Array[] = []
      const sink = {
        write: (data: ArrayBuffer) => { chunks.push(new Uint8Array(data)); return true },
        end: () => {},
        destroy: () => {},
        onDrain: () => {},
      }
      await member.downloadShared('mods/sample.jar', sink as any)
      expect(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString()).toBe('frees-pack-content')
    } finally {
      host.close()
      member.close()
      await hostNetwork.dispose()
      await guestNetwork.dispose()
    }
  }, 60_000)

  it('rejects oversized tokens and loopback ICE candidates before applying them', async () => {
    const owner = createIdentity(tempDir(), { gameName: 'FreesHost' })
    const network = createProbeLocalNetwork()
    const peer = createManualPeer({
      identity: owner,
      roomId: 'a'.repeat(32),
      initiator: true,
      localNetwork: network,
      icePort: 35_703,
    })
    try {
      await expect(peer.applyRemote('offer', 'x'.repeat(256 * 1024 + 1))).rejects.toThrow('session_token_too_large')
      const token = await encodeDescription({
        id: 'peer',
        session: 's',
        sdp: 'v=0\r\na=ice-ufrag:abcd\r\na=ice-pwd:abcdefgh\r\n',
        candidates: [{ candidate: 'candidate:1 1 UDP 1 127.0.0.1 5000 typ host', mid: '0' }],
      })
      await expect(peer.applyRemote('offer', token)).rejects.toThrow('session_candidate_address_forbidden')
      const mapped = await encodeDescription({
        id: 'peer',
        session: 's',
        sdp: 'v=0\r\na=ice-ufrag:abcd\r\na=ice-pwd:abcdefgh\r\n',
        candidates: [{ candidate: 'candidate:2 1 UDP 1 ::ffff:7f00:1 5000 typ host', mid: '0' }],
      })
      await expect(peer.applyRemote('offer', mapped)).rejects.toThrow('session_candidate_address_forbidden')
    } finally {
      peer.close()
      await network.dispose()
    }
  }, 30_000)
})
