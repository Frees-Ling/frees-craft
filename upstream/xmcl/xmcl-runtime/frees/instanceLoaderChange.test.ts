import { describe, expect, it } from 'vitest'
import {
  buildLoaderRuntime,
  currentLoader,
  currentLoaderVersion,
  isSameLoaderRuntime,
  loaderFamily,
  loaderFamilyChanges,
} from './instanceLoaderChange'

describe('instanceLoaderChange', () => {
  it('detects the current loader and its version', () => {
    expect(currentLoader({ minecraft: '1.20.1', fabricLoader: '0.15.0' })).toBe('fabric')
    expect(currentLoaderVersion({ minecraft: '1.20.1', fabricLoader: '0.15.0' }, 'fabric')).toBe('0.15.0')
    expect(currentLoader({ minecraft: '1.20.1' })).toBe('vanilla')
    expect(currentLoader({ minecraft: '1.20.1', optifine: 'HD_U_I5' })).toBe('optifine')
  })

  it('replaces mutually exclusive loader fields', () => {
    const next = buildLoaderRuntime({ minecraft: '1.20.1', fabricLoader: '0.15.0', optifine: 'HD_U_I5' }, 'neoforge', '20.4.10')
    expect(next.neoForged).toBe('20.4.10')
    expect(next.fabricLoader).toBe('')
    expect(next.optifine).toBe('')
    expect(next.forge).toBe('')
    expect(next.labyMod).toBe('')
  })

  it('clears every loader for vanilla conversion', () => {
    const next = buildLoaderRuntime({ minecraft: '1.20.1', forge: '47.2.0', optifine: 'HD_U_I5', labyMod: '3' }, 'vanilla')
    expect(next).toEqual({
      minecraft: '1.20.1',
      forge: '',
      neoForged: '',
      fabricLoader: '',
      quiltLoader: '',
      optifine: '',
      labyMod: '',
    })
  })

  it('preserves the Forge + OptiFine combo', () => {
    const next = buildLoaderRuntime({ minecraft: '1.20.1', forge: '47.2.0', optifine: 'HD_U_I5' }, 'forge', '47.3.0')
    expect(next.forge).toBe('47.3.0')
    expect(next.optifine).toBe('HD_U_I5')
  })

  it('keeps Forge when OptiFine is selected on a Forge instance', () => {
    const next = buildLoaderRuntime({ minecraft: '1.20.1', forge: '47.2.0' }, 'optifine', 'HD_U_I5')
    expect(next.forge).toBe('47.2.0')
    expect(next.optifine).toBe('HD_U_I5')
  })

  it('treats the same loader/version as a no-op', () => {
    const runtime = { minecraft: '1.20.1', fabricLoader: '0.15.0' }
    expect(isSameLoaderRuntime(runtime, buildLoaderRuntime(runtime, 'fabric', '0.15.0'))).toBe(true)
    expect(isSameLoaderRuntime(runtime, buildLoaderRuntime(runtime, 'fabric', '0.16.0'))).toBe(false)
  })

  it('only warns when the mod loader family changes', () => {
    const fabric = { minecraft: '1.20.1', fabricLoader: '0.15.0' }
    expect(loaderFamilyChanges(fabric, 'forge', '47.2.0')).toBe(true)
    expect(loaderFamilyChanges(fabric, 'fabric', '0.16.0')).toBe(false)
    expect(loaderFamilyChanges({ minecraft: '1.20.1' }, 'optifine', 'HD_U_I5')).toBe(false)
    expect(loaderFamily({ minecraft: '1.20.1', optifine: 'HD_U_I5' })).toBe('vanilla')
  })
})
