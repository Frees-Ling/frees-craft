import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { startInitiatorAuth, startResponderAuth } from '../../../upstream/xmcl/packages/frees-craft/src/auth.ts'
import { createIdentity, type IdentityFile } from '../../../upstream/xmcl/packages/frees-craft/src/identity.ts'
import { createInvite, createRoom, revokeDevice, updateRoom } from '../../../upstream/xmcl/packages/frees-craft/src/rooms/room.ts'
import { assertLocalHost, authorizeHost, authorizeLocalGuest, authorizePeer } from '../../../upstream/xmcl/packages/frees-craft/src/rooms/session.ts'

class FakeChannel {
  label = 'frees-auth'
  protocol = 'frees-auth'
  readyState: RTCDataChannelState = 'connecting'
  peer?: FakeChannel
  onopen: ((event: Event) => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  private closed = false

  send(data: string) {
    if (this.closed) throw new Error('channel_closed')
    queueMicrotask(() => this.peer?.onmessage?.({ data } as MessageEvent))
  }

  close() {
    if (this.closed) return
    this.closed = true
    this.readyState = 'closed'
    queueMicrotask(() => this.peer?.onclose?.())
  }

  open() {
    this.readyState = 'open'
    this.onopen?.({} as Event)
  }
}

function pair() {
  const a = new FakeChannel()
  const b = new FakeChannel()
  a.peer = b
  b.peer = a
  return { a, b }
}

function identity(name: string): IdentityFile {
  return createIdentity(mkdtempSync(join(tmpdir(), 'frees-session-')), { gameName: name })
}

async function authenticate(host: IdentityFile, guest: IdentityFile, roomId: string) {
  const { a, b } = pair()
  const initiator = startInitiatorAuth(a as unknown as RTCDataChannel, host, roomId)
  const responder = startResponderAuth(b as unknown as RTCDataChannel, guest, roomId)
  a.open()
  const [hostView, guestView] = await Promise.all([initiator, responder])
  return { hostView, guestView }
}

describe('device authentication + room authorization', () => {
  it('authorizes an invited guest on the host and the owner as host on the guest', async () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const manifest = createRoom(owner)
    const { code } = createInvite(manifest, owner, { canHost: false, canBackup: true })
    const { hostView, guestView } = await authenticate(owner, guest, manifest.roomId)

    const peer = authorizePeer(manifest, hostView, { inviteCode: code })
    expect(peer.provisional).toBe(true)
    expect(peer.expectedGameName).toBe('FreesGuest')
    expect(peer.roomId).toBe(manifest.roomId)
    expect(peer.member.canBackup).toBe(true)

    const host = authorizeHost(manifest, guestView)
    expect(host).toMatchObject({ deviceId: owner.deviceId, gameName: 'FreesOwner', role: 'owner', canHost: true })
  })

  it('rejects a device whose authentication was bound to another room', async () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const manifest = createRoom(owner)
    const { hostView } = await authenticate(owner, guest, manifest.roomId)
    expect(() => authorizePeer(manifest, { ...hostView, roomId: 'f'.repeat(32) })).toThrow('session_room_mismatch')
  })

  it('rejects a revoked device even with the original invite', async () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const manifest = createRoom(owner)
    const { code } = createInvite(manifest, owner)
    const { hostView } = await authenticate(owner, guest, manifest.roomId)
    const invited = authorizePeer(manifest, hostView, { inviteCode: code })
    const withGuest = updateRoom(manifest, owner, { members: [...manifest.members, invited.member] })
    const revoked = revokeDevice(withGuest, owner, guest.deviceId)
    expect(() => authorizePeer(revoked, hostView, { inviteCode: code })).toThrow('device_revoked')
    expect(() => authorizeHost(revoked, hostView)).toThrow()
  })

  it('checks the local host and guest before any connection is opened', () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const manifest = createRoom(owner)
    const { code } = createInvite(manifest, owner)
    expect(assertLocalHost(manifest, owner)).toMatchObject({ role: 'owner', canHost: true })
    expect(() => assertLocalHost(manifest, guest)).toThrow('local_not_member')
    expect(authorizeLocalGuest(manifest, guest, code).provisional).toBe(true)
    expect(() => authorizeLocalGuest(manifest, guest, undefined)).toThrow('invite_required')
  })

  it('rejects a host that is not a member or lacks canHost', async () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const manifest = createRoom(owner)
    const { hostView, guestView } = await authenticate(owner, guest, manifest.roomId)
    // The guest is not in the manifest, so it cannot be treated as host.
    expect(() => authorizeHost(manifest, hostView)).toThrow('session_host_not_member')

    const noHost = updateRoom(manifest, owner, {
      members: [{ ...manifest.members[0], canHost: false }],
    })
    expect(() => authorizeHost(noHost, guestView)).toThrow('session_host_not_authorized')
  })
})
