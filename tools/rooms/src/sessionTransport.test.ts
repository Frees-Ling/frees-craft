import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createServer, connect } from 'node:net'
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
    hostNetwork.setAuthorized()
    guestNetwork.setAuthorized()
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
      await Promise.all([host.applyRemote('answer', answer), host.applyRemote('answer', answer)])
      await host.applyRemote('answer', answer)
      await expect(host.applyRemote('offer', offer)).rejects.toThrow('session_description_role_invalid')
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

  it('keeps two independent authenticated members on dynamically allocated ICE sockets', async () => {
    const owner = createIdentity(tempDir(), { gameName: 'FreesHost' })
    const manifest = createRoom(owner)
    const { code } = createInvite(manifest, owner)
    const networks = Array.from({ length: 4 }, () => createProbeLocalNetwork())
    networks.forEach(network => network.setAuthorized())
    const hosts = [0, 1].map(index => createManualPeer({ identity: owner, roomId: manifest.roomId, initiator: true, localNetwork: networks[index * 2] }))
    const members = [0, 1].map(index => createManualPeer({ identity: createIdentity(tempDir(), { gameName: `Member${index}` }), roomId: manifest.roomId, initiator: false, localNetwork: networks[index * 2 + 1], inviteCode: code }))
    try {
      await Promise.all(hosts.map(async (host, index) => {
        await host.start()
        await members[index].applyRemote('offer', await host.localToken)
        await host.applyRemote('answer', await members[index].localToken)
        await Promise.all([host.auth, members[index].auth])
      }))
      const authenticated = await Promise.all(hosts.map(host => host.auth))
      expect(new Set(authenticated.map(auth => auth.remote.deviceId)).size).toBe(2)
      hosts[0].close(); members[0].close()
      expect(hosts[1].peer.connection.connectionState).toBe('connected')
      expect(members[1].peer.connection.connectionState).toBe('connected')
      await expect(hosts[0].applyRemote('answer', await members[0].localToken)).rejects.toThrow('session_closed')
    } finally {
      hosts.forEach(peer => peer.close()); members.forEach(peer => peer.close())
      await Promise.all(networks.map(network => network.dispose()))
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
    hostNetwork.setAuthorized()
    guestNetwork.setAuthorized()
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

  it('advertises a local port and tunnels TCP through the peer proxy', async () => {
    const owner = createIdentity(tempDir(), { gameName: 'FreesHost' })
    const guest = createIdentity(tempDir(), { gameName: 'FreesGuest' })
    const manifest = createRoom(owner)
    const { code } = createInvite(manifest, owner)
    const echo = createServer((socket) => {
      socket.on('data', (data) => socket.write(Buffer.concat([Buffer.from('echo:'), data])))
    })
    await new Promise<void>((resolve) => echo.listen(0, '127.0.0.1', resolve))
    const echoPort = (echo.address() as { port: number }).port
    const hostNetwork = createProbeLocalNetwork()
    const guestNetwork = createProbeLocalNetwork()
    hostNetwork.setAuthorized()
    guestNetwork.setAuthorized()
    const host = createManualPeer({
      identity: owner,
      roomId: manifest.roomId,
      initiator: true,
      localNetwork: hostNetwork,
      icePort: 35_721,
    })
    // Both peers run on one machine here, so the guest proxy must bind an
    // ephemeral port instead of the already-bound echo port.
    const guestListenNetwork = {
      ...guestNetwork,
      listen: () => guestNetwork.listen(0),
    }
    const member = createManualPeer({
      identity: guest,
      roomId: manifest.roomId,
      initiator: false,
      localNetwork: guestListenNetwork,
      icePort: 35_722,
      inviteCode: code,
    })
    try {
      await host.start()
      await member.applyRemote('offer', await host.localToken)
      await host.applyRemote('answer', await member.localToken)
      await Promise.all([host.auth, member.auth, host.metadata, member.metadata])
      host.sendLan(echoPort, 'Frees Test')
      const proxyPort = await Promise.race([
        member.proxyPort,
        new Promise<number>((_, reject) => setTimeout(() => reject(new Error('proxy_not_advertised')), 15_000)),
      ])
      expect(proxyPort).toBeGreaterThan(0)
      const reply = await new Promise<string>((resolve, reject) => {
        const socket = connect(proxyPort, '127.0.0.1')
        socket.on('connect', () => socket.write('ping'))
        socket.on('data', (data) => { socket.end(); resolve(data.toString()) })
        socket.on('error', reject)
        setTimeout(() => { socket.destroy(); reject(new Error('proxy_timeout')) }, 10_000)
      })
      expect(reply).toBe('echo:ping')
    } finally {
      host.close()
      member.close()
      await hostNetwork.dispose()
      await guestNetwork.dispose()
      await new Promise<void>((resolve) => echo.close(() => resolve()))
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
