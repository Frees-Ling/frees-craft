import { describe, expect, it } from 'vitest'
import { describeJavaCompatibility } from './javaManagement'

const records = [
  { path: '/java8', version: '1.8.0_442', majorVersion: 8, valid: true },
  { path: '/java17', version: '17.0.14', majorVersion: 17, valid: true },
]

describe('Java management compatibility', () => {
  it('ignores an incompatible global preference when selecting automatically', () => {
    const result = describeJavaCompatibility(records, '1.20.1', '47.4.0', undefined, '/java8')
    expect(result.selected?.path).toBe('/java17')
    expect(result.compatible).toBe(true)
    expect(result.approximate).toBe(true)
  })
  it('reports an incompatible independent override rather than silently replacing it', () => {
    const result = describeJavaCompatibility(records, '1.20.1', '47.4.0', undefined, '/java8', true)
    expect(result.selected?.path).toBe('/java8')
    expect(result.compatible).toBe(false)
  })
  it('does not approve an invalid or missing manual executable', () => {
    expect(describeJavaCompatibility([{ ...records[1], valid: false }], '1.20.1', '47.4.0', undefined, '/java17', true).compatible).toBe(false)
    expect(describeJavaCompatibility(records, '1.20.1', '47.4.0', undefined, '/missing', true).compatible).toBe(false)
  })
})
