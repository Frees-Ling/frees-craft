import { describe, expect, it } from 'vitest'
import { compareVersions, decideRelease, latestPublishedTag, parseVersion } from './release-decision.mjs'

describe('release decision', () => {
  const headSha = 'a'.repeat(40)
  const other = 'b'.repeat(40)

  it('builds a brand new version', () => {
    expect(decideRelease({ headSha, release: null })).toMatchObject({ shouldRelease: true, draft: false })
  })

  it('skips an already published version at the same commit', () => {
    expect(decideRelease({ headSha, tagSha: headSha, release: { isDraft: false } }))
      .toMatchObject({ shouldRelease: false, reason: 'already_published' })
  })

  it('skips later commits for an already published version', () => {
    expect(decideRelease({ headSha, tagSha: other, release: { isDraft: false } }))
      .toMatchObject({ shouldRelease: false, reason: 'already_published_other_commit' })
  })

  it('recovers an unpublished draft at the same commit', () => {
    expect(decideRelease({ headSha, tagSha: headSha, release: { isDraft: true } }))
      .toMatchObject({ shouldRelease: true, draft: true, reason: 'recover_draft' })
  })

  it('rejects a draft whose tag points at another commit', () => {
    expect(() => decideRelease({ headSha, tagSha: other, release: { isDraft: true } }))
      .toThrow('draft_tag_commit_mismatch')
  })

  it('resumes a tag that has no release yet, but rejects tag conflicts', () => {
    expect(decideRelease({ headSha, tagSha: headSha, release: null })).toMatchObject({ shouldRelease: true })
    expect(() => decideRelease({ headSha, tagSha: other, release: null })).toThrow('tag_commit_mismatch')
  })
})

describe('release version ordering', () => {
  it('compares release and prerelease versions', () => {
    expect(compareVersions('v0.1.0-alpha.11', '0.1.0-alpha.12')).toBeLessThan(0)
    expect(compareVersions('0.1.0-alpha.9', '0.1.0-alpha.11')).toBeLessThan(0)
    expect(compareVersions('0.1.0', '0.1.0-alpha.11')).toBeGreaterThan(0)
    expect(compareVersions('0.1.0-alpha', '0.1.0-alpha.1')).toBeLessThan(0)
    expect(compareVersions('0.1.0-alpha.1', '0.1.0-alpha.beta')).toBeLessThan(0)
    expect(compareVersions('0.1.0-beta.2', '0.1.0-beta.11')).toBeLessThan(0)
  })

  it('rejects malformed versions', () => {
    expect(() => parseVersion('1.0')).toThrow('invalid_version')
  })

  it('finds the newest published tag so old builds cannot downgrade the feed', () => {
    expect(latestPublishedTag(['v0.1.0-alpha.9', 'v0.1.0-alpha.11', 'v0.1.0-alpha.10']))
      .toBe('v0.1.0-alpha.11')
    expect(compareVersions('v0.1.0-alpha.11', latestPublishedTag(['v0.1.0-alpha.11'])!)).toBe(0)
  })
})
