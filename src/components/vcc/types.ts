import type { VccPackage, VccProjectSnapshot, VccRepository } from "@/types";

export type BackendVccProject = {
  id: number;
  name: string;
  path: string;
  createdAt: string;
  updatedAt: string;
};

type BackendVccPackage = {
  packageId: string;
  displayName: string | null;
  requestedVersion: string | null;
  installedVersion: string | null;
  latestVersion: string | null;
  source: string | null;
  installed: boolean;
  available: boolean;
};

export type BackendVccRepository = {
  id: number;
  name: string;
  url: string;
  createdAt: string;
  updatedAt: string;
};

export type BackendVccProjectSnapshot = {
  project: BackendVccProject;
  packages: BackendVccPackage[];
  vpmManifest: unknown | null;
  unityManifest: unknown | null;
  scannedAt: string;
  scanError: string | null;
  failedSources: string[];
};

export type PackageFilter = "all" | "installed" | "available" | "missing";

export const packageFilters: readonly { value: PackageFilter; label: string }[] = [
  { value: "installed", label: "已安裝" },
  { value: "missing", label: "缺少" },
  { value: "available", label: "沒安裝" },
  { value: "all", label: "全部" },
];

export const toSnapshot = (
  snapshot: BackendVccProjectSnapshot,
): VccProjectSnapshot => ({
  project: {
    id: snapshot.project.id,
    name: snapshot.project.name,
    path: snapshot.project.path,
    created_at: snapshot.project.createdAt,
    updated_at: snapshot.project.updatedAt,
  },
  packages: snapshot.packages.map((packageInfo) => ({
    package_id: packageInfo.packageId,
    display_name: packageInfo.displayName,
    requested_version: packageInfo.requestedVersion,
    installed_version: packageInfo.installedVersion,
    latest_version: packageInfo.latestVersion,
    source: packageInfo.source,
    installed: packageInfo.installed,
    available: packageInfo.available,
  })),
  vpm_manifest: snapshot.vpmManifest,
  unity_manifest: snapshot.unityManifest,
  scanned_at: snapshot.scannedAt,
  scan_error: snapshot.scanError,
  failed_sources: snapshot.failedSources,
});

export const toRepository = (repository: BackendVccRepository): VccRepository => ({
  id: repository.id,
  name: repository.name,
  url: repository.url,
  created_at: repository.createdAt,
  updated_at: repository.updatedAt,
});

const isMissing = (item: VccPackage) => Boolean(item.requested_version) && !item.installed;

const filterRules: Record<PackageFilter, (item: VccPackage) => boolean> = {
  all: () => true,
  installed: (item) => item.installed,
  available: (item) => !item.installed && item.available,
  missing: isMissing,
};

export const filterPackages = (packages: readonly VccPackage[], filter: PackageFilter) =>
  packages.filter(filterRules[filter]);

export const packageName = (item: VccPackage) => item.display_name || item.package_id;

/** The version the project asks for, only where it is one version and not the installed one. */
export function wantedVersion({ installed, installed_version, requested_version }: VccPackage) {
  const one = /^\d+(\.\d+)*([-+][0-9a-z.+-]*)?$/i.test(requested_version ?? "");
  return installed && one && requested_version !== installed_version ? requested_version : null;
}

/** Version numbers as VPM writes them: the numbers count, a pre-release comes before its release. */
export function isNewerVersion(candidate: string | null, current: string | null) {
  if (!candidate || !current) return false;
  const [left, right] = [candidate, current].map((version) => {
    const [numbers, prerelease = ""] = version.replace(/\+.*$/, "").split(/-(.*)/);
    return { numbers: numbers.split(".").map(Number), prerelease };
  });
  if ([...left.numbers, ...right.numbers].some(Number.isNaN)) return false;

  for (let index = 0; index < Math.max(left.numbers.length, right.numbers.length); index += 1) {
    const difference = (left.numbers[index] ?? 0) - (right.numbers[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  if (left.prerelease === right.prerelease || left.prerelease === "") {
    return left.prerelease !== right.prerelease;
  }
  return (
    right.prerelease !== "" &&
    left.prerelease.localeCompare(right.prerelease, "en", { numeric: true }) > 0
  );
}

export const isProtectedRepository = (repository: VccRepository) =>
  repository.url.includes("packages.vrchat.com");
