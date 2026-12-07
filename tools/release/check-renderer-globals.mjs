#!/usr/bin/env node
// Production renderer guard: a minifier once dropped `class AnyVersionPredicate`
// while keeping `new AnyVersionPredicate`, crashing the instance page at runtime.
// The class declaration and use must travel together; otherwise fail the build.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = fileURLToPath(new URL('../../', import.meta.url))
const assetsDir = process.argv[2] ?? join(repoRoot, 'upstream/xmcl/xmcl-keystone-ui/dist/assets')
const files = readdirSync(assetsDir).filter((name) => name.endsWith('.js'))
const broken = []
for (const name of files) {
  const code = readFileSync(join(assetsDir, name), 'utf8')
  if (/\bnew AnyVersionPredicate\b/.test(code) && !/\bclass AnyVersionPredicate\b/.test(code)) {
    broken.push(name)
  }
}
if (broken.length) {
  console.error(`renderer bundle has dangling AnyVersionPredicate references: ${broken.join(', ')}`)
  process.exit(1)
}
console.log(`renderer global check OK (${files.length} chunks)`)
