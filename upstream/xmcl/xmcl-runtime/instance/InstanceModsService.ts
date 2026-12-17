import { getRestoreGate } from '~/infra/restoreGate'
import { Resource, ResourceDomain, ResourceManager } from '@xmcl/resource'
import { InstanceModsService as IInstanceModsService, InstanceModsServiceKey, LockKey, UpdateInstanceResourcesOptions } from '@xmcl/runtime-api'
import { emptyDir, ensureDir, lstat, move, stat } from 'fs-extra'
import { basename, dirname, join } from 'path'
import { Inject, LauncherAppKey } from '~/app'
import { kResourceManager } from '~/resource'
import { ExposeServiceKey } from '~/service'
import { LauncherApp } from '../app/LauncherApp'
import { readdirIfPresent } from '../util/fs'
import { AbstractInstanceDomainService } from './AbstractInstanceDomainService'

/**
 * Provide the abilities to import mods and resource packs files to instance
 */
@ExposeServiceKey(InstanceModsServiceKey)
export class InstanceModsService extends AbstractInstanceDomainService implements IInstanceModsService {
  constructor(@Inject(LauncherAppKey) app: LauncherApp,
    @Inject(kResourceManager) private resourceManager: ResourceManager,
  ) {
    super(app, ResourceDomain.Mods)
    getRestoreGate(app).guardMethods(this, ['enable', 'disable', 'installToServerInstance'])
  }

  async enable(options: UpdateInstanceResourcesOptions): Promise<void> {
    await this.setEnabled(options, true)
  }

  async disable(options: UpdateInstanceResourcesOptions): Promise<void> {
    await this.setEnabled(options, false)
  }

  private async setEnabled({ files, path }: UpdateInstanceResourcesOptions, enabled: boolean) {
    const directory = join(path, ResourceDomain.Mods)
    const suffix = '.disabled'
    await this.mutex.of(LockKey.instance(path)).runExclusive(async () => {
      const plan: Array<[string, string]> = []
      for (const from of new Set(files)) {
        if (dirname(from) !== directory || ['.', '..', suffix].includes(basename(from))) {
          throw new Error('请选择当前实例的模组文件。')
        }
        if (from.endsWith(suffix) !== enabled) continue
        const to = enabled ? from.slice(0, -suffix.length) : from + suffix
        await lstat(from)
        const occupied = await lstat(to).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT') throw error
          return undefined
        })
        if (occupied) throw new Error(`已存在同名模组 ${basename(to)}，请先处理冲突，未修改本批模组。`)
        plan.push([from, to])
      }

      const changed: Array<[string, string]> = []
      try {
        for (const [from, to] of plan) {
          await move(from, to, { overwrite: false })
          changed.push([from, to])
        }
      } catch (failure) {
        const remaining: string[] = []
        for (const [from, to] of changed.reverse()) {
          try { await move(to, from, { overwrite: false }) } catch { remaining.push(basename(to)) }
        }
        if (remaining.length) throw new Error(`部分模组未能恢复，请刷新并检查：${remaining.join('、')}`, { cause: failure })
        throw failure
      }
    })
  }

  async installToServerInstance(options: UpdateInstanceResourcesOptions): Promise<void> {
    this.log(`Install ${options.files.length} mods to server instance at ${options.path}`)
    const modsDir = join(options.path, 'server', 'mods')
    await ensureDir(modsDir)
    await emptyDir(modsDir)
    await this.install({ ...options, path: join(options.path, 'server') })
  }

  async getServerInstanceMods(path: string): Promise<Array<{ fileName: string; ino: number }>> {
    const result: Array<{ fileName: string; ino: number }> = []

    const modsDir = join(path, 'server', 'mods')
    const files = await readdirIfPresent(modsDir)
    for (const file of files) {
      const fstat = await stat(join(modsDir, file))
      result.push({ fileName: file, ino: fstat.ino })
    }

    return result
  }

  async searchInstalled(keyword: string): Promise<Resource[]> {
    return await this.resourceManager.getResourcesByKeyword(keyword, 'mods/')
  }
}
