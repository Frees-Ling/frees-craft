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
  it('explains the actual runtime requirement and where to repair the pin', () => {
    const message = formatGameAccountLaunchError({ message: 'java_incompatible:=17 || =21' })
    expect(message).toContain('=17 或 =21')
    expect(message).toContain('自动选择')
    expect(formatGameAccountLaunchError('java_runtime_unavailable')).toContain('处理器')
    expect(formatGameAccountLaunchError('version_not_installed')).toContain('实例详情')
  })
  it('keeps useful launch failures without displaying private parameters', () => {
    const message = formatGameAccountLaunchError(new Error('read failed https://example.invalid/api?key=fixture token=placeholder'))
    expect(message).toContain('read failed')
    expect(message).not.toContain('fixture')
    expect(message).not.toContain('placeholder')
  })
  it('explains binding failures without hiding unrelated launch errors', () => {
    expect(formatGameAccountLaunchError(new Error('room_official_account_binding_required'))).toContain('房间授权')
    expect(formatGameAccountLaunchError(new Error('other_failure'))).toBe('other_failure')
  })
})
