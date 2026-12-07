import { describe, expect, it } from 'vitest'
import { Settings } from '@xmcl/runtime-api'
import { globalLaunchDraft, globalLaunchEdits } from './globalLaunchSettings'
describe('global launch settings', () => {
  it('preserves fields outside the form while changing validated launch defaults', () => {
    const settings = new Settings()
    Object.assign(settings, { globalJava: '/managed/java', globalPreferredJavaVendor: 'vendor', globalEnv: { KEEP: 'value' }, globalPreExecuteCommand: 'existing-command', globalDisableAuthlibInjector: true })
    const draft = globalLaunchDraft(settings)
    draft.memory = 'manual'; draft.minMemory = 512; draft.maxMemory = 1536
    draft.vmOptions = '-Dpath=/a directory\n-XX:+UseG1GC'; draft.hideLauncher = 'no'
    const edit = globalLaunchEdits(draft, settings)
    expect(edit.java).toMatchObject({ globalJava: '/managed/java', globalPreferredJavaVendor: 'vendor', globalMinMemory: 512, globalMaxMemory: 1536, globalAssignMemory: true, globalVmOptions: ['-Dpath=/a directory', '-XX:+UseG1GC'] })
    expect(edit.instance).toMatchObject({ globalEnv: { KEEP: 'value' }, globalPreExecuteCommand: 'existing-command', globalDisableAuthlibInjector: true, globalHideLauncher: false })
    expect(settings.globalAssignMemory).toBe(false)
  })
  it('validates the whole edit before any settings are changed', () => {
    const settings = new Settings(), draft = globalLaunchDraft(settings)
    draft.memory = 'manual'; draft.minMemory = 4096; draft.maxMemory = 1024
    expect(() => globalLaunchEdits(draft, settings)).toThrow('最小内存')
    expect(settings.globalMinMemory).toBe(0)
    draft.memory = 'inherit'
    expect(() => globalLaunchEdits(draft, settings)).toThrow('更上层')
  })
  it('clears explicit empty argument arrays and resets the global window without erasing stored memory bounds', () => {
    const settings = new Settings()
    Object.assign(settings, { globalMaxMemory: 8192, globalVmOptions: ['-old'], globalResolution: { width: 1920, height: 1080, monitor: 'screen2' } })
    const draft = globalLaunchDraft(settings)
    expect(draft.monitor).toBe('screen2')
    draft.vmOptions = ''; draft.windowOverride = false; draft.memory = 'auto'
    const edit = globalLaunchEdits(draft, settings)
    expect(edit.java).toMatchObject({ globalAssignMemory: 'auto', globalMaxMemory: 8192, globalVmOptions: [] })
    expect(edit.instance.globalResolution).toEqual({})
  })
})
