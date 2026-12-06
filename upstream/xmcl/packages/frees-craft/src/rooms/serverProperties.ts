import type { AuthMode, RoomRules } from './room.ts'

/**
 * Map signed room rules to the server-side settings that enforce them.
 *
 * `allow-cheats` has no direct server.properties equivalent. Minecraft
 * commands are permission-based, so this module never grants OP automatically;
 * authorized admins must be placed in ops.json deliberately. The signed
 * manifest remains the source of truth for what the room allows.
 */
export interface RoomServerConfig {
  properties: Record<string, string>
  gameRules: Record<string, string>
}

export function roomToServerConfig(rules: RoomRules, authMode: AuthMode): RoomServerConfig {
  return {
    properties: {
      'online-mode': authMode === 'official-online' ? 'true' : 'false',
      pvp: String(rules.pvp),
      difficulty: rules.difficulty,
      gamemode: rules.gameMode,
      'max-players': String(rules.maxPlayers),
    },
    gameRules: {
      keepInventory: String(rules.keepInventory),
    },
  }
}

/**
 * Replace matching `key=value` lines and append missing keys. Comments,
 * unrelated keys and existing ordering are preserved. A value containing
 * newlines is rejected because it would break the properties file.
 */
export function mergeServerProperties(existing: string, desired: Record<string, string>): string {
  const remaining = new Map(Object.entries(desired))
  for (const [key, value] of remaining) {
    if (!/^[A-Za-z0-9._-]+$/.test(key)) throw new Error(`property_key_invalid:${key}`)
    if (/[\r\n]/.test(value)) throw new Error(`property_value_invalid:${key}`)
  }
  const lines = existing.length > 0 ? existing.replace(/\n$/, '').split(/\r?\n/) : []
  const output = lines.map((line) => {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) return line
    const equals = line.indexOf('=')
    if (equals < 0) return line
    const key = line.slice(0, equals).trim()
    if (!remaining.has(key)) return line
    const value = remaining.get(key)!
    remaining.delete(key)
    return `${key}=${value}`
  })
  for (const [key, value] of remaining) output.push(`${key}=${value}`)
  return output.length > 0 ? `${output.join('\n')}\n` : ''
}
