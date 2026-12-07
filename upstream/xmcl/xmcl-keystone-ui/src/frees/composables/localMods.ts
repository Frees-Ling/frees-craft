import type { ModFile } from '@/util/mod'

export type LocalModFilter = 'all' | 'enabled' | 'disabled' | 'modrinth' | 'curseforge' | 'local'
export type LocalModSort = 'name' | 'updated' | 'size' | 'id'

export function filterLocalMods(mods: readonly ModFile[], query: string, filter: LocalModFilter, sort: LocalModSort) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return mods.filter(mod => {
    if (filter === 'enabled' && !mod.enabled) return false
    if (filter === 'disabled' && mod.enabled) return false
    if (filter === 'modrinth' && !mod.modrinth) return false
    if (filter === 'curseforge' && !mod.curseforge) return false
    if (filter === 'local' && (mod.modrinth || mod.curseforge)) return false
    const text = [mod.name, mod.modId, mod.fileName, mod.version, ...mod.authors].join(' ').toLocaleLowerCase()
    return terms.every(term => text.includes(term))
  }).sort((a, b) => sort === 'updated' ? b.mtime - a.mtime : sort === 'size' ? b.size - a.size : (sort === 'id' ? a.modId.localeCompare(b.modId) : a.name.localeCompare(b.name)))
}

/** Resolve selection against the current resource snapshot; never forward arbitrary paths. */
export function selectedLocalMods(mods: readonly ModFile[], selected: readonly string[]) {
  const paths = new Set(selected)
  return mods.filter(mod => paths.has(mod.path))
}

export function invertLocalModSelection(mods: readonly Pick<ModFile, 'path'>[], selected: readonly string[]) {
  const paths = new Set(selected)
  return mods.filter(mod => !paths.has(mod.path)).map(mod => mod.path)
}
