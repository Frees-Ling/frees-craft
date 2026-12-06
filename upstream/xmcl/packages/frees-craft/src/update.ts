import { createPublicKey, verify } from 'node:crypto'
import { canonicalJson } from './rooms/room'

export const updateManifestDomain = 'frees-craft-update-manifest-v1'

/**
 * Pinned release-signing public key. The matching private key lives only in
 * the release workflow secret; it is never shipped or committed.
 */
export const updatePublicKey = 'MCowBQYDK2VwAyEAr5XeaVC8CdVynd8IMOISxaSs+PEou/4fS57uW/QtVE8='

export interface UpdateAsset {
  name: string
  bytes: number
  sha256: string
}

export interface UpdatePayload {
  schemaVersion: 1
  product: 'frees-craft'
  version: string
  channel: 'stable' | 'prerelease'
  generatedAt: string
  assets: UpdateAsset[]
}

export interface SignedUpdateManifest {
  payload: UpdatePayload
  signature: string
}

export function updateSigningBytes(payload: UpdatePayload) {
  return Buffer.from(`${updateManifestDomain}\n${canonicalJson(payload)}`, 'utf8')
}

export function verifyUpdateManifest(manifest: SignedUpdateManifest, publicKey = updatePublicKey): UpdatePayload {
  const payload = manifest?.payload
  if (!payload || typeof payload !== 'object') throw new Error('update_manifest_invalid')
  if (payload.schemaVersion !== 1) throw new Error('update_manifest_schema_unsupported')
  if (payload.product !== 'frees-craft') throw new Error('update_manifest_product_invalid')
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(payload.version)) throw new Error('update_manifest_version_invalid')
  if (payload.channel !== 'stable' && payload.channel !== 'prerelease') throw new Error('update_manifest_channel_invalid')
  if (typeof payload.generatedAt !== 'string' || Number.isNaN(Date.parse(payload.generatedAt))) {
    throw new Error('update_manifest_date_invalid')
  }
  if (!Array.isArray(payload.assets) || payload.assets.length > 64) throw new Error('update_manifest_assets_invalid')
  for (const asset of payload.assets) {
    if (!asset || typeof asset.name !== 'string' || asset.name.length > 256 || !/^[A-Za-z0-9._+-]+$/.test(asset.name)) {
      throw new Error('update_asset_name_invalid')
    }
    if (!/^[a-f0-9]{64}$/.test(asset.sha256)) throw new Error('update_asset_hash_invalid')
    if (!Number.isSafeInteger(asset.bytes) || asset.bytes < 0) throw new Error('update_asset_size_invalid')
  }
  if (typeof manifest.signature !== 'string' || manifest.signature.length > 256) throw new Error('update_signature_invalid')
  const key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' })
  if (!verify(null, updateSigningBytes(payload), key, Buffer.from(manifest.signature, 'base64url'))) {
    throw new Error('update_signature_invalid')
  }
  return payload
}

/** Compare dotted semantic versions; returns >0 when a is newer than b. */
export function compareVersions(a: string, b: string) {
  const parse = (value: string) => {
    const [core, pre = ''] = value.replace(/^v/, '').split('-', 2)
    const numbers = core.split('.').map((part) => Number.parseInt(part, 10) || 0)
    while (numbers.length < 3) numbers.push(0)
    return { numbers, pre: pre.split('.').filter(Boolean) }
  }
  const left = parse(a)
  const right = parse(b)
  for (let index = 0; index < 3; index++) {
    if (left.numbers[index] !== right.numbers[index]) return left.numbers[index] - right.numbers[index]
  }
  if (!left.pre.length && right.pre.length) return 1
  if (left.pre.length && !right.pre.length) return -1
  for (let index = 0; index < Math.max(left.pre.length, right.pre.length); index++) {
    const l = left.pre[index]
    const r = right.pre[index]
    if (l === undefined) return -1
    if (r === undefined) return 1
    const ln = /^\d+$/.test(l) ? Number(l) : undefined
    const rn = /^\d+$/.test(r) ? Number(r) : undefined
    if (ln !== undefined && rn !== undefined && ln !== rn) return ln - rn
    if (ln !== undefined && rn === undefined) return -1
    if (ln === undefined && rn !== undefined) return 1
    if (l !== r) return l < r ? -1 : 1
  }
  return 0
}
