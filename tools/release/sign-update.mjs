#!/usr/bin/env node
// Build a signed update manifest for the files in one release directory.
// Usage: FREES_UPDATE_SIGNING_KEY=<base64 PKCS8 or 32-byte seed> node sign-update.mjs <assets-dir> <version> <out-file>
import { createReadStream, existsSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadPrivateKey, signPayload, sha256File } from './lib.mjs'

const [assetsDir, version, outFile = 'update-manifest.json'] = process.argv.slice(2)
if (!assetsDir || !version) {
  console.error('usage: sign-update.mjs <assets-dir> <version> [out-file]')
  process.exit(2)
}
const secret = process.env.FREES_UPDATE_SIGNING_KEY
if (!secret) {
  console.error('FREES_UPDATE_SIGNING_KEY is required')
  process.exit(2)
}
if (!existsSync(assetsDir)) {
  console.error(`missing assets directory: ${assetsDir}`)
  process.exit(2)
}

const ignored = new Set(['update-manifest.json', 'update-manifest.json.sig', 'SHA256SUMS'])
const assets = []
for (const name of readdirSync(assetsDir).sort()) {
  if (ignored.has(name) || name.endsWith('.blockmap')) continue
  const file = join(assetsDir, name)
  const stat = statSync(file)
  if (!stat.isFile()) continue
  assets.push({
    name,
    bytes: stat.size,
    sha256: await sha256File(createReadStream(file)),
  })
}
const payload = {
  schemaVersion: 1,
  product: 'frees-craft',
  version,
  channel: version.includes('-') ? 'prerelease' : 'stable',
  generatedAt: new Date().toISOString(),
  assets,
}
const privateKey = loadPrivateKey(secret)
const signature = signPayload(payload, privateKey)
writeFileSync(outFile, `${JSON.stringify({ payload, signature }, null, 2)}\n`, { mode: 0o644 })
writeFileSync(`${outFile}.sig`, `${signature}\n`, { mode: 0o644 })
console.log(`signed update manifest: ${outFile} (${assets.length} assets)`)
