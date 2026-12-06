import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatGameAccountLaunchError, readGameAccountSelection } from './accountSelection'
afterEach(() => vi.unstubAllGlobals())
describe('explicit game account selection', () => {
  it('defaults to device identity when storage is unavailable or empty', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied') } })
    expect(readGameAccountSelection()).toBe('')
    vi.stubGlobal('localStorage', { getItem: () => null })
    expect(readGameAccountSelection()).toBe('')
  })
  it('reads an explicit saved account without selecting another account', () => {
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'frees-game-account' ? 'selected-account' : null })
    expect(readGameAccountSelection()).toBe('selected-account')
  })
  it('explains binding failures without hiding unrelated launch errors', () => {
    expect(formatGameAccountLaunchError(new Error('room_official_account_binding_required'))).toContain('房间授权')
    expect(formatGameAccountLaunchError(new Error('other_failure'))).toBe('other_failure')
  })
})
