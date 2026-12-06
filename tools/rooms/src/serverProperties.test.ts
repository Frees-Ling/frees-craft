import { describe, expect, it } from 'vitest'
import { defaultRules } from '../../../upstream/xmcl/packages/frees-craft/src/rooms/room.ts'
import { mergeServerProperties, roomToServerConfig } from '../../../upstream/xmcl/packages/frees-craft/src/rooms/serverProperties.ts'

describe('room rules -> server settings', () => {
  it('maps offline/online mode and game rules without granting OP', () => {
    const offline = roomToServerConfig({ ...defaultRules, pvp: true, maxPlayers: 6, keepInventory: false }, 'offline-private')
    expect(offline.properties).toEqual({
      'online-mode': 'false',
      pvp: 'true',
      difficulty: 'normal',
      gamemode: 'survival',
      'max-players': '6',
    })
    expect(offline.properties).not.toHaveProperty('allow-cheats')
    expect(offline.gameRules.keepInventory).toBe('false')

    const online = roomToServerConfig(defaultRules, 'official-online')
    expect(online.properties['online-mode']).toBe('true')
  })

  it('replaces keys in place and preserves comments and unrelated settings', () => {
    const existing = [
      '# managed by Frees Craft',
      'online-mode=true',
      'pvp=true',
      'motd=Frees',
      'difficulty=hard',
      '',
    ].join('\n')
    const merged = mergeServerProperties(existing, {
      'online-mode': 'false',
      pvp: 'false',
      'max-players': '8',
    })
    expect(merged).toBe([
      '# managed by Frees Craft',
      'online-mode=false',
      'pvp=false',
      'motd=Frees',
      'difficulty=hard',
      'max-players=8',
      '',
    ].join('\n'))
    expect(merged.match(/^online-mode=/gm)).toHaveLength(1)
  })

  it('rejects newline injection and invalid keys', () => {
    expect(() => mergeServerProperties('', { 'motd': 'a\nb' })).toThrow('property_value_invalid')
    expect(() => mergeServerProperties('', { 'bad key': 'x' })).toThrow('property_key_invalid')
  })
})
