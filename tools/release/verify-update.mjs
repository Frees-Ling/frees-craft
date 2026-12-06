#!/usr/bin/env node
// Verify update-manifest.json against the pinned project Ed25519 public key.
// Usage: node verify-update.mjs <manifest-file> [public-key-file]
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyPayload } from './lib.mjs'

const manifestFile = process.argv[2]
if (!manifestFile) {
  console.error('usage: verify-update.mjs <manifest-file> [public-key-file]')
  process.exit(2)
}
const here = dirname(fileURLToPath(import.meta.url))
const publicKeyFile = process.argv[3] ?? join(here, 'update-public-key.txt')
const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
if (!manifest || typeof manifest.payload !== 'object' || typeof manifest.signature !== 'string') {
  console.error('invalid update manifest')
  process.exit(1)
}
const publicKey = readFileSync(publicKeyFile, 'utf8').trim()
if (!verifyPayload(manifest.payload, manifest.signature, publicKey)) {
  console.error('update manifest signature invalid')
  process.exit(1)
}
console.log(`update manifest OK: ${manifest.payload.version} (${manifest.payload.assets.length} assets)`)
