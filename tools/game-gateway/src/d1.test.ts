import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { runD1Check } from './d1Check.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const serverJar = resolve(process.env.FREES_MC_SERVER_JAR ?? join(root, '.local/d1/server/server.jar'))
const available = existsSync(serverJar)
const temp = available ? mkdtempSync(join(tmpdir(), 'frees-d1-test-')) : undefined

afterAll(() => {
  if (temp) rmSync(temp, { recursive: true, force: true })
})

describe('D1 real vanilla server check', () => {
  it.skipIf(!available)(
    'binds the fixed offline name/UUID and rejects impersonation through the gateway',
    async () => {
      const result = await runD1Check({
        serverJar,
        identityDir: join(temp!, 'identity'),
        workDir: join(temp!, 'server'),
        timeoutMs: 180_000,
      })
      expect(result.ok, result.serverLogTail.join('\n')).toBe(true)
      expect(result.loginThroughGateway.name).toBe(result.identity.gameName)
      expect(result.loginThroughGateway.uuid).toBe(result.identity.offlineUuid)
      expect(result.room.gameName).toBe(result.identity.gameName)
      expect(result.room.roomId).toMatch(/^[a-f0-9]{32}$/)
      expect(result.room.revision).toBe(1)
      expect(result.directImpersonationAccepted).toBe(true)
      expect(result.gatewayImpersonationRejected).toBe(true)
      expect(result.observedGameRules.keepInventory).toBe('true')
      expect(result.observedGameRules.difficulty?.toLowerCase()).toBe('normal')
      expect(result.gatewayDecisions).toContainEqual(expect.objectContaining({
        result: 'rejected',
        reason: 'game_name_mismatch',
      }))
    },
    240_000,
  )
})
