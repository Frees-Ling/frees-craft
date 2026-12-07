#!/usr/bin/env node
// Decide whether a pushed commit should build and publish a release.

/** @typedef {{ isDraft: boolean, tagName?: string }} ReleaseState */

/**
 * @param {{ headSha: string, tagSha?: string, release?: ReleaseState | null }} input
 * @returns {{ shouldRelease: boolean, draft: boolean, reason: string }}
 */
export function decideRelease(input) {
  const { headSha, tagSha, release } = input
  if (!headSha) throw new Error('missing_head_sha')
  if (release) {
    if (release.isDraft) {
      if (tagSha && tagSha !== headSha) throw new Error('draft_tag_commit_mismatch')
      return { shouldRelease: true, draft: true, reason: 'recover_draft' }
    }
    if (!tagSha) throw new Error('published_release_tag_missing')
    // Later commits (docs, fixes without a version bump) keep VERSION pointing
    // at a version that is already public. They must not turn main red; only a
    // new VERSION creates a new tag and release.
    return {
      shouldRelease: false,
      draft: false,
      reason: tagSha === headSha ? 'already_published' : 'already_published_other_commit',
    }
  }
  if (tagSha && tagSha !== headSha) throw new Error('tag_commit_mismatch')
  return { shouldRelease: true, draft: false, reason: tagSha ? 'resume_tag_without_release' : 'new_version' }
}

export function parseVersion(value) {
  const text = String(value ?? '').trim().replace(/^v/, '')
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(text)
  if (!match) throw new Error(`invalid_version:${value}`)
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] ? match[4].split('.') : [],
  }
}

/** SemVer precedence comparison. Returns <0, 0, >0. */
export function compareVersions(left, right) {
  const a = parseVersion(left)
  const b = parseVersion(right)
  for (let i = 0; i < 3; i++) {
    if (a.core[i] !== b.core[i]) return a.core[i] < b.core[i] ? -1 : 1
  }
  if (!a.prerelease.length && !b.prerelease.length) return 0
  if (!a.prerelease.length) return 1
  if (!b.prerelease.length) return -1
  const length = Math.max(a.prerelease.length, b.prerelease.length)
  for (let i = 0; i < length; i++) {
    const x = a.prerelease[i]
    const y = b.prerelease[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    const xNumeric = /^\d+$/.test(x)
    const yNumeric = /^\d+$/.test(y)
    if (xNumeric && yNumeric) {
      if (Number(x) !== Number(y)) return Number(x) < Number(y) ? -1 : 1
    } else if (xNumeric !== yNumeric) {
      return xNumeric ? -1 : 1
    } else if (x !== y) {
      return x < y ? -1 : 1
    }
  }
  return 0
}

/** Highest published tag among release tags, ignoring drafts. */
export function latestPublishedTag(tags) {
  let latest = undefined
  for (const tag of tags) {
    if (latest === undefined || compareVersions(tag, latest) > 0) latest = tag
  }
  return latest
}

function cli() {
  const args = process.argv.slice(2)
  const option = (name) => {
    const index = args.indexOf(name)
    return index === -1 ? undefined : args[index + 1]
  }
  try {
    const releaseJson = option('--release') ?? ''
    const release = releaseJson ? JSON.parse(releaseJson) : null
    const result = decideRelease({
      headSha: option('--head') ?? '',
      tagSha: option('--tag-sha') || undefined,
      release,
    })
    console.log(`should_release=${result.shouldRelease}`)
    console.log(`draft=${result.draft}`)
    console.log(`reason=${result.reason}`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}

if (import.meta.url === `file://${process.argv[1]}`) cli()
