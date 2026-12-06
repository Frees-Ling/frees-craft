import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { startInitiatorAuth, startResponderAuth } from '../../../upstream/xmcl/packages/frees-craft/src/auth.ts'
import { createIdentity } from '../../../upstream/xmcl/packages/frees-craft/src/identity.ts'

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

function identity(name: string) {
  return createIdentity(mkdtempSync(join(tmpdir(), 'frees-auth-')), { gameName: name })
}

describe('device key admission handshake', () => {
  it('authenticates both devices and binds the room', async () => {
    const { a, b } = pair()
    const host = identity('FreesHost')
    const guest = identity('FreesGuest')
    const initiator = startInitiatorAuth(a as unknown as RTCDataChannel, host, 'room-1')
    const responder = startResponderAuth(b as unknown as RTCDataChannel, guest, 'room-1')
    a.open()
    const [hostResult, guestResult] = await Promise.all([initiator, responder])
    expect(hostResult.remote.deviceId).toBe(guest.deviceId)
    expect(hostResult.remote.gameName).toBe('FreesGuest')
    expect(hostResult.remote.offlineUuid).toBe(guest.offlineUuid)
    expect(guestResult.remote.deviceId).toBe(host.deviceId)
    expect(guestResult.remote.gameName).toBe('FreesHost')
    expect(hostResult.initiatorId).toBe(host.deviceId)
    expect(hostResult.responderId).toBe(guest.deviceId)
    expect(hostResult.remoteInvite).toBeNull()
  })

  it('receives the invite from the authenticated responder', async () => {
    const { a, b } = pair()
    const host = identity('FreesHost')
    const guest = identity('FreesGuest')
    const invite = 'FR1.eyJ0ZXN0Ijp0cnVlfQ'
    const initiator = startInitiatorAuth(a as unknown as RTCDataChannel, host, 'room-2')
    const responder = startResponderAuth(b as unknown as RTCDataChannel, guest, 'room-2', { inviteCode: invite })
    a.open()
    const [hostResult] = await Promise.all([initiator, responder])
    expect(hostResult.remoteInvite).toBe(invite)
  })

  it('rejects a handshake bound to a different room', async () => {
    const { a, b } = pair()
    const initiator = startInitiatorAuth(a as unknown as RTCDataChannel, identity('FreesRoomA'), 'room-a')
    const responder = startResponderAuth(b as unknown as RTCDataChannel, identity('FreesRoomB'), 'room-b')
    a.open()
    await expect(responder).rejects.toThrow('auth_room_mismatch')
    await expect(initiator).rejects.toThrow()
  })

  it('does not release the invite to an unauthorized remote', async () => {
    const { a, b } = pair()
    const initiator = startInitiatorAuth(a as unknown as RTCDataChannel, identity('FreesHost'), 'room-3')
    const responder = startResponderAuth(b as unknown as RTCDataChannel, identity('FreesGuest'), 'room-3', {
      inviteCode: 'FR1.bearer-secret',
      authorizeRemote: () => false,
    })
    a.open()
    await expect(responder).rejects.toThrow('auth_remote_not_authorized')
    await expect(initiator).rejects.toThrow()
  })

  it('ignores binary and malformed messages', async () => {
    const channel = new FakeChannel()
    const responder = startResponderAuth(channel as unknown as RTCDataChannel, identity('FreesMalformed'), 'room-x')
    channel.onmessage?.({ data: new Uint8Array([1, 2, 3]) } as MessageEvent)
    await expect(responder).rejects.toThrow('auth_binary_message')
  })
})
