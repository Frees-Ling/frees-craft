import { describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { createResourceReader, missingShaderConfig, useResourceScope } from './resourceScope'

function fixture() {
  const paths = ref(['A', 'B'])
  const route = ref('/resources')
  const request = ref('B')
  const scope = useResourceScope(() => paths.value, () => request.value, () => route.value)
  return { paths, route, request, ...scope }
}

describe('resources page selection', () => {
  it('follows query-only navigation and handles removal of the selected instance', async () => {
    const f = fixture()
    expect(f.instancePath.value).toBe('B')
    f.request.value = 'A'
    await nextTick()
    expect(f.instancePath.value).toBe('A')
    f.paths.value = ['B']
    await nextTick()
    expect(f.instancePath.value).toBe('B')
    f.paths.value = []
    await nextTick()
    expect(f.instancePath.value).toBe('')
  })

  it('does not undo a manual choice on list refresh', async () => {
    const f = fixture()
    f.instancePath.value = 'A'
    f.paths.value = ['B', 'A']
    await nextTick()
    expect(f.instancePath.value).toBe('A')
  })

  it('defers instance and tab changes until a write finishes', async () => {
    const f = fixture()
    f.busy.value = true
    f.route.value = '/mods'
    f.request.value = 'A'
    await nextTick()
    expect([f.instancePath.value, f.kind.value]).toEqual(['B', 'resourcepack'])
    f.busy.value = false
    await nextTick()
    expect([f.instancePath.value, f.kind.value]).toEqual(['A', 'mod'])
  })
})

describe('resources page asynchronous operations', () => {
  it('only publishes the newest complete read, ignoring obsolete errors', async () => {
    const reader = createResourceReader()
    const apply = vi.fn()
    const a = reader.read(async () => 'old A', apply)
    const b = reader.read(async () => { throw new Error('obsolete B') }, apply)
    const c = reader.read(async () => 'new A', apply)
    await Promise.all([a, b, c])
    expect(apply.mock.calls).toEqual([['new A']])
    await expect(reader.read(async () => { throw new Error('current') }, apply)).rejects.toThrow('current')
  })

  it('invalidates pending reads even when there is no replacement instance', async () => {
    const reader = createResourceReader()
    const apply = vi.fn()
    const read = reader.read(async () => ['old.zip'], apply)
    reader.invalidate()
    await read
    expect(apply).not.toHaveBeenCalled()
  })

  it('never treats an unreadable configuration as an absent backup', () => {
    expect(missingShaderConfig({ code: 'ENOENT' })).toBeUndefined()
    const denied = Object.assign(new Error('permission'), { code: 'EACCES' })
    expect(() => missingShaderConfig(denied)).toThrow(denied)
    expect(() => missingShaderConfig(new Error('unknown'))).toThrow('unknown')
  })
})
