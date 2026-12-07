import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FreesCraftStore } from '../../../upstream/xmcl/packages/frees-craft/src/store.ts'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'frees-store-'))
}

describe('local room store', () => {
  it('persists identity and an owned room with signed rules', () => {
    const dir = tempDir()
    const store = new FreesCraftStore(dir)
    const room = store.createOwnedRoom({
      name: '好友世界',
      authMode: 'offline-private',
      rules: { pvp: true, maxPlayers: 6 },
    })
    expect(room.manifest.name).toBe('好友世界')
    expect(room.manifest.rules.pvp).toBe(true)
    expect(room.state.localRole).toBe('owner')

    const reopened = new FreesCraftStore(dir)
    const list = reopened.listRooms()
    expect(list.invalid).toEqual([])
    expect(list.rooms).toHaveLength(1)
    expect(list.rooms[0]).toMatchObject({
      roomId: room.manifest.roomId,
      name: '好友世界',
      role: 'owner',
      memberCount: 1,
      authMode: 'offline-private',
    })

    const updated = reopened.updateRules(room.manifest.roomId, { difficulty: 'hard' })
    expect(updated.manifest.revision).toBe(2)
    expect(updated.manifest.previousHash).toBeTruthy()
    expect(reopened.getRoom(room.manifest.roomId).manifest.rules.difficulty).toBe('hard')
  })

  it('creates a self-contained invite and joins from a second device store', () => {
    const ownerDir = tempDir()
    const guestDir = tempDir()
    const owner = new FreesCraftStore(ownerDir)
    const guest = new FreesCraftStore(guestDir)
    const room = owner.createOwnedRoom({ name: '邀请世界', authMode: 'offline-private' })
    const invite = owner.createRoomInvite(room.manifest.roomId, { role: 'member', canHost: true })
    expect(invite.code.startsWith('FR1.')).toBe(true)
    expect(owner.listInvites(room.manifest.roomId)).toHaveLength(1)

    const joined = guest.joinWithInvite(invite.code)
    expect(joined.provisional).toBe(true)
    expect(joined.member.gameName).toBe(guest.getIdentity().gameName)
    expect(joined.room.state.localRole).toBe('member')
    const list = guest.listRooms()
    expect(list.rooms[0]).toMatchObject({
      roomId: room.manifest.roomId,
      name: '邀请世界',
      localRole: 'member',
      provisional: true,
    })
    expect(() => guest.updateRules(room.manifest.roomId, { pvp: true })).toThrow('room_owner_required')
    expect(() => guest.leaveRoom(room.manifest.roomId)).not.toThrow()
    expect(guest.listRooms().rooms).toHaveLength(0)
  })

  it('lets a guest adopt only the owner pack bound to the room digest', () => {
    const owner = new FreesCraftStore(tempDir())
    const guest = new FreesCraftStore(tempDir())
    const room = owner.createOwnedRoom({ name: '整合包世界', authMode: 'offline-private' })
    const pack = owner.publishPack(room.manifest.roomId, { minecraft: '1.20.1', loader: { name: 'vanilla', version: '1.20.1' } }, [
      { path: 'mods/a.jar', sha256: 'a'.repeat(64), bytes: 1, side: 'both' },
    ])
    const invite = owner.createRoomInvite(room.manifest.roomId)
    guest.joinWithInvite(invite.code)
    expect(guest.latestPack(room.manifest.roomId)).toBeUndefined()

    expect(guest.adoptPackManifest(room.manifest.roomId, pack).revision).toBe(1)
    expect(guest.latestPack(room.manifest.roomId)?.files).toEqual(pack.files)
    expect(() => guest.adoptPackManifest(room.manifest.roomId, { ...pack, revision: 2 })).toThrow()
  })

  it('revokes an invite and a joined member through the owner store', () => {
    const owner = new FreesCraftStore(tempDir())
    const guest = new FreesCraftStore(tempDir())
    const room = owner.createOwnedRoom({ name: '撤销世界', authMode: 'offline-private' })
    const invite = owner.createRoomInvite(room.manifest.roomId)
    const joined = guest.joinWithInvite(invite.code)
    owner.revokeInvite(room.manifest.roomId, invite.inviteId)
    expect(owner.getRoom(room.manifest.roomId).manifest.revokedInviteIds).toContain(invite.inviteId)

    // Fold the provisional member in, then revoke the device.
    owner.addMember(room.manifest.roomId, joined.member)
    const revoked = owner.revokeMember(room.manifest.roomId, joined.member.deviceId)
    expect(revoked.manifest.members.some((member) => member.deviceId === joined.member.deviceId)).toBe(false)
    expect(revoked.manifest.revokedDeviceIds).toContain(joined.member.deviceId)
  })

  it('adopts a newer owner-signed member manifest over the join snapshot', () => {
    const owner = new FreesCraftStore(tempDir())
    const guest = new FreesCraftStore(tempDir())
    const room = owner.createOwnedRoom({ name: '登记世界', authMode: 'offline-private' })
    const invite = owner.createRoomInvite(room.manifest.roomId)
    const joined = guest.joinWithInvite(invite.code)
    expect(guest.getRoom(room.manifest.roomId).state.provisional).toBe(true)

    const registered = owner.addMember(room.manifest.roomId, joined.member)
    guest.adoptRoomManifest(room.manifest.roomId, registered.manifest)
    const adopted = guest.getRoom(room.manifest.roomId)
    expect(adopted.manifest.revision).toBe(registered.manifest.revision)
    expect(adopted.manifest.members.some(member => member.deviceId === joined.member.deviceId)).toBe(true)
    expect(adopted.state.provisional).toBe(false)

    // Replayed/older manifests and a different owner are rejected.
    expect(() => guest.adoptRoomManifest(room.manifest.roomId, room.manifest)).toThrow('room_manifest_stale')
    const other = new FreesCraftStore(tempDir())
    const otherRoom = other.createOwnedRoom({ name: '其他世界', authMode: 'offline-private' })
    expect(() => guest.adoptRoomManifest(room.manifest.roomId, otherRoom.manifest)).toThrow()
  })

  it('writes identity and room files with user-only permissions', () => {
    const dir = tempDir()
    const store = new FreesCraftStore(dir)
    const room = store.createOwnedRoom({ name: '权限世界', authMode: 'offline-private' })
    const identityFile = join(dir, 'identity', 'identity.json')
    const manifestFile = join(dir, 'rooms', room.manifest.roomId, 'manifest.json')
    expect(statSync(identityFile).mode & 0o777).toBe(0o600)
    expect(statSync(manifestFile).mode & 0o777).toBe(0o600)
    const raw = readFileSync(manifestFile, 'utf8')
    expect(raw).not.toContain('privateKey')
  })
})
