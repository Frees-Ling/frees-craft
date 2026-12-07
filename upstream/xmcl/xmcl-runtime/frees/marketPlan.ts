import type { ModrinthV2Client, ProjectVersion } from '@xmcl/modrinth'
import { getModrinthPrimaryFile } from '@xmcl/runtime-api'

export interface MarketPlan {
  files: Array<{ projectId: string; versionId: string; name: string; filename: string; reused: boolean }>
  optional: Array<{ projectId: string; versionId: string | null }>
}

/** Strict runtime counterpart of XMCL's modrinthDependencies traversal.
 * Missing required edges must fail, rather than silently yielding a partial install.
 */
export async function resolveMarketPlan(client: Pick<ModrinthV2Client, 'getProjectVersion' | 'getProjectVersions'>, root: ProjectVersion, minecraft: string, loaders: string[], installed: Array<{ projectId: string; versionId: string }>, filename?: string, selectedOptional: string[] = []): Promise<MarketPlan> {
  const plan: MarketPlan = { files: [], optional: [] }
  const selected = new Map<string, ProjectVersion>()
  const conflicts: Array<{ project_id: string | null; version_id: string | null }> = []
  async function visit(version: ProjectVersion, rootFile?: string) {
    if (minecraft && !version.game_versions.includes(minecraft)) throw new Error(`market_minecraft_incompatible:${version.name}`)
    if (loaders.length && !loaders.some(loader => version.loaders.includes(loader))) throw new Error(`market_loader_incompatible:${version.name}`)
    if (installed.some(item => item.projectId === version.project_id && item.versionId !== version.id)) throw new Error(`market_existing_version_conflict:${version.project_id}`)
    const previous = selected.get(version.project_id)
    if (previous) {
      if (previous.id !== version.id) throw new Error(`market_dependency_conflict:${version.project_id}`)
      return
    }
    if (selected.size >= 200) throw new Error('market_dependency_limit')
    selected.set(version.project_id, version)
    const file = rootFile ? version.files.find(file => file.filename === rootFile) : getModrinthPrimaryFile(version)
    if (!file) throw new Error(`market_file_unavailable:${version.id}`)
    plan.files.push({ projectId: version.project_id, versionId: version.id, name: version.name, filename: file.filename, reused: installed.some(item => item.projectId === version.project_id && item.versionId === version.id) })
    for (const dependency of version.dependencies) {
      if (dependency.dependency_type === 'embedded') continue
      if (dependency.dependency_type === 'incompatible') { conflicts.push(dependency); continue }
      if (dependency.dependency_type === 'optional') {
        if (dependency.project_id) plan.optional.push({ projectId: dependency.project_id, versionId: dependency.version_id })
        if (!dependency.project_id || !selectedOptional.includes(dependency.project_id)) continue
      }
      if (!dependency.project_id && !dependency.version_id) throw new Error('market_dependency_unknown')
      const existing = installed.find(item => dependency.version_id ? item.versionId === dependency.version_id : item.projectId === dependency.project_id)
      let child: ProjectVersion | undefined
      if (dependency.version_id) child = await client.getProjectVersion(dependency.version_id)
      else if (existing) child = await client.getProjectVersion(existing.versionId)
      else {
        const candidates = await client.getProjectVersions(dependency.project_id!, { gameVersions: minecraft ? [minecraft] : undefined, loaders: loaders.length ? loaders : undefined })
        child = candidates.find(item => item.version_type === 'release') ?? candidates[0]
      }
      if (!child || (dependency.project_id && child.project_id !== dependency.project_id)) throw new Error(`market_dependency_unavailable:${dependency.project_id}`)
      await visit(child)
    }
  }
  await visit(root, filename)
  for (const conflict of conflicts) {
    if ([...installed, ...plan.files].some(item => conflict.version_id ? item.versionId === conflict.version_id : item.projectId === conflict.project_id)) throw new Error(`market_incompatible_dependency:${conflict.project_id}`)
  }
  return plan
}
