import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createIdentity, publicIdentity, type IdentityFile } from '../../../upstream/xmcl/packages/frees-craft/src/identity.ts'
import {
  authorizeJoin,
  createInvite,
  createRoom,
  manifestHash,
  revokeDevice,
  updateRoom,
  verifyInvite,
  verifyRoomManifest,
  type SignedRoomManifest,
} from '../../../upstream/xmcl/packages/frees-craft/src/rooms/room.ts'

function identity(name: string): IdentityFile {
  return createIdentity(mkdtempSync(join(tmpdir(), 'frees-room-')), { gameName: name })
}

function room(owner: IdentityFile) {
  return createRoom(owner, {
    rules: { pvp: true, maxPlayers: 4 },
    packDigest: '1'.repeat(64),
  })
}

describe('owner-signed room manifest', () => {
  it('creates and verifies a room with the owner as the first member', () => {
    const owner = identity('FreesOwner')
    const manifest = room(owner)
    expect(manifest.roomId).toMatch(/^[a-f0-9]{32}$/)
    expect(manifest.revision).toBe(1)
    expect(manifest.previousHash).toBeNull()
    expect(manifest.members[0]).toMatchObject({
      deviceId: owner.deviceId,
      gameName: 'FreesOwner',
      role: 'owner',
      canHost: true,
      canBackup: true,
    })
    expect(manifest.rules).toMatchObject({ pvp: true, maxPlayers: 4, difficulty: 'normal' })
    verifyRoomManifest(manifest)
  })

  it('rejects tampering with rules or members', () => {
    const manifest = room(identity('FreesOwner'))
    const changedRules = JSON.parse(JSON.stringify(manifest)) as SignedRoomManifest
    changedRules.rules.pvp = false
    expect(() => verifyRoomManifest(changedRules)).toThrow('room_signature_invalid')

    const changedMember = JSON.parse(JSON.stringify(manifest)) as SignedRoomManifest
    changedMember.members[0].canHost = false
    expect(() => verifyRoomManifest(changedMember)).toThrow('room_signature_invalid')
  })

  it('chains revisions by previous hash and rejects a rewritten chain', () => {
    const owner = identity('FreesOwner')
    const first = room(owner)
    const second = updateRoom(first, owner, { rules: { difficulty: 'hard' } })
    expect(second.revision).toBe(2)
    expect(second.previousHash).toBe(manifestHash(first))
    expect(second.rules.difficulty).toBe('hard')
    verifyRoomManifest(second)

    const rewritten = JSON.parse(JSON.stringify(second)) as SignedRoomManifest
    rewritten.previousHash = 'f'.repeat(64)
    expect(() => verifyRoomManifest(rewritten)).toThrow('room_signature_invalid')
    expect(() => updateRoom(second, identity('FreesOther'), {})).toThrow('room_owner_mismatch')
  })

  it('keeps device ids and game names unique', () => {
    const owner = identity('FreesOwner')
    const manifest = room(owner)
    const duplicate = JSON.parse(JSON.stringify(manifest)) as SignedRoomManifest
    duplicate.members.push({ ...manifest.members[0], role: 'member' })
    expect(() => verifyRoomManifest(duplicate)).toThrow(/room_member_duplicate|room_signature_invalid/)
  })
})

describe('room invites and membership authorization', () => {
  it('authorizes an invited device provisionally and binds role/capabilities', () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const manifest = room(owner)
    const { code } = createInvite(manifest, owner, { role: 'member', canHost: true, canBackup: true })
    const invite = verifyInvite(code, manifest)
    expect(invite.roomId).toBe(manifest.roomId)
    expect(invite.secret.length).toBeGreaterThanOrEqual(32)

    const authorization = authorizeJoin(manifest, publicIdentity(guest), code)
    expect(authorization.provisional).toBe(true)
    expect(authorization.member).toMatchObject({
      deviceId: guest.deviceId,
      gameName: 'FreesGuest',
      role: 'member',
      canHost: true,
      canBackup: true,
    })
  })

  it('rejects expired, tampered, wrong-room and revoked invites', () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const manifest = room(owner)
    const past = createInvite(manifest, owner, { expiresAt: new Date(Date.now() - 1000) })
    expect(() => verifyInvite(past.code, manifest)).toThrow('invite_expired')

    const { code, invite } = createInvite(manifest, owner)
    const tampered = `${code.slice(0, -4)}AAAA`
    expect(() => verifyInvite(tampered, manifest)).toThrow()

    const otherRoom = room(identity('FreesOtherOwner'))
    expect(() => verifyInvite(code, otherRoom)).toThrow('invite_room_mismatch')

    const revoked = updateRoom(manifest, owner, { revokedInviteIds: [invite.inviteId] })
    expect(() => verifyInvite(code, revoked)).toThrow('invite_revoked')
    expect(() => authorizeJoin(revoked, publicIdentity(guest), code)).toThrow('invite_revoked')
  })

  it('authorizes listed members without an invite and rejects name collisions', () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const other = identity('FreesOther')
    const manifest = room(owner)
    const { code } = createInvite(manifest, owner)
    const joined = authorizeJoin(manifest, publicIdentity(guest), code)
    const withGuest = updateRoom(manifest, owner, { members: [...manifest.members, joined.member] })

    expect(authorizeJoin(withGuest, publicIdentity(guest), undefined).provisional).toBe(false)
    const colliding = identity('FreesGuest')
    expect(() => authorizeJoin(withGuest, publicIdentity(colliding), code)).toThrow('game_name_taken')
    // A different device with the guest's name but no membership cannot use the
    // member's identity: the manifest member check is by device id.
    const impostor = {
      ...publicIdentity(guest),
      deviceId: other.deviceId,
      publicKey: other.publicKey,
    }
    expect(() => authorizeJoin(withGuest, impostor, undefined)).toThrow('invite_required')
  })

  it('binds an invite to one device when requested', () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const other = identity('FreesOther')
    const manifest = room(owner)
    const { code } = createInvite(manifest, owner, {
      invitee: { deviceId: guest.deviceId, publicKey: guest.publicKey },
    })
    expect(authorizeJoin(manifest, publicIdentity(guest), code).provisional).toBe(true)
    expect(() => authorizeJoin(manifest, publicIdentity(other), code)).toThrow('invite_recipient_mismatch')
  })

  it('keeps revocations append-only', () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const manifest = room(owner)
    const { code, invite } = createInvite(manifest, owner)
    const first = updateRoom(manifest, owner, {
      revokedDeviceIds: [guest.deviceId],
      revokedInviteIds: [invite.inviteId],
    })
    const second = updateRoom(first, owner, { revokedDeviceIds: [], revokedInviteIds: [] })
    expect(second.revokedDeviceIds).toContain(guest.deviceId)
    expect(second.revokedInviteIds).toContain(invite.inviteId)
    expect(() => authorizeJoin(second, publicIdentity(guest), code)).toThrow('device_revoked')
  })

  it('revokes the admitting invite and reserves the name on device removal', () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const manifest = room(owner)
    const { code, invite } = createInvite(manifest, owner)
    const joined = authorizeJoin(manifest, publicIdentity(guest), code)
    expect(joined.member.inviteId).toBe(invite.inviteId)
    const withGuest = updateRoom(manifest, owner, { members: [...manifest.members, joined.member] })
    const revoked = revokeDevice(withGuest, owner, guest.deviceId)
    expect(revoked.revokedInviteIds).toContain(invite.inviteId)
    expect(revoked.reservedGameNames).toContain('FreesGuest')

    const fresh = identity('FreesGuest')
    const freshInvite = createInvite(revoked, owner)
    expect(() => authorizeJoin(revoked, publicIdentity(fresh), freshInvite.code)).toThrow('game_name_reserved')
  })

  it('does not let one invite admit a second device after it was folded in', () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const other = identity('FreesOther')
    const manifest = room(owner)
    const { code } = createInvite(manifest, owner)
    const joined = authorizeJoin(manifest, publicIdentity(guest), code)
    const withGuest = updateRoom(manifest, owner, { members: [...manifest.members, joined.member] })
    expect(() => authorizeJoin(withGuest, publicIdentity(other), code)).toThrow('invite_already_used')
  })

  it('treats a plain member-list removal as a full revocation', () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const manifest = room(owner)
    const { code, invite } = createInvite(manifest, owner)
    const joined = authorizeJoin(manifest, publicIdentity(guest), code)
    const withGuest = updateRoom(manifest, owner, { members: [...manifest.members, joined.member] })
    const removed = updateRoom(withGuest, owner, {
      members: withGuest.members.filter((member) => member.deviceId !== guest.deviceId),
    })
    expect(removed.revokedDeviceIds).toContain(guest.deviceId)
    expect(removed.revokedInviteIds).toContain(invite.inviteId)
    expect(removed.reservedGameNames).toContain('FreesGuest')
    expect(() => authorizeJoin(removed, publicIdentity(guest), code)).toThrow('device_revoked')
  })

  it('revokes a device so old invites no longer work', () => {
    const owner = identity('FreesOwner')
    const guest = identity('FreesGuest')
    const manifest = room(owner)
    const { code } = createInvite(manifest, owner)
    const invited = authorizeJoin(manifest, publicIdentity(guest), code)
    const withGuest = updateRoom(manifest, owner, { members: [...manifest.members, invited.member] })
    const revoked = revokeDevice(withGuest, owner, guest.deviceId)
    expect(revoked.members.some((member) => member.deviceId === guest.deviceId)).toBe(false)
    expect(revoked.revokedDeviceIds).toContain(guest.deviceId)
    expect(() => authorizeJoin(revoked, publicIdentity(guest), code)).toThrow('device_revoked')
    expect(() => revokeDevice(createRoom(owner), owner, owner.deviceId)).toThrow('room_owner_cannot_be_revoked')
  })
})
