import { getAutoSelectedJava, type JavaRecord } from '@xmcl/runtime-api'
import type { ResolvedVersion } from '@xmcl/core'

/** Keep the diagnostic and the launcher's upstream compatibility rules aligned. */
export function describeJavaCompatibility(
  records: JavaRecord[], minecraft: string, forge: string | undefined,
  resolved: ResolvedVersion | undefined, preferredPath: string, independent = false,
) {
  const auto = getAutoSelectedJava(records, minecraft, forge, resolved, preferredPath)
  const selected = independent && preferredPath ? records.find(java => java.path === preferredPath) : auto.java
  return {
    requirement: auto.preference.requirement,
    selected,
    compatible: !!selected?.valid && auto.preference.match(selected),
    approximate: !resolved,
  }
}
