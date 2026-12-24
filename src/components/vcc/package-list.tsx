import {
  filterPackages,
  isNewerVersion,
  packageFilters,
  packageName,
  type PackageFilter,
} from "@/components/vcc/types";
import { WordToggle } from "@/components/ui/word-toggle";
import { cn } from "@/lib/utils";
import type { VccPackage } from "@/types";

type PackageListProps = {
  packages: readonly VccPackage[];
  filter: PackageFilter;
  onFilterChange: (filter: PackageFilter) => void;
};

function Version({ item }: { item: VccPackage }) {
  if (item.installed) {
    const newer = isNewerVersion(item.latest_version, item.installed_version);
    return (
      <>
        <span>{item.installed_version ?? "已安裝"}</span>
        {newer && <span className="text-dim">，有 {item.latest_version}</span>}
      </>
    );
  }
  if (item.requested_version) {
    return <span className="text-warning">缺少 {item.requested_version}</span>;
  }
  return <span className="text-dim">{item.latest_version ?? "沒安裝"}</span>;
}

/** The version the project asks for, only where it is another one than the installed. */
function wantedVersion({ installed, installed_version, requested_version }: VccPackage) {
  return installed && requested_version && requested_version !== installed_version
    ? `專案要 ${requested_version}`
    : null;
}

/** The packages of one project. */
export function PackageList({ packages, filter, onFilterChange }: PackageListProps) {
  const shown = filterPackages(packages, filter);

  return (
    <div>
      <div role="group" aria-label="顯示哪些套件" className="flex flex-wrap gap-2">
        {packageFilters.map(({ value, label }) => {
          const count = filterPackages(packages, value).length;
          if (value === "missing" && count === 0 && filter !== value) return null;

          return (
            <WordToggle
              key={value}
              selected={value === filter}
              className={cn(value === "missing" && value !== filter && "text-warning")}
              onClick={() => onFilterChange(value)}
            >
              {label} {count}
            </WordToggle>
          );
        })}
      </div>
      <ul className="mt-8 space-y-5">
        {shown.map((item) => {
          const wanted = wantedVersion(item);

          return (
            <li
              key={item.package_id}
              className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-x-8 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,0.8fr)]"
            >
              <div className="min-w-0">
                <p className="font-semibold [overflow-wrap:anywhere]">{packageName(item)}</p>
                {item.display_name && (
                  <p className="text-sm text-dim select-text [overflow-wrap:anywhere]">
                    {item.package_id}
                  </p>
                )}
              </div>
              <div className="min-w-0 tabular-nums">
                <p className="[overflow-wrap:anywhere]">
                  <Version item={item} />
                </p>
                {wanted && <p className="text-sm text-dim">{wanted}</p>}
              </div>
              <p className="hidden min-w-0 text-sm text-dim [overflow-wrap:anywhere] xl:block xl:pt-0.5">
                {item.source}
              </p>
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && (
        <p className="text-base text-dim">
          {packages.length === 0 ? "這個專案裡沒有 VPM 套件" : "沒有這樣的套件"}
        </p>
      )}
    </div>
  );
}
