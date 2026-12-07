import type { ModFile } from '@/util/mod'
import type { ProjectVersion } from '@xmcl/modrinth'
import { buildModUpgradeManifest } from '@/composables/modUpgradeManifest'
import { getInstanceFileFromModrinthVersion } from '@xmcl/runtime-api'

/** Merge per-project plans without silently choosing between conflicting dependency versions. */
export function buildLocalModUpdateManifest(plans: Array<{ mod: ModFile; version: ProjectVersion }>, dependencies: ProjectVersion[]) {
  const versions = new Map<string, ProjectVersion>()
  for (const version of [...plans.map(plan => plan.version), ...dependencies]) {
    const previous = versions.get(version.project_id)
    if (previous && previous.id !== version.id) throw new Error(`依赖版本冲突：${version.project_id}，请分别检查安装计划。`)
    versions.set(version.project_id, version)
  }
  const { oldFiles } = buildModUpgradeManifest(plans)
  const files = [...versions.values()].map(version => {
    const file = getInstanceFileFromModrinthVersion(version, 'mods')
    const source = version.files.find(source => file.path === `mods/${source.filename}`)
    return { ...file, size: source?.size ?? 0, downloads: source?.url ? [source.url] : undefined }
  })
  if (files.some(file => !file.hashes.sha1 || !file.size)) throw new Error('更新文件缺少完整校验信息，已停止。')
  // Resource state must preserve the user's disabled choice across an update.
  const disabled = new Set(plans.filter(plan => !plan.mod.enabled).map(plan => plan.version.project_id))
  for (const file of files) if (file.modrinth && disabled.has(file.modrinth.projectId)) file.path += '.disabled'
  return { oldFiles, files }
}
