import type { EditInstanceOptions, Instance } from '@xmcl/instance'

export interface LaunchSettingsDraft {
  name: string
  memory: 'inherit' | 'auto' | 'manual' | 'default'
  minMemory: number
  maxMemory: number
  vmOverride: boolean
  vmOptions: string
  mcOverride: boolean
  mcOptions: string
  windowOverride: boolean
  width: number
  height: number
  fullscreen: boolean
  monitor?: string
  hideLauncher: 'inherit' | 'yes' | 'no'
  showLog: 'inherit' | 'yes' | 'no'
}

export function launchSettingsDraft(instance: Instance): LaunchSettingsDraft {
  return {
    name: instance.name,
    memory: instance.assignMemory === 'auto' ? 'auto' : instance.assignMemory === false ? 'default' : instance.assignMemory === true || (instance.assignMemory === undefined && (instance.minMemory !== undefined || instance.maxMemory !== undefined)) ? 'manual' : 'inherit',
    minMemory: instance.minMemory || 512,
    maxMemory: instance.maxMemory || 4096,
    vmOverride: instance.vmOptions !== undefined,
    vmOptions: instance.vmOptions?.join('\n') || '',
    mcOverride: instance.mcOptions !== undefined,
    mcOptions: instance.mcOptions?.join('\n') || '',
    windowOverride: instance.resolution !== undefined,
    width: instance.resolution?.width || 1280,
    height: instance.resolution?.height || 720,
    fullscreen: instance.resolution?.fullscreen || false,
    monitor: instance.resolution?.monitor,
    hideLauncher: instance.hideLauncher === undefined ? 'inherit' : instance.hideLauncher ? 'yes' : 'no',
    showLog: instance.showLog === undefined ? 'inherit' : instance.showLog ? 'yes' : 'no',
  }
}

function argumentsByLine(value: string) {
  if (value.includes('\0')) throw new Error('启动参数不能包含空字符。')
  return value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
}

export function launchSettingsEdit(draft: LaunchSettingsDraft): EditInstanceOptions {
  const name = draft.name.trim()
  if (!name || name.length > 60) throw new Error('实例名称应为 1–60 个字符。')
  if (draft.memory === 'manual') {
    if (![draft.minMemory, draft.maxMemory].every(value => Number.isSafeInteger(value) && value > 0)) throw new Error('内存必须为正整数（MB）。')
    if (draft.minMemory > draft.maxMemory) throw new Error('最小内存不能大于最大内存。')
  }
  if (draft.windowOverride && ![draft.width, draft.height].every(value => Number.isSafeInteger(value) && value > 0)) throw new Error('窗口宽高必须为正整数。')
  // The existing XMCL edit protocol uses null to reset optional overrides;
  // undefined properties are dropped by the renderer service serializer.
  return {
    name,
    assignMemory: draft.memory === 'inherit' ? null : draft.memory === 'auto' ? 'auto' : draft.memory === 'manual',
    minMemory: draft.memory === 'manual' ? draft.minMemory : null,
    maxMemory: draft.memory === 'manual' ? draft.maxMemory : null,
    vmOptions: draft.vmOverride ? argumentsByLine(draft.vmOptions) : null,
    mcOptions: draft.mcOverride ? argumentsByLine(draft.mcOptions) : null,
    resolution: draft.windowOverride ? { width: draft.width, height: draft.height, fullscreen: draft.fullscreen, monitor: draft.monitor } : null,
    hideLauncher: draft.hideLauncher === 'inherit' ? null : draft.hideLauncher === 'yes',
    showLog: draft.showLog === 'inherit' ? null : draft.showLog === 'yes',
  } as unknown as EditInstanceOptions
}
