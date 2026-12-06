import type { VersionMetadataService } from '@xmcl/runtime-api'

export type InstanceLoader = 'fabric' | 'forge' | 'neoforge' | 'quilt' | 'optifine'

/** Resolve supported choices from upstream catalogs, never infer support from loader presence. */
export async function getInstanceLoaderVersions(metadata: Pick<VersionMetadataService, 'getFabricVersions' | 'getQuiltVersions' | 'getForgeVersions' | 'getNeoForgedVersions' | 'getOptifineVersions'>, minecraft: string, loader: InstanceLoader): Promise<string[]> {
  if (loader === 'fabric' || loader === 'quilt') {
    const result = loader === 'fabric' ? await metadata.getFabricVersions() : await metadata.getQuiltVersions()
    if (!result.gameVersions.includes(minecraft)) return []
    return [...new Set(result.loaderVersions.filter(version => !version.gameVersion || version.gameVersion === minecraft).map(version => version.version))]
  }
  if (loader === 'forge') return (await metadata.getForgeVersions(minecraft)).map(version => version.version)
  if (loader === 'neoforge') return metadata.getNeoForgedVersions(minecraft)
  if (loader === 'optifine') return (await metadata.getOptifineVersions()).filter(version => version.mcversion === minecraft).map(version => `${version.type}_${version.patch}`)
  throw new Error('loader_invalid')
}
