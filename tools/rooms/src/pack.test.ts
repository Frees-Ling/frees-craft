import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createIdentity } from '../../../upstream/xmcl/packages/frees-craft/src/identity.ts'
import {
  createPackManifest,
  diffPack,
  normalizePackPath,
  packDigest,
  scanPackDirectory,
  verifyPack,
} from '../../../upstream/xmcl/packages/frees-craft/src/pack.ts'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'frees-pack-'))
}

function write(root: string, path: string, content: string) {
  const file = join(root, path)
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, content)
}

function fixture() {
  const root = tempDir()
  write(root, 'mods/a.jar', 'jar-a')
  write(root, 'mods/b.jar', 'jar-b')
  write(root, 'config/settings.toml', 'config')
  write(root, 'resourcepacks/pack.zip', 'client-pack')
  write(root, 'saves/world/level.dat', 'personal-world')
  write(root, 'options.txt', 'personal-options')
  write(root, 'shaderpacks/shader.zip', 'personal-shader')
  write(root, 'logs/latest.log', 'personal-log')
  return root
}

describe('pack manifest scan and diff', () => {
  it('scans room content while excluding personal state and classifies sides', () => {
    const scan = scanPackDirectory(fixture())
    expect(scan.files.map((file) => file.path)).toEqual([
      'config/settings.toml',
      'mods/a.jar',
      'mods/b.jar',
      'resourcepacks/pack.zip',
    ])
    expect(scan.files.find((file) => file.path === 'resourcepacks/pack.zip')?.side).toBe('client')
    expect(scan.files.find((file) => file.path === 'mods/a.jar')?.side).toBe('both')
    expect(scan.skipped).toEqual(expect.arrayContaining(['saves', 'options.txt', 'shaderpacks', 'logs']))
  })

  it('signs a deterministic manifest and rejects tampering', () => {
    const owner = createIdentity(tempDir(), { gameName: 'FreesOwner' })
    const scan = scanPackDirectory(fixture())
    const manifest = createPackManifest(owner, {
      roomId: 'a'.repeat(32),
      revision: 1,
      minecraft: '1.20.1',
      loader: { name: 'vanilla', version: '1.20.1' },
      files: scan.files,
    })
    verifyPack(manifest)
    expect(packDigest(manifest)).toMatch(/^[a-f0-9]{64}$/)
    expect(manifest.ownerPublicKey).toBe(owner.publicKey)

    const tampered = JSON.parse(JSON.stringify(manifest))
    tampered.files[0].sha256 = 'b'.repeat(64)
    expect(() => verifyPack(tampered)).toThrow('pack_signature_invalid')
  })

  it('builds a reuse/update/missing/extra diff without deleting local files', () => {
    const owner = createIdentity(tempDir(), { gameName: 'FreesOwner' })
    const root = fixture()
    const manifest = createPackManifest(owner, {
      roomId: 'a'.repeat(32),
      revision: 1,
      minecraft: '1.20.1',
      loader: { name: 'vanilla', version: '1.20.1' },
      files: scanPackDirectory(root).files,
    })

    // Same hash under a different path can be reused after the original is gone.
    write(root, 'config/renamed.toml', 'config')
    rmSync(join(root, 'config', 'settings.toml'))
    write(root, 'mods/a.jar', 'jar-a-changed')
    // Remove a file the manifest expects.
    mkdirSync(join(root, 'mods'), { recursive: true })
    const local = scanPackDirectory(root)
    const diff = diffPack(manifest, local)

    expect(diff.entries.find((entry) => entry.path === 'config/renamed.toml')).toBeUndefined()
    expect(diff.entries.find((entry) => entry.path === 'config/settings.toml')?.action).toBe('reuse')
    expect(diff.entries.find((entry) => entry.path === 'config/settings.toml')?.reuseFrom).toBe('config/renamed.toml')
    expect(diff.entries.find((entry) => entry.path === 'mods/a.jar')?.action).toBe('update')
    expect(diff.extra).toContain('config/renamed.toml')
    expect(diff.ok + diff.entries.filter((e) => e.action !== 'ok').length).toBe(manifest.files.length)
  })

  it('rejects path traversal and symlinks', () => {
    expect(() => normalizePackPath('../evil.jar')).toThrow('pack_path_escape')
    expect(() => normalizePackPath('/etc/passwd')).toThrow('pack_path_escape')
    expect(() => normalizePackPath('mods\\evil.jar')).toThrow('pack_path_escape')

    const root = fixture()
    symlinkSync(join(root, 'mods'), join(root, 'libraries'))
    const scan = scanPackDirectory(root)
    expect(scan.skipped).toContain('libraries')
    expect(scan.files.some((file) => file.path.startsWith('libraries/'))).toBe(false)

    symlinkSync(join(root, 'mods', 'a.jar'), join(root, 'mods', 'link.jar'))
    expect(() => scanPackDirectory(root)).toThrow('pack_symlink_unsupported')
  })
})
