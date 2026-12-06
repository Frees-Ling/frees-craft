import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { runD1Check } from './d1Check.ts'

const flags = new Map<string, string>()
for (let index = 2; index < process.argv.length; index++) {
  const value = process.argv[index]
  if (!value.startsWith('--')) continue
  const next = process.argv[index + 1]
  if (next && !next.startsWith('--')) {
    flags.set(value.slice(2), next)
    index++
  }
}

const serverJar = resolve(flags.get('server-jar') ?? '.local/d1/server/server.jar')
const identityDir = resolve(flags.get('identity-dir') ?? '.local/identity-a')
const workDir = flags.has('work-dir') ? resolve(flags.get('work-dir')!) : undefined
const resultFile = resolve(flags.get('result') ?? '.local/d1/result.json')

runD1Check({
  serverJar,
  identityDir,
  workDir,
  java: flags.get('java') ?? 'java',
  timeoutMs: Number(flags.get('timeout') ?? 180_000),
  keepWorkDir: flags.has('keep'),
}).then(
  (result) => {
    mkdirSync(dirname(resultFile), { recursive: true })
    writeFileSync(resultFile, `${JSON.stringify(result, null, 2)}\n`)
    console.log(JSON.stringify({
      ok: result.ok,
      result: resultFile,
      identityGameName: result.identity.gameName,
      identityUuid: result.identity.offlineUuid,
      serverUuid: result.loginThroughGateway.uuid,
      directImpersonationAccepted: result.directImpersonationAccepted,
      gatewayImpersonationRejected: result.gatewayImpersonationRejected,
      serverReadyMs: result.serverReadyMs,
      totalMs: result.totalMs,
    }, null, 2))
    process.exit(result.ok ? 0 : 1)
  },
  (error) => {
    console.error(JSON.stringify({ ok: false, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }))
    process.exit(1)
  },
)
