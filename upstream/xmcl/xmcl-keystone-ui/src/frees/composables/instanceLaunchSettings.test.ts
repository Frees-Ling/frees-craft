import { describe, expect, it } from 'vitest'
import { computeInstanceEditChanges, type Instance } from '@xmcl/instance'
import { launchSettingsDraft, launchSettingsEdit } from './instanceLaunchSettings'

const instance = { name: 'Test', path: '/test', assignMemory: true, minMemory: 512, maxMemory: 4096, vmOptions: ['-XX:+UseG1GC'], mcOptions: ['--demo'], resolution: { width: 1280, height: 720 }, hideLauncher: true } as Instance

describe('instance launch settings', () => {
  it('rejects inverted, fractional, and invalid memory bounds', () => {
    const draft = launchSettingsDraft(instance)
    draft.minMemory = 8192
    expect(() => launchSettingsEdit(draft)).toThrow('最小内存')
    draft.minMemory = 512.5
    expect(() => launchSettingsEdit(draft)).toThrow('正整数')
    draft.minMemory = NaN
    expect(() => launchSettingsEdit(draft)).toThrow('正整数')
  })
  it('preserves each line as one argument, including spaces', () => {
    const draft = launchSettingsDraft(instance)
    draft.vmOptions = '-Dsome.path=/a folder/data\r\n\n-XX:+UseG1GC\n'
    expect(launchSettingsEdit(draft).vmOptions).toEqual(['-Dsome.path=/a folder/data', '-XX:+UseG1GC'])
    draft.vmOptions = '\0'
    expect(() => launchSettingsEdit(draft)).toThrow('空字符')
  })
  it('restores inheritance through the real null reset protocol after JSON IPC serialization', async () => {
    const draft = launchSettingsDraft(instance)
    draft.memory = 'inherit'; draft.vmOverride = false; draft.mcOverride = false; draft.windowOverride = false; draft.hideLauncher = 'inherit'
    const ipcEdit = JSON.parse(JSON.stringify(launchSettingsEdit(draft)))
    const changes = await computeInstanceEditChanges(instance, ipcEdit, async path => path)
    for (const key of ['assignMemory', 'minMemory', 'maxMemory', 'vmOptions', 'mcOptions', 'resolution', 'hideLauncher']) {
      expect(Object.hasOwn(changes, key)).toBe(true)
      expect(changes[key as keyof typeof changes]).toBeUndefined()
    }
  })
  it('distinguishes explicit empty arguments and false behavior from inherited values', () => {
    const draft = launchSettingsDraft(instance)
    draft.vmOptions = ''; draft.hideLauncher = 'no'
    expect(launchSettingsEdit(draft)).toMatchObject({ vmOptions: [], hideLauncher: false })
  })
  it('rejects non-positive window dimensions', () => {
    const draft = launchSettingsDraft(instance)
    draft.width = 0
    expect(() => launchSettingsEdit(draft)).toThrow('窗口宽高')
  })
  it('preserves an explicit JVM-default mode and monitor selection', () => {
    const draft = launchSettingsDraft({ ...instance, assignMemory: false, resolution: { width: 1920, height: 1080, monitor: 'monitor-2' } })
    expect(draft.memory).toBe('default')
    expect(launchSettingsEdit(draft)).toMatchObject({ assignMemory: false, resolution: { monitor: 'monitor-2' } })
  })
})
