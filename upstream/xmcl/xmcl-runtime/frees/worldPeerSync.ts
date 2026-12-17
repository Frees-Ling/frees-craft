import { hashFile, persistSnapshotManifest, snapshotDigest, type ManualPeer, type SignedWorldSnapshot } from '@xmcl/frees-craft'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { downloadPeerPackFile } from './packPeerDownload'

export async function stagePeerWorldObjects(options: {
  store: string
  snapshot: SignedWorldSnapshot
  peer: Pick<ManualPeer, 'downloadShared' | 'close'>
  assertCurrent: () => void
}) {
  const { store, snapshot, peer, assertCurrent } = options
  assertCurrent()
  mkdirSync(store, { recursive: true, mode: 0o700 })
  // A unique staging directory keeps simultaneous attempts from deleting each other's data.
  const work = mkdtempSync(join(store, '.world-transfer-'))
  const verified = new Map<string, number>()
  const matches = (path: string, bytes: number, digest: string) => {
    const stat = lstatSync(path, { throwIfNoEntry: false })
    return !!stat?.isFile() && stat.size === bytes && hashFile(path, 'sha256') === digest
  }
  try {
    for (const { sha256, bytes } of snapshot.files) {
      assertCurrent()
      if (!/^[a-f0-9]{64}$/.test(sha256) || !Number.isSafeInteger(bytes) || bytes < 0 || bytes > 2 * 1024 ** 3) throw new Error('world_object_invalid')
      const previousBytes = verified.get(sha256)
      if (previousBytes !== undefined) {
        if (previousBytes !== bytes) throw new Error('world_object_invalid')
        continue
      }
      const prefix = sha256.slice(0, 2)
      const bucket = join(store, 'objects', prefix)
      const target = join(bucket, sha256)
      if (!matches(target, bytes, sha256)) {
        mkdirSync(bucket, { recursive: true, mode: 0o700 })
        const stagingFile = join(work, sha256)
        await downloadPeerPackFile({ peer, path: `world-objects/${prefix}/${sha256}`, stagingFile, bytes, assertCurrent })
        if (!matches(stagingFile, bytes, sha256)) throw new Error(`world_object_verify_failed:${sha256}`)
        assertCurrent()
        renameSync(stagingFile, target)
      }
      verified.set(sha256, bytes)
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

/** Only publish at a checked commit point, and never advance authority if a manifest write fails. */
export function commitPeerWorldSnapshot<T extends { snapshot: SignedWorldSnapshot; history: SignedWorldSnapshot[] }>(options: {
  store: string
  recheck: () => T
  observe: (validated: T) => void
  observationPublished: (validated: T) => boolean
}) {
  const validated = options.recheck()
  const { snapshot, history } = validated
  const added: string[] = []
  let observationAttempted = false
  try {
    for (const entry of [...history, snapshot]) {
      const id = snapshotDigest(entry)
      const file = join(options.store, 'snapshots', `${String(entry.sequence).padStart(8, '0')}-${id.slice(0, 16)}.json`)
      if (!existsSync(file)) added.push(file)
      persistSnapshotManifest(options.store, entry)
    }
    observationAttempted = true
    options.observe(validated)
  } catch (error) {
    if (observationAttempted) {
      let published: boolean
      try {
        published = options.observationPublished(validated)
      } catch (checkError) {
        // If we cannot read the observation, removing complete manifests risks
        // leaving an already-published authority pointing at missing data.
        throw new AggregateError([error, checkError], 'world_authority_observation_uncertain')
      }
      if (published) throw error
    }
    const failures: unknown[] = []
    for (const file of added.reverse()) {
      try { rmSync(file, { force: true }) } catch (failure) { failures.push(failure) }
    }
    if (failures.length) throw new AggregateError([error, ...failures], 'world_snapshot_rollback_failed')
    throw error
  }
}
