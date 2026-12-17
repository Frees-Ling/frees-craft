import { safeTaskError } from './taskPresentation'

/** Empty is always the permanent local device identity; account changes are explicit. */
export function readGameAccountSelection() {
  try { return localStorage.getItem('frees-game-account') || '' } catch { return '' }
}

export function formatGameAccountLaunchError(error: unknown) {
  const message = safeTaskError(error)
  const requirement = /^java_incompatible:([0-9<>=, |.]+)$/.exec(message)?.[1]
  if (requirement) {
    const range = requirement.replace(/\s*\|\|\s*/g, ' 或 ').replace(/,/g, ' 且 ')
    return `找不到可用的 Java（要求 ${range}）。请在实例设置中检查 Java 路径或改为自动选择，再重新启动。`
  }
  const descriptions: Record<string, string> = {
    java_vendor_unavailable: '暂时没有可用的 Java 发行源，请在 Java 管理中刷新列表或导入本地 Java。',
    java_version_unavailable: '当前发行源没有符合要求的 Java 版本，请在 Java 管理中添加兼容版本。',
    java_runtime_unavailable: '没有适合当前系统和处理器的 Java 安装包，请在 Java 管理中导入兼容的本地 Java。',
    version_not_installed: '未找到实例对应的游戏版本，请先在实例详情中修复或安装游戏文件。',
    pre_launch_command_timeout: '启动前脚本超过 120 秒，游戏未启动。脚本可能仍在运行。',
    pre_launch_command_still_running: '该实例的启动前脚本仍在运行，请等它退出后再试。',
    game_launch_cancelled: '已取消启动，未创建游戏进程。',
    game_launch_failed: '游戏进程未能启动，请检查实例设置和启动日志后重试。',
    official_game_account_required: '请选择已保存的 Microsoft 正版账户，或切换为本机离线身份。',
    game_account_invalid_relogin_required: '当前游戏账户已失效，请在账户与皮肤中重新登录。',
    game_account_token_missing: '当前账户没有可用的游戏凭据，请重新登录。',
    room_official_account_binding_required: '该正版账户与房间授权的玩家身份不一致，无法进入此房间。',
  }
  return Object.prototype.hasOwnProperty.call(descriptions, message) ? descriptions[message] : message
}
