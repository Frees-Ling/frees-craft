import { describe, expect, it } from 'vitest'
import type { ModFile } from '@/util/mod'
import { filterLocalMods, invertLocalModSelection, selectedLocalMods } from './localMods'
const mods = [
  { path: '/a/mods/a.jar', name: 'Alpha', modId: 'alpha', fileName: 'a.jar', version: '1', authors: ['Author'], enabled: true, size: 5, mtime: 1, modrinth: { projectId: 'a' } },
  { path: '/a/mods/b.jar.disabled', name: 'Beta', modId: 'beta', fileName: 'b.jar.disabled', version: '2', authors: [], enabled: false, size: 10, mtime: 2 },
] as ModFile[]
describe('local mod management', () => {
  it('searches metadata and filters sources without changing the resource snapshot', () => {
    expect(filterLocalMods(mods, 'alpha author', 'modrinth', 'name')).toEqual([mods[0]])
    expect(filterLocalMods(mods, '', 'disabled', 'name')).toEqual([mods[1]])
    expect(filterLocalMods(mods, '', 'local', 'name')).toEqual([mods[1]])
    expect(filterLocalMods(mods, '', 'all', 'size')[0]).toBe(mods[1])
    expect(mods[0].name).toBe('Alpha')
  })
  it('drops stale and foreign selections before mutation', () => {
    expect(selectedLocalMods(mods, ['/other/secret', mods[0].path, mods[0].path])).toEqual([mods[0]])
    expect(selectedLocalMods(mods, ['/a/mods/removed.jar'])).toEqual([])
  })
  it('inverts only visible selection without retaining hidden or stale paths', () => {
    expect(invertLocalModSelection(mods, [mods[0].path, '/other'])).toEqual([mods[1].path])
  })
})
