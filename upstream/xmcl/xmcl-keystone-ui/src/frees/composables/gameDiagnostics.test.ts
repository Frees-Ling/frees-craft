import { describe, expect, it } from 'vitest'
import { diagnoseGameLog, redactGameLog } from './gameDiagnostics'
describe('local game diagnostics', () => {
  it('reuses upstream crash rules and keeps unknown logs inconclusive', () => {
    expect(diagnoseGameLog('latest.log', 'Minecraft started successfully')).toEqual([])
    expect(diagnoseGameLog('crash.txt', 'java.lang.OutOfMemoryError: Java heap space')[0].id).toBe('oom')
    expect(diagnoseGameLog('latest.log', 'MixinApplyError: example')[0].id).toBe('mixin')
  })
  it('shows evidence-based JVM, authentication and corrupt archive suggestions', () => {
    const ids = diagnoseGameLog('latest.log', 'Unrecognized VM option bad\nInvalid session\nInvalid or corrupt jarfile x.jar').map(f => f.id)
    expect(ids).toEqual(['jvmArguments', 'authentication', 'corruptFile'])
  })
  it('redacts launch args, JSON fields, bearer tokens, query credentials and key blocks', () => {
    const input = '--accessToken launchSecret\n{"refresh_token":"jsonSecret"}\nAuthorization: Bearer bearerSecret\nhttps://user:pass@host/path?key=querySecret\n-----BEGIN PRIVATE KEY-----\nprivateSecret\n-----END PRIVATE KEY-----'
    const redacted = redactGameLog(input)
    for (const secret of ['launchSecret', 'jsonSecret', 'bearerSecret', 'querySecret', 'privateSecret', 'user:pass']) expect(redacted).not.toContain(secret)
    expect(redacted).toContain('https://host/path')
  })
})
