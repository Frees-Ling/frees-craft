import type { InstanceModsService } from '@xmcl/runtime-api'

/** The existing runtime owns parsing, caching and installation. */
export async function importLocalModFiles(service: Pick<InstanceModsService, 'install'>, instancePath: string, files: string[]) {
  if (!instancePath) throw new Error('请先选择游戏实例。')
  const paths = [...new Set(files)]
  if (!paths.length) return []
  if (paths.some(path => path.includes('\0') || !/\.jar$/i.test(path))) throw new Error('请选择 JAR 模组文件，其他资源请使用相应的导入入口。')
  return service.install({ path: instancePath, files: paths })
}
