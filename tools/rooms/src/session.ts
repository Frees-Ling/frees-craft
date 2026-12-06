import type { AuthResult } from '../../p2p-probe/src/auth.ts'
import { publicIdentity, type IdentityFile } from '../../p2p-probe/src/identity.ts'
import {
  authorizeJoin,
  verifyRoomManifest,
  type JoinAuthorization,
  type RoomMember,
  type SignedRoomManifest,
} from './room.ts'

/**
 * Composition of D0 device-key authentication with D2 room authorization.
 *
 * The transport calls `authorizePeer` on the host for a joining guest and
 * `authorizeHost` on the guest for the chosen host. Both sides must present an
 * `AuthResult` whose room binding equals the signed manifest's room id.
 */

export class SessionAuthorizationError extends Error {
  constructor(readonly code: string) {
    super(code)
    this.name = 'SessionAuthorizationError'
  }
}

export interface AuthorizedPeer extends JoinAuthorization {
  roomId: string
  expectedGameName: string
}

export function authorizePeer(
  manifest: SignedRoomManifest,
  auth: AuthResult,
  options: { inviteCode?: string; now?: Date } = {},
): AuthorizedPeer {
  verifyRoomManifest(manifest)
  assertSameRoom(manifest, auth)
  if (auth.initiatorId === auth.responderId) throw new SessionAuthorizationError('session_self_peer')
  const authorization = authorizeJoin(manifest, auth.remote, options.inviteCode, options.now)
  if (authorization.member.deviceId !== auth.remote.deviceId) {
    throw new SessionAuthorizationError('session_member_device_mismatch')
  }
  if (authorization.member.gameName !== auth.remote.gameName) {
    throw new SessionAuthorizationError('session_member_name_mismatch')
  }
  return {
    ...authorization,
    roomId: manifest.roomId,
    expectedGameName: authorization.member.gameName,
  }
}

export function authorizeHost(
  manifest: SignedRoomManifest,
  auth: AuthResult,
): RoomMember {
  verifyRoomManifest(manifest)
  assertSameRoom(manifest, auth)
  if (auth.initiatorId === auth.responderId) throw new SessionAuthorizationError('session_self_peer')
  if (manifest.revokedDeviceIds.includes(auth.remote.deviceId)) {
    throw new SessionAuthorizationError('device_revoked')
  }
  const member = manifest.members.find((candidate) => candidate.deviceId === auth.remote.deviceId)
  if (!member) throw new SessionAuthorizationError('session_host_not_member')
  if (member.publicKey !== auth.remote.publicKey) throw new SessionAuthorizationError('session_host_key_mismatch')
  if (member.gameName !== auth.remote.gameName) throw new SessionAuthorizationError('session_host_name_mismatch')
  if (!member.canHost) throw new SessionAuthorizationError('session_host_not_authorized')
  return member
}

/** Check that the local device is listed and allowed to host this room. */
export function assertLocalHost(manifest: SignedRoomManifest, identity: IdentityFile): RoomMember {
  verifyRoomManifest(manifest)
  const member = manifest.members.find((candidate) => candidate.deviceId === identity.deviceId)
  if (!member) throw new SessionAuthorizationError('local_not_member')
  if (member.publicKey !== identity.publicKey) throw new SessionAuthorizationError('local_key_mismatch')
  if (member.gameName !== identity.gameName) throw new SessionAuthorizationError('local_name_mismatch')
  if (!member.canHost) throw new SessionAuthorizationError('local_host_not_authorized')
  return member
}

/** Check the local guest against the manifest/invite before connecting. */
export function authorizeLocalGuest(
  manifest: SignedRoomManifest,
  identity: IdentityFile,
  inviteCode?: string,
  now = new Date(),
): JoinAuthorization {
  verifyRoomManifest(manifest)
  return authorizeJoin(manifest, publicIdentity(identity), inviteCode, now)
}

function assertSameRoom(manifest: SignedRoomManifest, auth: AuthResult) {
  if (auth.roomId !== manifest.roomId) throw new SessionAuthorizationError('session_room_mismatch')
}
