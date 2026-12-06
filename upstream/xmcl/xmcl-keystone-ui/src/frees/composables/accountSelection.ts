/** Empty is always the permanent local device identity; account changes are explicit. */
export function readGameAccountSelection() {
  try { return localStorage.getItem('frees-game-account') || '' } catch { return '' }
}

export function formatGameAccountLaunchError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  const descriptions: Record<string, string> = {
    official_game_account_required: '请选择已保存的 Microsoft 正版账户，或切换为本机离线身份。',
    game_account_invalid_relogin_required: '当前游戏账户已失效，请在账户与皮肤中重新登录。',
    game_account_token_missing: '当前账户没有可用的游戏凭据，请重新登录。',
    room_official_account_binding_required: '该正版账户与房间授权的玩家身份不一致，无法进入此房间。',
  }
  return descriptions[message] || message
}
