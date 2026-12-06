import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createIdentity } from '../../../upstream/xmcl/packages/frees-craft/src/identity.ts'
import {
  createWorldSnapshot,
  listSnapshots,
  readSnapshot,
  restoreWorldSnapshot,
  snapshotDigest,
  verifySnapshot,
  verifySnapshotManifest,
} from '../../../upstream/xmcl/packages/frees-craft/src/world.ts'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'frees-world-'))
}

function write(root: string, path: string, content: string) {
  const file = join(root, path)
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, content)
}

function makeWorld() {
  const root = tempDir()
  write(root, 'level.dat', 'level-1')
  write(root, 'region/r.0.0.mca', 'region-data')
  write(root, 'playerdata/00000000-0000-0000-0000-000000000000.dat', 'player')
  write(root, 'DIM-1/region/r.0.0.mca', 'nether')
  return root
}

describe('content-addressed world snapshots', () => {
  it('commits objects and a signed manifest, then lists snapshots newest first', () => {
    const world = makeWorld()
    const store = tempDir()
    const owner = createIdentity(tempDir(), { gameName: 'FreesHost' })
    const roomId = 'a'.repeat(32)
    const packDigest = 'b'.repeat(64)

    const first = createWorldSnapshot({
      sourceDir: world,
      storeDir: store,
      roomId,
      sequence: 1,
      packDigest,
      host: owner,
    })
    expect(first.snapshot.files).toHaveLength(4)
    expect(first.digest).toBe(snapshotDigest(first.snapshot))
    verifySnapshot(store, first.snapshot)

    write(world, 'level.dat', 'level-2')
    const second = createWorldSnapshot({
      sourceDir: world,
      storeDir: store,
      roomId,
      sequence: 2,
      packDigest,
      parentDigest: first.digest,
      host: owner,
    })
    expect(second.snapshot.parentDigest).toBe(first.digest)

    const listed = listSnapshots(store)
    expect(listed.map((snapshot) => snapshot.sequence)).toEqual([2, 1])
    expect(listed[0].files).toBe(4)
  })

  it('restores a verified snapshot and keeps a rollback backup', () => {
    const world = makeWorld()
    const store = tempDir()
    const owner = createIdentity(tempDir(), { gameName: 'FreesHost' })
    const snapshot = createWorldSnapshot({
      sourceDir: world,
      storeDir: store,
      roomId: 'a'.repeat(32),
      sequence: 1,
      packDigest: 'b'.repeat(64),
      host: owner,
    })
    write(world, 'level.dat', 'modified')
    const restored = tempDir()
    write(restored, 'level.dat', 'current')
    write(restored, 'stale.txt', 'stale')

    const result = restoreWorldSnapshot({
      snapshotFile: snapshot.file,
      storeDir: store,
      targetDir: restored,
      keepBackup: true,
    })
    expect(readFileSync(join(restored, 'level.dat'), 'utf8')).toBe('level-1')
    expect(readFileSync(join(restored, 'region/r.0.0.mca'), 'utf8')).toBe('region-data')
    expect(() => readFileSync(join(restored, 'stale.txt'))).toThrow()
    expect(result.backup).toBeTruthy()
  })

  it('rejects corrupt objects before modifying the target', () => {
    const world = makeWorld()
    const store = tempDir()
    const owner = createIdentity(tempDir(), { gameName: 'FreesHost' })
    const snapshot = createWorldSnapshot({
      sourceDir: world,
      storeDir: store,
      roomId: 'a'.repeat(32),
      sequence: 1,
      packDigest: 'b'.repeat(64),
      host: owner,
    })
    const object = snapshot.snapshot.files.find((file) => file.path === 'level.dat')!
    const objectPath = join(store, 'objects', object.sha256.slice(0, 2), object.sha256)
    writeFileSync(objectPath, 'corrupted')
    expect(() => verifySnapshot(store, snapshot.snapshot)).toThrow('world_object_size_mismatch')

    const target = tempDir()
    write(target, 'keep.txt', 'keep')
    expect(() => restoreWorldSnapshot({ snapshotFile: snapshot.file, storeDir: store, targetDir: target })).toThrow()
    expect(readFileSync(join(target, 'keep.txt'), 'utf8')).toBe('keep')
  })

  it('rejects tampered manifests and symlinks', () => {
    const world = makeWorld()
    const store = tempDir()
    const owner = createIdentity(tempDir(), { gameName: 'FreesHost' })
    const snapshot = createWorldSnapshot({
      sourceDir: world,
      storeDir: store,
      roomId: 'a'.repeat(32),
      sequence: 1,
      packDigest: 'b'.repeat(64),
      host: owner,
    })
    const tampered = JSON.parse(JSON.stringify(snapshot.snapshot))
    tampered.files[0].sha256 = 'c'.repeat(64)
    expect(() => verifySnapshotManifest(tampered)).toThrow('world_snapshot_signature_invalid')

    symlinkSync(join(world, 'level.dat'), join(world, 'link.dat'))
    expect(() => createWorldSnapshot({
      sourceDir: world,
      storeDir: tempDir(),
      roomId: 'a'.repeat(32),
      sequence: 2,
      packDigest: 'b'.repeat(64),
      host: owner,
    })).toThrow('world_symlink_unsupported')
  })
})
