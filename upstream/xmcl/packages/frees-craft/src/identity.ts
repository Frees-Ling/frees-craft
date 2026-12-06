import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/**
 * D0 probe identity.
 *
 * One persistent Ed25519 keypair per local profile. The device id is derived
 * from the public key, the offline game name is fixed for the lifetime of the
 * profile, and the offline UUID follows Java's UUID.nameUUIDFromBytes over
 * `OfflinePlayer:<name>` so a real offline server sees the same UUID.
 *
 * This is a probe-grade implementation: the private key is stored in a
 * user-only file. D1 will move it behind the OS credential store.
 */

export const identityFileVersion = 1
export const gameNamePattern = /^[A-Za-z0-9_]{1,16}$/

export interface IdentityFile {
  version: typeof identityFileVersion
  deviceId: string
  gameName: string
  displayName: string
  offlineUuid: string
  publicKey: string
  privateKey: string
  createdAt: string
}

export interface PublicIdentity {
  deviceId: string
  gameName: string
  displayName: string
  offlineUuid: string
  publicKey: string
}

export interface CreateIdentityOptions {
  gameName?: string
  displayName?: string
}

export function identityPath(dir: string) {
  return join(dir, 'identity.json')
}

export function loadOrCreateIdentity(dir: string, options: CreateIdentityOptions = {}): IdentityFile {
  const file = identityPath(dir)
  if (existsSync(file)) {
    return readIdentity(file)
  }
  return createIdentity(dir, options)
}

export function readIdentity(file: string): IdentityFile {
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`identity_read_failed:${file}:${(error as Error).message}`)
  }
  if (!isIdentityFile(parsed)) {
    throw new Error(`identity_invalid:${file}`)
  }
  // Validate that the stored key material is actually usable.
  publicKeyObject(parsed.publicKey)
  createPrivateKey({ key: Buffer.from(parsed.privateKey, 'base64'), format: 'der', type: 'pkcs8' })
  if (parsed.offlineUuid !== offlineUuidFor(parsed.gameName)) {
    throw new Error(`identity_uuid_mismatch:${file}`)
  }
  return parsed
}

export function createIdentity(dir: string, options: CreateIdentityOptions = {}): IdentityFile {
  const gameName = options.gameName ?? randomGameName()
  if (!gameNamePattern.test(gameName)) {
    throw new Error(`invalid_game_name:${gameName}`)
  }
  const displayName = options.displayName ?? gameName
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const publicDer = publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
  const privateDer = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')
  const identity: IdentityFile = {
    version: identityFileVersion,
    deviceId: deviceIdFor(publicDer),
    gameName,
    displayName,
    offlineUuid: offlineUuidFor(gameName),
    publicKey: publicDer,
    privateKey: privateDer,
    createdAt: new Date().toISOString(),
  }
  saveIdentity(dir, identity)
  return identity
}

/** Persist an existing identity atomically with user-only permissions. */
export function saveIdentity(dir: string, identity: IdentityFile) {
  if (!isIdentityFile(identity)) throw new Error('identity_invalid')
  publicKeyObject(identity.publicKey)
  createPrivateKey({ key: Buffer.from(identity.privateKey, 'base64'), format: 'der', type: 'pkcs8' })
  if (identity.offlineUuid !== offlineUuidFor(identity.gameName)) {
    throw new Error('identity_uuid_mismatch')
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  try {
    chmodSync(dir, 0o700)
  } catch {
    // Best effort on platforms that do not support POSIX modes.
  }
  const target = identityPath(dir)
  const temporary = `${target}.${randomBytes(6).toString('hex')}.tmp`
  writeFileSync(temporary, `${JSON.stringify(identity, null, 2)}\n`, { mode: 0o600 })
  renameSync(temporary, target)
  try {
    chmodSync(target, 0o600)
  } catch {
    // Best effort.
  }
}

export function publicIdentity(identity: IdentityFile): PublicIdentity {
  return {
    deviceId: identity.deviceId,
    gameName: identity.gameName,
    displayName: identity.displayName,
    offlineUuid: identity.offlineUuid,
    publicKey: identity.publicKey,
  }
}

export function deviceIdFor(publicKeyBase64: string) {
  return createHash('sha256').update(Buffer.from(publicKeyBase64, 'base64')).digest('hex')
}

export function publicKeyObject(publicKeyBase64: string) {
  return createPublicKey({
    key: Buffer.from(publicKeyBase64, 'base64'),
    format: 'der',
    type: 'spki',
  })
}

export function signWithIdentity(identity: IdentityFile, data: string | Buffer) {
  const key = createPrivateKey({
    key: Buffer.from(identity.privateKey, 'base64'),
    format: 'der',
    type: 'pkcs8',
  })
  return sign(null, Buffer.from(data), key).toString('base64')
}

export function verifyWithPublicKey(publicKeyBase64: string, data: string | Buffer, signature: string) {
  try {
    return verify(
      null,
      Buffer.from(data),
      publicKeyObject(publicKeyBase64),
      Buffer.from(signature, 'base64'),
    )
  } catch {
    return false
  }
}

/**
 * Java's UUID.nameUUIDFromBytes: MD5, then set version 3 and IETF variant.
 * Minecraft derives offline player UUIDs from `OfflinePlayer:<gameName>`.
 */
export function offlineUuidFor(gameName: string) {
  const hash = createHash('md5').update(`OfflinePlayer:${gameName}`, 'utf8').digest()
  hash[6] = (hash[6] & 0x0f) | 0x30
  hash[8] = (hash[8] & 0x3f) | 0x80
  const hex = hash.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function randomGameName() {
  return `Frees_${randomBytes(3).toString('hex').slice(0, 4)}`
}

function isIdentityFile(value: unknown): value is IdentityFile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return (
    record.version === identityFileVersion &&
    typeof record.deviceId === 'string' &&
    /^[a-f0-9]{64}$/.test(record.deviceId) &&
    typeof record.gameName === 'string' &&
    gameNamePattern.test(record.gameName) &&
    typeof record.displayName === 'string' &&
    typeof record.offlineUuid === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-3[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(record.offlineUuid) &&
    typeof record.publicKey === 'string' &&
    record.publicKey.length > 0 &&
    record.publicKey.length <= 512 &&
    typeof record.privateKey === 'string' &&
    record.privateKey.length > 0 &&
    record.privateKey.length <= 1024 &&
    typeof record.createdAt === 'string'
  )
}

export function ensureParentDir(file: string) {
  mkdirSync(dirname(file), { recursive: true })
}
