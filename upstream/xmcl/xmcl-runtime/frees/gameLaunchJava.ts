import { javaCatalogMajor, type AutoDetectedJava, type Java, type JavaRecord, type VersionInstallService, type VersionPreference } from '@xmcl/runtime-api'

interface JavaLookup {
  getJavaState(): Promise<{ all: JavaRecord[] }>
  resolveJava(path: string): Promise<Java | undefined>
  refreshLocalJava(force: boolean): Promise<unknown>
}

export async function resolveLaunchJava(
  service: JavaLookup,
  select: (records: JavaRecord[]) => AutoDetectedJava,
  pin: string | undefined,
  install: (preference: VersionPreference) => Promise<void>,
): Promise<Java> {
  const discover = async () => select((await service.getJavaState()).all)
  let auto = await discover()
  // A custom path may be outside every scan root. Probe it directly and never
  // replace a broken pin with another runtime or an implicit download.
  if (pin) {
    const manual = await service.resolveJava(pin)
    if (!manual || (manual as Partial<JavaRecord>).valid === false || !auto.preference.match(manual)) {
      throw new Error(`java_incompatible:${auto.preference.requirement}`)
    }
    const saved = (await service.getJavaState()).all.find(record => record.path === pin)
    return { ...saved, ...manual }
  }
  // Scan results can outlive a moved executable, or a JDK replaced in place.
  // Re-probe before using any cached path, and try another compatible path
  // before forcing a scan or downloading a replacement.
  const probeCandidates = async (records: JavaRecord[]) => {
    let remaining = records
    while (remaining.length) {
      const candidate = select(remaining)
      if (!candidate.java) return undefined
      const cached = candidate.java
      const live = await service.resolveJava(cached.path)
      if (live && (live as Partial<JavaRecord>).valid !== false && candidate.preference.match(live)) {
        return { ...cached, ...live }
      }
      const next = remaining.filter(record => record.path !== cached.path)
      if (next.length === remaining.length) return undefined
      remaining = next
    }
  }
  const probe = async () => probeCandidates((await service.getJavaState()).all)
  const cached = await probe()
  if (cached) return cached
  await service.refreshLocalJava(true)
  const refreshed = await probe()
  if (refreshed) return refreshed
  auto = await discover()
  await install(auto.preference)
  await service.refreshLocalJava(true)
  const installed = await probe()
  if (installed) return installed
  throw new Error(`java_incompatible:${auto.preference.requirement}`)
}

type Catalog = Pick<VersionInstallService, 'getSupportedMajorJavaVersions' | 'getJavaVendors' | 'getMajorJavaVersionsFromVendor' | 'getJavaRuntimes'>

/** Use the same predicate for download and launch, including exact Forge
 * versions and disjoint major sets supplied by compatibility metadata. */
export async function findLaunchRuntime(installer: Catalog, preference: VersionPreference) {
  const supported = (await installer.getSupportedMajorJavaVersions())
    .filter(major => Number.isInteger(major) && major > 0 &&
      preference.match({ majorVersion: major, version: String(major), path: '' }))
    .sort((a, b) => a - b)
  if (!supported.length) throw new Error(`java_incompatible:${preference.requirement}`)
  const preferred = (vendor: string) => Number(/temurin|adoptium|zulu|corretto|liberica/i.test(vendor))
  const vendors = (await installer.getJavaVendors()).map(entry => entry.uid)
    .filter((id): id is string => !!id)
    .sort((a, b) => preferred(b) - preferred(a))
  if (!vendors.length) throw new Error('java_vendor_unavailable')
  const catalogs = new Map<string, Awaited<ReturnType<Catalog['getMajorJavaVersionsFromVendor']>>>()
  let foundVersion = false
  let catalogError: unknown
  for (const major of supported) {
    for (const vendor of vendors) {
      let versions = catalogs.get(vendor)
      if (!versions) {
        try {
          versions = await installer.getMajorJavaVersionsFromVendor(vendor)
        } catch (error) {
          // An unsupported or temporarily unavailable vendor must not hide
          // another compatible provider. Never suppress cancellation.
          if (error instanceof Error && error.name === 'AbortError') throw error
          catalogError ??= error
          versions = []
        }
        catalogs.set(vendor, versions)
      }
      const matches = versions.filter(entry => javaCatalogMajor(entry.version) === major)
        .sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended) ||
          b.version.localeCompare(a.version, undefined, { numeric: true }))
      for (const entry of matches) {
        foundVersion = true
        const builds = await installer.getJavaRuntimes(vendor, entry.version, entry.sha256)
        const runtime = builds.find(candidate => candidate.runtimeUrl)
        if (runtime) return { vendor, majorVersion: major, version: entry.version, metadataSha256: entry.sha256, runtimeUrl: runtime.runtimeUrl }
      }
    }
  }
  if (catalogError) throw catalogError
  throw new Error(foundVersion ? 'java_runtime_unavailable' : 'java_version_unavailable')
}
