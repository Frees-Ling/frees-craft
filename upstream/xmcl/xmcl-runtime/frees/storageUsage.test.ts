import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { computeOrphanVersions, directoryUsage } from './storageUsage'

const roots: string[] = []

async function tempRoot() {
  const root = await mkdtemp(join(tmpdir(), 'frees-storage-'))
  roots.push(root)
  return root
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

describe('storageUsage', () => {
  it('sums nested files and ignores missing paths', async () => {
    const root = await tempRoot()
    await mkdir(join(root, 'a', 'b'), { recursive: true })
    await writeFile(join(root, 'a', 'one.txt'), '12345')
    await writeFile(join(root, 'a', 'b', 'two.txt'), '123')
    expect(await directoryUsage(root)).toEqual({ bytes: 8, files: 2 })
    expect(await directoryUsage(join(root, 'missing'))).toEqual({ bytes: 0, files: 0 })
  })

  it('does not follow symlinks', async () => {
    const root = await tempRoot()
    const outside = await tempRoot()
    await writeFile(join(outside, 'secret.bin'), Buffer.alloc(10))
    await symlink(outside, join(root, 'link'))
    expect(await directoryUsage(root)).toEqual({ bytes: 0, files: 0 })
  })

  it('keeps inherited parents of referenced versions', () => {
    const orphans = computeOrphanVersions([
      { id: '1.20.1', path: '/v/1.20.1', inheritances: [] },
      { id: 'forge-1.20.1', path: '/v/forge-1.20.1', inheritances: ['1.20.1'] },
      { id: '1.19.2', path: '/v/1.19.2', inheritances: [] },
      { id: 'unused-forge', path: '/v/unused-forge', inheritances: ['1.19.2'] },
    ], ['forge-1.20.1'])
    // The used version resolves its parent. The unused leaf is pruned first and
    // its parent is retained so no remaining version is left with a broken chain.
    expect(orphans.map(version => version.id).sort()).toEqual(['unused-forge'])
  })

  it('returns standalone unused versions as orphans', () => {
    const orphans = computeOrphanVersions([
      { id: 'a', path: '/v/a' },
      { id: 'b', path: '/v/b', inheritances: ['a'] },
    ], ['a'])
    // b inherits a, but b is an unused leaf with no children: b is orphan; a stays used.
    expect(orphans.map(version => version.id)).toEqual(['b'])
  })

  it('never treats a parent with a retained child as orphan', () => {
    const orphans = computeOrphanVersions([
      { id: 'parent', path: '/v/parent' },
      { id: 'child', path: '/v/child', inheritances: ['parent'] },
      { id: 'used', path: '/v/used' },
    ], ['used'])
    // Only the leaf is pruned in this pass; the parent is reconsidered after the
    // child is gone. Never delete a parent in the same pass as its child.
    expect(orphans.map(version => version.id)).toEqual(['child'])
  })
})
