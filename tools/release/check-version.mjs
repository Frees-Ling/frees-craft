#!/usr/bin/env node
// VERSION is authoritative. --write synchronizes generated package metadata.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
const root = fileURLToPath(new URL('../../', import.meta.url))
const version = readFileSync(resolve(root, 'VERSION'), 'utf8').trim()
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*)?$/.test(version)) throw new Error('Invalid VERSION SemVer')
const expectIndex = process.argv.indexOf('--expect')
if (expectIndex !== -1 && process.argv[expectIndex + 1]?.replace(/^v/, '') !== version) throw new Error('Requested release does not match VERSION')
for (const file of ['package.json', 'upstream/xmcl/xmcl-electron-app/package.json']) {
  const path = resolve(root, file)
  const data = JSON.parse(readFileSync(path, 'utf8'))
  if (data.version === version) continue
  if (!process.argv.includes('--write')) throw new Error(`${file} version differs from VERSION`)
  data.version = version
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n')
}
console.log(`Version consistent: ${version}`)
