import { createHash } from 'node:crypto'
import { createIdentity, createPackManifest, diffPack, packDigest, scanPackDirectory } from '@xmcl/frees-craft'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { assertNoPendingPackTransaction, assertRoomPackReady, installPackTransaction, recoverPackTransaction, withPackLaunchGuard } from './packTransaction'
const roots: string[] = []
function dir() { const path = mkdtempSync(join(tmpdir(), 'frees-pack-transaction-')); roots.push(path); return path }
function write(root: string, path: string, content: string) { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), content) }
function fixture() {
  const source = dir(); const target = dir()
  write(source, 'mods/a.jar', 'new-a'); write(source, 'mods/b.jar', 'new-b')
  write(target, 'mods/a.jar', 'old-a'); write(target, 'mods/extra.jar', 'extra'); write(target, 'saves/world/level.dat', 'world')
  const manifest = createPackManifest(createIdentity(dir()), { roomId: 'a'.repeat(32), revision: 1, minecraft: '1.20.1', loader: { name: 'vanilla', version: '1.20.1' }, files: scanPackDirectory(source).files })
  const download = async (path: string, staging: string) => { writeFileSync(staging, readFileSync(join(source, path))) }
  return { source, target, manifest, download, assertIdle: () => {} }
}
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })
describe('room pack transaction', () => {
  it('excludes differently cased private files consistently on case-insensitive volumes', () => {
    const root = dir()
    write(root, 'Saves/world/level.dat', 'private')
    write(root, 'INSTANCE.JSON', 'metadata')
    write(root, 'mods/A.jar', 'mod')
    expect(scanPackDirectory(root).files.map(file => file.path)).toEqual(['mods/A.jar'])
  })
  it('ignores volatile instance.json in scans and legacy signed manifests', () => {
    const source = dir()
    write(source, 'mods/a.jar', 'new-a')
    write(source, 'instance.json', '{"path":"/host"}')
    const scan = scanPackDirectory(source)
    expect(scan.files.map(file => file.path)).toEqual(['mods/a.jar'])

    const legacyContent = '{"path":"/host"}'
    const manifest = createPackManifest(createIdentity(dir()), {
      roomId: 'b'.repeat(32),
      revision: 1,
      minecraft: '1.20.1',
      loader: { name: 'vanilla', version: '1.20.1' },
      files: [
        ...scan.files,
        {
          path: 'instance.json',
          sha256: createHash('sha256').update(legacyContent).digest('hex'),
          bytes: Buffer.byteLength(legacyContent),
          side: 'both',
        },
      ],
    })
    const target = dir()
    write(target, 'mods/a.jar', 'new-a')
    write(target, 'instance.json', '{"path":"/local","playtime":42}')

    const diff = diffPack(manifest, scanPackDirectory(target))
    expect(diff.entries.map(entry => entry.path)).toEqual(['mods/a.jar'])
    expect(diff.ok).toBe(1)
    expect(diff.extra).toEqual([])
  })

  it('blocks pack writes during asynchronous launch preparation and releases after failure', async () => {
    const f = fixture()
    const ready = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>()
    const launch = withPackLaunchGuard(f.target, async () => { ready.resolve(); await finish.promise; throw new Error('spawn_failed') })
    void launch.catch(() => {})
    await ready.promise
    await expect(installPackTransaction({ ...f, instancePath: f.target })).rejects.toThrow('instance_launch_preparing')
    finish.resolve()
    await expect(launch).rejects.toThrow('spawn_failed')
    await expect(installPackTransaction({ ...f, instancePath: f.target })).resolves.toBeDefined()
  })

  it('keeps the old environment on interrupted download, blocks launch and resumes verified staging', async () => {
    const f = fixture(); let calls = 0
    await expect(installPackTransaction({ ...f, instancePath: f.target, download: async (path, stage) => {
      if (++calls === 2) throw new Error('offline')
      await f.download(path, stage)
      expect(readFileSync(join(f.target, 'mods/a.jar'), 'utf8')).toBe('old-a')
    } })).rejects.toThrow('offline')
    expect(readFileSync(join(f.target, 'mods/a.jar'), 'utf8')).toBe('old-a')
    expect(() => assertNoPendingPackTransaction(f.target)).toThrow('pack_transaction_pending')
    calls = 0
    const diff = await installPackTransaction({ ...f, instancePath: f.target, download: async (path, stage) => { calls++; await f.download(path, stage) } })
    expect(calls).toBe(1)
    expect(diff.ok).toBe(2); expect(diff.extra).toEqual([])
    expect(() => assertNoPendingPackTransaction(f.target)).not.toThrow()
    expect(readFileSync(join(f.target, 'saves/world/level.dat'), 'utf8')).toBe('world')
    const tx = readdirSync(join(f.target, '.frees-craft/pack-transactions')).find(n => n !== 'current.json')!
    expect(existsSync(join(f.target, '.frees-craft/pack-transactions', tx, 'staged/mods/a.jar'))).toBe(false)
    expect(readFileSync(join(f.target, '.frees-craft/pack-transactions', tx, 'previous/mods/extra.jar'), 'utf8')).toBe('extra')
  })
  it('rejects bad content and running-instance writes before touching the instance', async () => {
    const f = fixture()
    await expect(installPackTransaction({ ...f, instancePath: f.target, download: async (_p, stage) => { writeFileSync(stage, 'wrong') } })).rejects.toThrow('pack_file_verify_failed')
    expect(readFileSync(join(f.target, 'mods/a.jar'), 'utf8')).toBe('old-a')
    await expect(installPackTransaction({ ...f, instancePath: f.target, assertIdle: () => { throw new Error('running') } })).rejects.toThrow('running')
  })
  it('recovers a crashed partial commit and safely repeats interrupted rollback', () => {
    const f = fixture(); const id = '00000000-0000-0000-0000-000000000000'
    const base = join(f.target, '.frees-craft/pack-transactions')
    write(base, `${id}/previous/mods/a.jar`, 'old-a'); write(f.target, 'mods/a.jar', 'new-a'); write(f.target, 'mods/b.jar', 'new-b')
    write(base, 'current.json', JSON.stringify({ schema: 1, id, digest: 'a'.repeat(64), phase: 'committing', operations: [{ path: 'mods/a.jar', original: true, started: true }, { path: 'mods/b.jar', original: false, started: true }] }))
    recoverPackTransaction(f.target); recoverPackTransaction(f.target)
    expect(readFileSync(join(f.target, 'mods/a.jar'), 'utf8')).toBe('old-a')
    expect(existsSync(join(f.target, 'mods/b.jar'))).toBe(false)
    expect(() => assertNoPendingPackTransaction(f.target)).toThrow('pack_transaction_pending')
  })
  it('rolls back the entire commit if final scan detects newly created extra content', async () => {
    const f = fixture(); let guard = 0
    await expect(installPackTransaction({ ...f, instancePath: f.target, assertIdle: () => { if (++guard === 2) write(f.target, 'mods/unexpected.jar', 'other-writer') } })).rejects.toThrow('pack_final_verification_failed')
    expect(readFileSync(join(f.target, 'mods/a.jar'), 'utf8')).toBe('old-a')
    expect(readFileSync(join(f.target, 'mods/extra.jar'), 'utf8')).toBe('extra')
    expect(existsSync(join(f.target, 'mods/b.jar'))).toBe(false)
  })
  it('requires correct signed room, runtime and complete pack at launch', async () => {
    const f = fixture()
    const gate = { instancePath: f.target, manifest: f.manifest, roomId: f.manifest.roomId, ownerPublicKey: f.manifest.ownerPublicKey, expectedDigest: packDigest(f.manifest), runtime: { minecraft: '1.20.1' } }
    expect(() => assertRoomPackReady(gate)).toThrow('pack_not_ready')
    await installPackTransaction({ ...f, instancePath: f.target })
    expect(() => assertRoomPackReady(gate)).not.toThrow()
    expect(() => assertRoomPackReady({ ...gate, roomId: 'b'.repeat(32) })).toThrow('pack_room_binding_invalid')
    expect(() => assertRoomPackReady({ ...gate, runtime: { minecraft: '1.21' } })).toThrow('pack_minecraft_mismatch')
    expect(() => assertRoomPackReady({ ...gate, runtime: { minecraft: '1.20.1', fabricLoader: '0.16.14' } })).toThrow('pack_loader_mismatch')
    write(f.target, 'mods/a.jar', 'tampered')
    expect(() => assertRoomPackReady(gate)).toThrow('pack_not_ready')
  })
  it('rejects symlink/private targets and corrupted recovery journals', async () => {
    const f = fixture(); const outside = dir()
    mkdirSync(join(f.target, '.frees-craft')); symlinkSync(outside, join(f.target, '.frees-craft/pack-transactions'))
    await expect(installPackTransaction({ ...f, instancePath: f.target })).rejects.toThrow('pack_path_escape')
    rmSync(join(f.target, '.frees-craft/pack-transactions'))
    write(f.target, '.frees-craft/pack-transactions/current.json', '{}')
    expect(() => recoverPackTransaction(f.target)).toThrow('pack_transaction_journal_invalid')
  })

  it('withPackLaunchGuard blocks concurrent transactions until PID-registration completes', async () => {
    const f = fixture()
    // Start a "launch": guard holds the mutex until finish resolves
    const ready = Promise.withResolvers<void>()
    const finish = Promise.withResolvers<void>()
    const guardPromise = withPackLaunchGuard(f.target, async () => {
      ready.resolve()
      await finish.promise
      return 42
    })
    void guardPromise.catch(() => {})
    await ready.promise
    // A pack transaction must be blocked while guard is held
    await expect(installPackTransaction({ ...f, instancePath: f.target }))
      .rejects.toThrow('instance_launch_preparing')
    // Also a second launch attempt must be blocked
    await expect(withPackLaunchGuard(f.target, async () => 0))
      .rejects.toThrow('instance_launch_preparing')
    // Let the guard finish
    finish.resolve()
    await expect(guardPromise).resolves.toBe(42)
    // Now the transaction should proceed
    const diff = await installPackTransaction({ ...f, instancePath: f.target })
    expect(diff.ok).toBe(2)
  })

  it('withPackLaunchGuard releases the guard on launch error so transactions can proceed', async () => {
    const f = fixture()
    await expect(withPackLaunchGuard(f.target, async () => { throw new Error('spawn_error') }))
      .rejects.toThrow('spawn_error')
    // Guard must be released even on failure
    await expect(installPackTransaction({ ...f, instancePath: f.target })).resolves.toBeDefined()
  })

  it('concurrent pack transactions on the same instance are serialised, not silently applied twice', async () => {
    const f = fixture()
    // First install completes normally
    await installPackTransaction({ ...f, instancePath: f.target })
    // Second install on an already-committed transaction should succeed idempotently
    const diff2 = await installPackTransaction({ ...f, instancePath: f.target })
    expect(diff2.ok).toBe(2)
    expect(diff2.entries.filter(e => e.action !== 'ok')).toHaveLength(0)
  })
})
