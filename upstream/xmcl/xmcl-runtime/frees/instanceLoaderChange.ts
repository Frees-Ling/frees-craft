import type { InstanceLoader } from './instanceLoaders'

export type LoaderTarget = 'vanilla' | InstanceLoader

export interface InstanceRuntimeLike {
  minecraft?: string
  forge?: string
  neoForged?: string
  fabricLoader?: string
  quiltLoader?: string
  optifine?: string
  labyMod?: string
}

export interface LoaderRuntime {
  minecraft: string
  forge: string
  neoForged: string
  fabricLoader: string
  quiltLoader: string
  optifine: string
  labyMod: string
}

const LOADER_FIELDS: Record<Exclude<LoaderTarget, 'vanilla' | 'optifine' | 'forge'>, keyof LoaderRuntime> = {
  fabric: 'fabricLoader',
  neoforge: 'neoForged',
  quilt: 'quiltLoader',
}

/** Primary loader of a runtime. OptiFine alone is an overlay on vanilla, not a mod loader. */
export function currentLoader(runtime: InstanceRuntimeLike): LoaderTarget {
  if (runtime.forge) return 'forge'
  if (runtime.neoForged) return 'neoforge'
  if (runtime.fabricLoader) return 'fabric'
  if (runtime.quiltLoader) return 'quilt'
  if (runtime.optifine) return 'optifine'
  return 'vanilla'
}

export function currentLoaderVersion(runtime: InstanceRuntimeLike, loader: LoaderTarget): string {
  switch (loader) {
    case 'forge': return runtime.forge ?? ''
    case 'neoforge': return runtime.neoForged ?? ''
    case 'fabric': return runtime.fabricLoader ?? ''
    case 'quilt': return runtime.quiltLoader ?? ''
    case 'optifine': return runtime.optifine ?? ''
    default: return ''
  }
}

/**
 * Build the runtime for a loader target.
 *
 * Mutual-exclusion is enforced by replacing the whole runtime: every loader
 * field not belonging to the target is cleared. The two supported combined
 * configurations are preserved instead of silently dropping the companion:
 * Forge keeps OptiFine (classic combo), and choosing OptiFine on a Forge
 * instance keeps Forge. LabyMod is not part of this launcher's loader surface
 * and is cleared.
 */
export function buildLoaderRuntime(runtime: InstanceRuntimeLike, target: LoaderTarget, version = ''): LoaderRuntime {
  const next: LoaderRuntime = {
    minecraft: runtime.minecraft ?? '',
    forge: '',
    neoForged: '',
    fabricLoader: '',
    quiltLoader: '',
    optifine: '',
    labyMod: '',
  }
  if (target === 'forge') {
    next.forge = version
    next.optifine = runtime.optifine ?? ''
  } else if (target === 'optifine') {
    next.optifine = version
    next.forge = runtime.forge ?? ''
  } else if (target !== 'vanilla') {
    next[LOADER_FIELDS[target]] = version
  }
  return next
}

function normalize(runtime: InstanceRuntimeLike): LoaderRuntime {
  return {
    minecraft: runtime.minecraft ?? '',
    forge: runtime.forge ?? '',
    neoForged: runtime.neoForged ?? '',
    fabricLoader: runtime.fabricLoader ?? '',
    quiltLoader: runtime.quiltLoader ?? '',
    optifine: runtime.optifine ?? '',
    labyMod: runtime.labyMod ?? '',
  }
}

export function isSameLoaderRuntime(runtime: InstanceRuntimeLike, target: LoaderRuntime): boolean {
  const current = normalize(runtime)
  return (Object.keys(target) as Array<keyof LoaderRuntime>).every(key => current[key] === target[key])
}

/** Mod-loader family, ignoring overlay companions such as OptiFine. */
export function loaderFamily(runtime: InstanceRuntimeLike): 'vanilla' | 'forge' | 'neoforge' | 'fabric' | 'quilt' {
  if (runtime.forge) return 'forge'
  if (runtime.neoForged) return 'neoforge'
  if (runtime.fabricLoader) return 'fabric'
  if (runtime.quiltLoader) return 'quilt'
  return 'vanilla'
}

/** Whether the target would move installed mods between incompatible loader families. */
export function loaderFamilyChanges(runtime: InstanceRuntimeLike, target: LoaderTarget, version = ''): boolean {
  return loaderFamily(buildLoaderRuntime(runtime, target, version)) !== loaderFamily(runtime)
}
