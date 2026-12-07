import type { Settings } from '@xmcl/runtime-api'
import { launchSettingsEdit, type LaunchSettingsDraft } from './instanceLaunchSettings'

export function globalLaunchDraft(settings: Settings): LaunchSettingsDraft {
  return {
    name: '全局默认', memory: settings.globalAssignMemory === 'auto' ? 'auto' : settings.globalAssignMemory ? 'manual' : 'default',
    minMemory: settings.globalMinMemory || 512, maxMemory: settings.globalMaxMemory || 4096,
    vmOverride: true, vmOptions: settings.globalVmOptions.join('\n'), mcOverride: true, mcOptions: settings.globalMcOptions.join('\n'),
    windowOverride: Object.values(settings.globalResolution).some(value => value !== undefined),
    width: settings.globalResolution.width || 1280, height: settings.globalResolution.height || 720,
    fullscreen: settings.globalResolution.fullscreen || false, monitor: settings.globalResolution.monitor,
    hideLauncher: settings.globalHideLauncher ? 'yes' : 'no', showLog: settings.globalShowLog ? 'yes' : 'no',
  }
}

/** Validate the complete edit before mutating either existing settings group. */
export function globalLaunchEdits(draft: LaunchSettingsDraft, current: Settings) {
  if (draft.memory === 'inherit') throw new Error('全局设置没有更上层的内存配置。')
  const edit = launchSettingsEdit({ ...draft, name: '全局默认', vmOverride: true, mcOverride: true })
  return {
    java: {
      globalJava: current.globalJava, globalPreferredJavaVendor: current.globalPreferredJavaVendor,
      globalMinMemory: draft.memory === 'manual' ? draft.minMemory : current.globalMinMemory,
      globalMaxMemory: draft.memory === 'manual' ? draft.maxMemory : current.globalMaxMemory,
      globalAssignMemory: draft.memory === 'auto' ? 'auto' as const : draft.memory === 'manual',
      globalVmOptions: edit.vmOptions!, globalPrependCommand: current.globalPrependCommand,
    },
    instance: {
      globalMcOptions: edit.mcOptions!, globalVmOptions: edit.vmOptions!,
      globalHideLauncher: draft.hideLauncher === 'yes', globalShowLog: draft.showLog === 'yes',
      globalResolution: draft.windowOverride ? edit.resolution! : {},
      globalFastLaunch: current.globalFastLaunch, globalDisableAuthlibInjector: current.globalDisableAuthlibInjector,
      globalDisableElyByAuthlib: current.globalDisableElyByAuthlib, globalSyncGameLanguage: current.globalSyncGameLanguage,
      globalPrependCommand: current.globalPrependCommand, globalPreExecuteCommand: current.globalPreExecuteCommand,
      globalEnv: { ...current.globalEnv },
    },
  }
}
