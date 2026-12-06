import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'

export const manifestDomain = 'frees-craft-update-manifest-v1'

/** Deterministic JSON: object keys sorted, no whitespace. */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const keys = Object.keys(value).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
}

export function signingBytes(payload) {
  return Buffer.from(`${manifestDomain}\n${canonicalJson(payload)}`, 'utf8')
}

export function loadPrivateKey(text) {
  const raw = Buffer.from(text.trim(), 'base64')
  if (raw.byteLength === 32) {
    const prefix = Buffer.from('302e020100300506032b657004220420', 'hex')
    return createPrivateKey({ key: Buffer.concat([prefix, raw]), format: 'der', type: 'pkcs8' })
  }
  return createPrivateKey({ key: raw, format: 'der', type: 'pkcs8' })
}

export function publicKeyBase64(key) {
  const publicKey = key.type === 'private' ? createPublicKey(key) : key
  return publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
}

export function signPayload(payload, privateKey) {
  return sign(null, signingBytes(payload), privateKey).toString('base64url')
}

export function verifyPayload(payload, signature, publicKeyBase64Text) {
  const publicKey = createPublicKey({
    key: Buffer.from(publicKeyBase64Text.trim(), 'base64'),
    format: 'der',
    type: 'spki',
  })
  return verify(null, signingBytes(payload), publicKey, Buffer.from(signature, 'base64url'))
}

export function sha256File(read) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    read.on('data', (chunk) => hash.update(chunk))
    read.on('end', () => resolve(hash.digest('hex')))
    read.on('error', reject)
  })
}
