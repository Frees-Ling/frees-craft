import { randomUUID } from 'node:crypto'
import type { FreesCraftSessionStatus } from '@xmcl/runtime-api'
import type { ManualPeer, ProbeLocalNetwork } from '@xmcl/frees-craft'

export interface ManagedSession {
  connectionId: string
  roomId: string
  role: 'host' | 'guest'
  manual: ManualPeer
  network: ProbeLocalNetwork
  remoteDeviceId?: string
  remoteGameName?: string
  authorized: boolean
  joinPort?: number
  gateway?: { close(): Promise<void> }
  error?: string
  status: FreesCraftSessionStatus
  remoteOfflineUuid?: string
  provisional?: boolean
  offerDigest?: string
}

/** Owns resources per connection; signed room authorization remains in the service. */
export class SessionManager {
  private readonly sessions = new Map<string, ManagedSession>()

  add(input: Pick<ManagedSession, 'roomId' | 'role' | 'manual' | 'network'> & { connectionId?: string }) {
    const connectionId = input.connectionId ?? input.manual.peer.id ?? randomUUID()
    if (this.sessions.has(connectionId)) throw new Error('session_connection_exists')
    const session: ManagedSession = { ...input, connectionId, authorized: false, status: input.role === 'host' ? 'offering' : 'answering' }
    this.sessions.set(connectionId, session)
    return session
  }

  get(connectionId: string) { return this.sessions.get(connectionId) }
  list(roomId?: string) { return [...this.sessions.values()].filter(s => !roomId || s.roomId === roomId) }
  isCurrent(session: ManagedSession) { return this.sessions.get(session.connectionId) === session }

  /** The caller must first verify auth and current membership/revocation. */
  bindAuthenticated(session: ManagedSession, remote: { deviceId: string; gameName: string }) {
    if (!this.isCurrent(session)) throw new Error('session_closed')
    if (!remote.deviceId || !remote.gameName) throw new Error('session_identity_invalid')
    if (session.remoteDeviceId && (session.remoteDeviceId !== remote.deviceId || session.remoteGameName !== remote.gameName)) throw new Error('session_identity_changed')
    for (const other of this.list(session.roomId)) {
      if (other === session || !other.authorized) continue
      if (other.remoteDeviceId === remote.deviceId) throw new Error('session_device_already_connected')
      if (other.remoteGameName?.toLowerCase() === remote.gameName.toLowerCase()) throw new Error('session_game_identity_conflict')
    }
    session.remoteDeviceId = remote.deviceId
    session.remoteGameName = remote.gameName
    session.authorized = true
  }

  /** Never guess which pending offer owns an answer when there is more than one. */
  forAnswer(connectionId?: string) {
    if (connectionId) {
      const session = this.get(connectionId)
      if (!session || session.role !== 'host') throw new Error('session_not_started')
      return session
    }
    const pending = this.list().filter(s => s.role === 'host' && !s.authorized)
    if (pending.length !== 1) throw new Error(pending.length ? 'session_connection_id_required' : 'session_not_started')
    return pending[0]
  }

  async close(connectionId: string) {
    const session = this.get(connectionId)
    if (!session) return
    // Detach first: late auth/proxy callbacks must check isCurrent before mutating state.
    this.sessions.delete(connectionId)
    session.authorized = false
    const results = await Promise.allSettled([
      Promise.resolve().then(() => session.manual.close()),
      Promise.resolve().then(() => session.gateway?.close()),
      Promise.resolve().then(() => session.network.dispose()),
    ])
    const failures = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
    if (failures.length) throw new AggregateError(failures.map(r => r.reason), 'session_cleanup_failed')
  }

  async closeMember(roomId: string, remoteDeviceId: string) {
    await Promise.all(this.list(roomId).filter(s => s.remoteDeviceId === remoteDeviceId).map(s => this.close(s.connectionId)))
  }
  async closeRoom(roomId: string) { await Promise.all(this.list(roomId).map(s => this.close(s.connectionId))) }
  async closeAll() { await Promise.all(this.list().map(s => this.close(s.connectionId))) }
}
