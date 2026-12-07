export interface ReleaseState {
  isDraft: boolean
  tagName?: string
}

export interface ReleaseDecision {
  shouldRelease: boolean
  draft: boolean
  reason: 'recover_draft' | 'already_published' | 'resume_tag_without_release' | 'new_version'
}

export function decideRelease(input: { headSha: string; tagSha?: string; release?: ReleaseState | null }): ReleaseDecision
export function parseVersion(value: string): { core: [number, number, number]; prerelease: string[] }
export function compareVersions(left: string, right: string): number
export function latestPublishedTag(tags: string[]): string | undefined
