import { MinecraftFolder } from '@xmcl/core'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { createServer } from 'http'
import { tmpdir } from 'os'
import { dirname, join } from 'path'
import { describe, expect, test } from 'vitest'
import { createFabricInstallWorkflow } from './fabric'
import { executeInstallWorkflow } from './installManifest'
import { createDefaultNodeInstallRuntime } from './installManifest.default'
import { createQuiltInstallWorkflow } from './quilt'

describe.each([
  { loader: 'fabric', workflow: createFabricInstallWorkflow },
  { loader: 'quilt', workflow: createQuiltInstallWorkflow },
])('$loader profile download', ({ workflow, loader }) => {
  test.each(['client', 'server'] as const)('retries a JSON service error before committing %s', async (side) => {
    const root = await mkdtemp(join(tmpdir(), 'xmcl-profile-'))
    const requests: string[] = []
    const server = createServer((req, res) => {
      requests.push(req.url!)
      res.end(JSON.stringify(req.url === '/mirror'
        ? { error: 'metadata temporarily unavailable' }
        : { mainClass: 'example.Launcher', inheritsFrom: '1.20.1', libraries: [{ name: 'org.test:loader:1' }] }))
    })
    try {
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Missing local test server')
      const origin = 'http://127.0.0.1:' + address.port
      const minecraft = MinecraftFolder.from(root)
      const versionId = '1.20.1-' + loader + '1'
      const versionPath = side === 'client'
        ? minecraft.getVersionJson(versionId)
        : minecraft.getVersionServerJson(versionId)
      await mkdir(dirname(versionPath), { recursive: true })
      await writeFile(versionPath, 'old-profile')
      const install = (profileUrls: string[]) => executeInstallWorkflow(workflow({
        minecraft, minecraftVersion: '1.20.1', version: '1', profileUrls, side,
      }), createDefaultNodeInstallRuntime(), { attempts: profileUrls.length, retryBaseDelay: 0 })

      await expect(install([origin + '/mirror'])).rejects.toThrow()
      expect(await readFile(versionPath, 'utf8')).toBe('old-profile')
      await expect(install([origin + '/mirror', origin + '/official'])).resolves.toBe(versionId)
      expect(requests).toEqual(['/mirror', '/mirror', '/official'])
      expect(JSON.parse(await readFile(versionPath, 'utf8'))).toMatchObject({
        id: versionId, mainClass: 'example.Launcher', inheritsFrom: '1.20.1',
      })
    } finally {
      server.close()
      await rm(root, { force: true, recursive: true })
    }
  })
})
