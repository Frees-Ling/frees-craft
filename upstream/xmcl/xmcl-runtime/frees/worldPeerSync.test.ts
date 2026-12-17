import { createIdentity, createWorldSnapshot, listSnapshots, snapshotDigest } from '@xmcl/frees-craft'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { commitPeerWorldSnapshot, stagePeerWorldObjects } from './worldPeerSync'

const roots: string[] = []
function dir() {
  const root = mkdtempSync(join(tmpdir(), 'frees-peer-world-'))
  roots.push(root)
  return root
}
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })
function fixture() {
  const sourceDir = dir()
  const sourceStore = dir()
  const host = createIdentity(dir())
  const base = { sourceDir, storeDir: sourceStore, roomId: '1'.repeat(32), packDigest: '2'.repeat(64), host, hostTerm: 1, membershipEpoch: 1 }
  writeFileSync(join(sourceDir, 'level.dat'), 'before')
  const first = createWorldSnapshot({ ...base, sequence: 1 })
  writeFileSync(join(sourceDir, 'level.dat'), 'after')
  const latest = createWorldSnapshot({ ...base, sequence: 2, parentDigest: first.digest })
  return { sourceStore, first: first.snapshot, snapshot: latest.snapshot, store: dir() }
}

describe('world peer synchronization', () => {
  it('waits for actual disk close even for a tiny object and rejects a corrupt local cache', async () => {
    const f = fixture()
    const entry = f.snapshot.files[0]
    const bucket = join(f.store, 'objects', entry.sha256.slice(0, 2))
    mkdirSync(bucket, { recursive: true })
    const target = join(bucket, entry.sha256)
    writeFileSync(target, 'wrong')
    const close = vi.fn()
    const downloadShared = vi.fn(async (path, sink) => {
      const object = readFileSync(join(f.sourceStore, path.replace('world-objects/', 'objects/')))
      sink.write(Uint8Array.from(object).buffer)
      sink.end()
    })
    await stagePeerWorldObjects({ ...f, peer: { close, downloadShared }, assertCurrent() {} })
    expect(readFileSync(target, 'utf8')).toBe('after')
    expect(downloadShared).toHaveBeenCalledTimes(1)
    expect(close).not.toHaveBeenCalled()
    expect(readdirSync(f.store)).toEqual(['objects'])
  })

  it('removes only owned staging after download stops before ending and publishes nothing', async () => {
    const f = fixture()
    const other = join(f.store, '.world-transfer-other')
    mkdirSync(other)
    const close = vi.fn()
    await expect(stagePeerWorldObjects({
      ...f, assertCurrent() {}, peer: {
        close,
        async downloadShared(_, sink) {
          sink.write(Uint8Array.from(Buffer.from('af')).buffer)
          throw new Error('disconnected')
        },
      },
    })).rejects.toThrow('disconnected')
    expect(close).toHaveBeenCalledTimes(1)
    expect(readdirSync(f.store).sort()).toEqual(['.world-transfer-other', 'objects'])
    expect(listSnapshots(f.store)).toEqual([])
  })

  it('checks the live chain again before publishing and observing', () => {
    const f = fixture()
    const observe = vi.fn()
    expect(() => commitPeerWorldSnapshot({
      store: f.store, observe, observationPublished: () => false,
      recheck: () => { throw new Error('world_snapshot_rollback') },
    })).toThrow('world_snapshot_rollback')
    expect(observe).not.toHaveBeenCalled()
    expect(listSnapshots(f.store)).toEqual([])
  })

  it('leaves previous manifests untouched when authority observation fails', () => {
    const f = fixture()
    commitPeerWorldSnapshot({ store: f.store, recheck: () => ({ snapshot: f.first, history: [] }), observe() {}, observationPublished: () => false })
    expect(() => commitPeerWorldSnapshot({
      store: f.store,
      recheck: () => ({ snapshot: f.snapshot, history: [f.first] }),
      observe() { throw new Error('world_lease_stale') },
      observationPublished: () => false,
    })).toThrow('world_lease_stale')
    expect(listSnapshots(f.store).map(e => e.digest)).toEqual([snapshotDigest(f.first)])
  })

  it('retains complete manifests when observing publishes before reporting a sync error', () => {
    const f = fixture()
    const observation = join(f.store, 'observed')
    expect(() => commitPeerWorldSnapshot({
      store: f.store,
      recheck: () => ({ snapshot: f.snapshot, history: [f.first] }),
      observe() {
        writeFileSync(observation, snapshotDigest(f.snapshot))
        throw new Error('authority_parent_sync_failed')
      },
      observationPublished: ({ snapshot }) => readFileSync(observation, 'utf8') === snapshotDigest(snapshot),
    })).toThrow('authority_parent_sync_failed')
    expect(listSnapshots(f.store).map(e => e.digest)).toEqual([snapshotDigest(f.snapshot), snapshotDigest(f.first)])
  })

  it('retains complete manifests and reports uncertainty when an observation cannot be read back', () => {
    const f = fixture()
    expect(() => commitPeerWorldSnapshot({
      store: f.store,
      recheck: () => ({ snapshot: f.snapshot, history: [f.first] }),
      observe() { throw new Error('authority_io_error') },
      observationPublished() { throw new Error('authority_read_error') },
    })).toThrow('world_authority_observation_uncertain')
    expect(listSnapshots(f.store).map(e => e.digest)).toEqual([snapshotDigest(f.snapshot), snapshotDigest(f.first)])
  })

  it('does not advance observed authority when manifest publication fails', () => {
    const f = fixture()
    writeFileSync(join(f.store, 'snapshots'), 'no directory')
    const observe = vi.fn()
    expect(() => commitPeerWorldSnapshot({ store: f.store, recheck: () => ({ snapshot: f.snapshot, history: [f.first] }), observe, observationPublished: () => false })).toThrow()
    expect(observe).not.toHaveBeenCalled()
    expect(existsSync(join(f.store, 'snapshots'))).toBe(true)
  })
})
