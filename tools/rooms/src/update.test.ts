import { generateKeyPairSync, sign } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  compareVersions,
  updateSigningBytes,
  verifyUpdateManifest,
  type SignedUpdateManifest,
  type UpdatePayload,
} from '../../../upstream/xmcl/packages/frees-craft/src/update.ts'

function manifest(version = '0.1.0-alpha.3'): UpdatePayload {
  return {
    schemaVersion: 1,
    product: 'frees-craft',
    version,
    channel: version.includes('-') ? 'prerelease' : 'stable',
    generatedAt: '2026-12-07T00:00:00.000Z',
    assets: [{ name: 'frees-craft-test.dmg', bytes: 3, sha256: 'a'.repeat(64) }],
  }
}

describe('signed update manifest', () => {
  it('accepts a valid signature and rejects tampering', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519')
    const publicKeyText = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
    const payload = manifest()
    const signed: SignedUpdateManifest = {
      payload,
      signature: sign(null, updateSigningBytes(payload), privateKey).toString('base64url'),
    }
    expect(verifyUpdateManifest(signed, publicKeyText).version).toBe('0.1.0-alpha.3')

    const tampered = { ...signed, payload: { ...payload, version: '0.1.0-alpha.9' } }
    expect(() => verifyUpdateManifest(tampered, publicKeyText)).toThrow('update_signature_invalid')
    const badAsset = { ...payload, assets: [{ ...payload.assets[0], name: '../escape.exe' }] }
    const badSignature = sign(null, updateSigningBytes(badAsset as UpdatePayload), privateKey).toString('base64url')
    expect(() => verifyUpdateManifest({ payload: badAsset as UpdatePayload, signature: badSignature }, publicKeyText))
      .toThrow('update_asset_name_invalid')
  })

  it('compares stable and prerelease versions', () => {
    expect(compareVersions('0.1.0-alpha.3', '0.1.0-alpha.2')).toBeGreaterThan(0)
    expect(compareVersions('0.1.0', '0.1.0-alpha.9')).toBeGreaterThan(0)
    expect(compareVersions('0.1.0-alpha.10', '0.1.0-alpha.2')).toBeGreaterThan(0)
    expect(compareVersions('v0.2.0', '0.1.9')).toBeGreaterThan(0)
    expect(compareVersions('0.1.0', '0.1.0')).toBe(0)
  })
})
