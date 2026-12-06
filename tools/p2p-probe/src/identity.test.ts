import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createIdentity,
  deviceIdFor,
  loadOrCreateIdentity,
  offlineUuidFor,
  readIdentity,
  signWithIdentity,
  verifyWithPublicKey,
} from '../../../upstream/xmcl/packages/frees-craft/src/identity.ts'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'frees-identity-'))
}

describe('offline identity', () => {
  it('matches Java UUID.nameUUIDFromBytes for OfflinePlayer names', () => {
    expect(offlineUuidFor('Notch')).toBe('b50ad385-829d-3141-a216-7e7d7539ba7f')
    expect(offlineUuidFor('FreesExample')).toBe('b9c3f243-f75b-3be3-be8f-2ecfbb97bf9f')
  })

  it('persists one fixed key, device id and game name across restarts', () => {
    const dir = tempDir()
    const first = loadOrCreateIdentity(dir, { gameName: 'FreesHost' })
    const second = loadOrCreateIdentity(dir, { gameName: 'DifferentName' })
    expect(second.deviceId).toBe(first.deviceId)
    expect(second.gameName).toBe('FreesHost')
    expect(second.offlineUuid).toBe(first.offlineUuid)
    expect(second.publicKey).toBe(first.publicKey)
    expect(second.privateKey).toBe(first.privateKey)
    expect(second.deviceId).toBe(deviceIdFor(second.publicKey))
    expect(statSync(join(dir, 'identity.json')).mode & 0o777).toBe(0o600)
  })

  it('signs and verifies a challenge, rejecting tampering', () => {
    const identity = createIdentity(tempDir(), { gameName: 'FreesSigner' })
    const payload = 'frees-auth-v1\nroom\nA\nB\nnonceA\nnonceB'
    const signature = signWithIdentity(identity, payload)
    expect(verifyWithPublicKey(identity.publicKey, payload, signature)).toBe(true)
    expect(verifyWithPublicKey(identity.publicKey, `${payload}!`, signature)).toBe(false)
    expect(verifyWithPublicKey(identity.publicKey, payload, signature.slice(0, -4))).toBe(false)
  })

  it('rejects invalid game names and corrupt identity files', () => {
    expect(() => createIdentity(tempDir(), { gameName: 'bad name' })).toThrow('invalid_game_name')
    expect(() => createIdentity(tempDir(), { gameName: 'more_than_16_chars' })).toThrow('invalid_game_name')
    const dir = tempDir()
    const file = join(dir, 'identity.json')
    writeFileSync(file, '{"version":1}')
    expect(() => readIdentity(file)).toThrow('identity_invalid')
  })

  it('detects a modified offline UUID in the identity file', () => {
    const dir = tempDir()
    createIdentity(dir, { gameName: 'FreesUuid' })
    const file = join(dir, 'identity.json')
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    parsed.offlineUuid = '00000000-0000-3000-8000-000000000000'
    writeFileSync(file, JSON.stringify(parsed))
    expect(() => readIdentity(file)).toThrow('identity_uuid_mismatch')
  })
})
