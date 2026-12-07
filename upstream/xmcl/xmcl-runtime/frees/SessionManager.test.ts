import { describe, expect, it, vi } from 'vitest'
import { SessionManager } from './SessionManager'
function connection(id: string, roomId = 'room') {
  return { connectionId: id, roomId, role: 'host' as const, manual: { peer: { id }, close: vi.fn() }, network: { dispose: vi.fn(async () => {}) } } as unknown as Parameters<SessionManager['add']>[0]
}
describe('independent member sessions', () => {
  it('adding/closing one member retains the other peer and resources', async () => {
    const manager = new SessionManager()
    const first = manager.add(connection('first')); const second = manager.add(connection('second'))
    manager.bindAuthenticated(first, { deviceId: 'A', gameName: 'Alice' })
    manager.bindAuthenticated(second, { deviceId: 'B', gameName: 'Bob' })
    first.gateway = { close: vi.fn(async () => {}) }
    await manager.closeMember('room', 'A')
    expect(manager.isCurrent(first)).toBe(false)
    expect(manager.isCurrent(second)).toBe(true)
    expect(second.authorized).toBe(true)
    expect(second.manual.close).not.toHaveBeenCalled()
    expect(second.network.dispose).not.toHaveBeenCalled()
    expect(first.gateway.close).toHaveBeenCalledOnce()
    expect(() => manager.bindAuthenticated(first, { deviceId: 'A', gameName: 'Alice' })).toThrow('session_closed')
  })
  it('rejects cross-member game identity reuse and device rebinds', () => {
    const manager = new SessionManager(); const a = manager.add(connection('a')); const b = manager.add(connection('b'))
    manager.bindAuthenticated(a, { deviceId: 'A', gameName: 'Alice' })
    expect(() => manager.bindAuthenticated(b, { deviceId: 'B', gameName: 'ALICE' })).toThrow('session_game_identity_conflict')
    expect(() => manager.bindAuthenticated(b, { deviceId: 'A', gameName: 'Other' })).toThrow('session_device_already_connected')
    expect(() => manager.bindAuthenticated(a, { deviceId: 'B', gameName: 'Bob' })).toThrow('session_identity_changed')
  })
  it('requires explicit connection selection for concurrent offers', () => {
    const manager = new SessionManager(); const a = manager.add(connection('a')); manager.add(connection('b'))
    expect(() => manager.forAnswer()).toThrow('session_connection_id_required')
    expect(manager.forAnswer('a')).toBe(a)
  })
  it('still disposes the network and gateway after a peer cleanup error', async () => {
    const manager = new SessionManager(); const a = manager.add(connection('a')); a.gateway = { close: vi.fn(async () => {}) }
    vi.mocked(a.manual.close).mockImplementation(() => { throw new Error('close failure') })
    await expect(manager.close('a')).rejects.toThrow('session_cleanup_failed')
    expect(a.network.dispose).toHaveBeenCalledOnce(); expect(a.gateway.close).toHaveBeenCalledOnce()
    await manager.close('a')
  })
})
