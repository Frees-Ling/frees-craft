import type { InstanceData } from '@xmcl/instance'
import type { ModpackService, VersionInstallService } from '@xmcl/runtime-api'

/** A pack is only ready after both its files and the Minecraft runtime exist. */
export async function installPackArchive(
  packs: Pick<ModpackService, 'importModpack'>,
  versions: Pick<VersionInstallService, 'installInstance'>,
  archive: string,
  icon?: string,
  upstream?: InstanceData['upstream'],
) {
  const imported = await packs.importModpack(archive, icon, upstream)
  await versions.installInstance({
    type: 'instance',
    instancePath: imported.instancePath,
    runtime: imported.runtime,
    selectedVersion: imported.version,
  })
  return imported.instancePath
}
