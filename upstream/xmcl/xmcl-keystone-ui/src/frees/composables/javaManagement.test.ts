import { describe, expect, it, vi } from 'vitest'
import type { JavaRecord } from '@xmcl/runtime-api'
import {
  classifyJavaOrigin,
  decideJavaRemoval,
  describeJavaCompatibility,
  describeJavaOrigin,
  formatJavaSize,
  isSameJavaRuntime,
  isSystemJavaPath,
  removeJavaWithDecision,
} from './javaManagement'

const records = [
  { path: '/java8', version: '1.8.0_442', majorVersion: 8, valid: true },
  { path: '/java17', version: '17.0.14', majorVersion: 17, valid: true },
]

describe('Java management compatibility', () => {
  it('ignores an incompatible global preference when selecting automatically', () => {
    const result = describeJavaCompatibility(records, '1.20.1', '47.4.0', undefined, '/java8')
    expect(result.selected?.path).toBe('/java17')
    expect(result.compatible).toBe(true)
    expect(result.approximate).toBe(true)
  })
  it('reports an incompatible independent override rather than silently replacing it', () => {
    const result = describeJavaCompatibility(records, '1.20.1', '47.4.0', undefined, '/java8', true)
    expect(result.selected?.path).toBe('/java8')
    expect(result.compatible).toBe(false)
  })
  it('does not approve an invalid or missing manual executable', () => {
    expect(describeJavaCompatibility([{ ...records[1], valid: false }], '1.20.1', '47.4.0', undefined, '/java17', true).compatible).toBe(false)
    expect(describeJavaCompatibility(records, '1.20.1', '47.4.0', undefined, '/missing', true).compatible).toBe(false)
  })
})

const java = (overrides: Partial<JavaRecord> = {}): JavaRecord => ({
  path: '/home/user/.freescraft/jre/temurin-17/bin/java',
  version: '17.0.14',
  majorVersion: 17,
  valid: true,
  isInternal: true,
  ...overrides,
})

describe('Java origin classification', () => {
  it('treats launcher-managed runtimes as deletable candidates', () => {
    expect(classifyJavaOrigin(java())).toBe('managed')
    expect(describeJavaOrigin(java())).toBe('Frees Craft 管理')
  })

  it('recognizes operating-system Java outside the launcher', () => {
    expect(isSystemJavaPath('/usr/lib/jvm/java-17-openjdk/bin/java')).toBe(true)
    expect(isSystemJavaPath('/Library/Java/JavaVirtualMachines/temurin-17/bin/java')).toBe(true)
    expect(isSystemJavaPath('C:\\Program Files\\Java\\jdk-17\\bin\\java.exe')).toBe(true)
    expect(classifyJavaOrigin(java({ path: '/usr/lib/jvm/java-17-openjdk/bin/java', isInternal: false }))).toBe('system')
  })

  it('treats any other external runtime as a user-added Java', () => {
    expect(classifyJavaOrigin(java({ path: '/opt/custom-jdk/bin/java', isInternal: false }))).toBe('external')
    expect(describeJavaOrigin(java({ path: '/opt/custom-jdk/bin/java', isInternal: false }))).toBe('外部（用户添加）')
  })
})

describe('Java removal safety', () => {
  it('only removes a system Java from the management list', () => {
    expect(decideJavaRemoval(java({ path: '/usr/lib/jvm/java-17/bin/java', isInternal: false }), {})).toEqual({
      kind: 'remove-record',
      origin: 'system',
    })
  })

  it('only removes a manually added external Java from the management list', () => {
    expect(decideJavaRemoval(java({ path: '/opt/custom/bin/java', isInternal: false }), {})).toEqual({
      kind: 'remove-record',
      origin: 'external',
    })
  })

  it('allows a managed Java to be deleted from disk', () => {
    expect(decideJavaRemoval(java(), {})).toEqual({ kind: 'delete-managed', origin: 'managed' })
  })

  it('refuses to remove a Java used by a running game', () => {
    expect(decideJavaRemoval(java(), { running: true })).toMatchObject({
      kind: 'blocked',
      code: 'running',
    })
    expect(decideJavaRemoval(java({ isInternal: false }), { running: true })).toMatchObject({
      kind: 'blocked',
      code: 'running',
    })
  })

  it('refuses to remove a Java still referenced by an instance', () => {
    const decision = decideJavaRemoval(java(), { referencedBy: ['我的整合包'] })
    expect(decision).toMatchObject({ kind: 'blocked', code: 'referenced' })
    expect(decision.kind === 'blocked' && decision.reason).toContain('我的整合包')
  })

  it('refuses to remove the current global default Java', () => {
    expect(decideJavaRemoval(java(), { globalDefault: true })).toMatchObject({
      kind: 'blocked',
      code: 'referenced',
    })
  })

  it('refuses to act when the usage state could not be read', () => {
    expect(decideJavaRemoval(java(), { unavailable: true })).toMatchObject({
      kind: 'blocked',
      code: 'unavailable',
    })
  })

  it('invokes the runtime removal with the uninstall flag matching the decision', async () => {
    const remove = vi.fn().mockResolvedValue(undefined)
    await removeJavaWithDecision(java({ path: '/opt/custom/bin/java', isInternal: false }), {}, remove)
    expect(remove).toHaveBeenCalledWith('/opt/custom/bin/java', false)

    remove.mockClear()
    await removeJavaWithDecision(java(), {}, remove)
    expect(remove).toHaveBeenCalledWith(java().path, true)
  })

  it('propagates deletion failures instead of reporting success', async () => {
    const remove = vi.fn().mockRejectedValue(new Error('permission denied'))
    await expect(removeJavaWithDecision(java(), {}, remove)).rejects.toThrow('permission denied')
    expect(remove).toHaveBeenCalledOnce()
  })
})

describe('Java usage formatting', () => {
  it('matches executables that share a bin directory', () => {
    expect(isSameJavaRuntime('/jre/runtime/bin/java', '/jre/runtime/bin/javaw', true)).toBe(true)
    expect(isSameJavaRuntime('/jre/first/bin/java', '/jre/second/bin/java', false)).toBe(false)
  })

  it('formats managed disk usage and reports unknown sizes honestly', () => {
    expect(formatJavaSize(undefined)).toBe('未知')
    expect(formatJavaSize(512)).toBe('512 B')
    expect(formatJavaSize(1024 * 1024 * 200)).toBe('200 MB')
  })
})
