import { describe, expect, it } from 'vitest'
import { parseVersionRange } from '../upstream/xmcl/packages/semver/range'

describe('semver range wildcard', () => {
  it('parses "*" without a dangling class reference', () => {
    const range = parseVersionRange('*')
    expect(range.getTerms()).toEqual([])
    expect(range.toString()).toBe('*')
  })
})
