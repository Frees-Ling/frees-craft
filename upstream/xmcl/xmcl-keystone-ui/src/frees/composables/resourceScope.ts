import { ref, watch } from 'vue'

export type ResourceKind = 'mod' | 'resourcepack' | 'shader'

/** Keep an in-flight write on its original instance, even during same-page navigation. */
export function useResourceScope(
  paths: () => string[],
  requested: () => unknown,
  routePath: () => string,
) {
  const instancePath = ref('')
  const kind = ref<ResourceKind>('resourcepack')
  const busy = ref(false)
  let previousRequest: unknown
  let previousPath = ''
  watch([paths, requested, routePath, busy], ([available, request, path, locked]) => {
    if (locked) return
    if (request !== previousRequest || path !== previousPath || !available.includes(instancePath.value)) {
      instancePath.value = typeof request === 'string' && available.includes(request)
        ? request
        : available.includes(instancePath.value) ? instancePath.value : available[0] ?? ''
    }
    if (path !== previousPath) {
      if (path === '/mods') kind.value = 'mod'
      else if (path === '/resources' && kind.value === 'mod') kind.value = 'resourcepack'
    }
    previousPath = path
    previousRequest = request
  }, { immediate: true })
  return { instancePath, kind, busy }
}

/** Suppress both success and failure from an obsolete read, including A → B → A. */
export function createResourceReader() {
  let revision = 0
  const invalidate = () => { ++revision }
  async function read<T>(load: () => Promise<T>, apply: (data: T) => void) {
    const request = ++revision
    try {
      const data = await load()
      if (revision === request) apply(data)
    } catch (error) {
      if (revision === request) throw error
    }
  }
  return { invalidate, read }
}

export function missingShaderConfig(error: unknown): undefined {
  // A read permission or disk error is not evidence that the file did not exist.
  if (typeof error !== 'object' || error === null || !('code' in error) || error.code !== 'ENOENT') throw error
  return undefined
}
