import { useState } from "react";

import { PackageList } from "@/components/vcc/package-list";
import { RepositoriesDialog } from "@/components/vcc/repositories-dialog";
import type { PackageFilter } from "@/components/vcc/types";
import { useVccProjects, type VccProjectsController } from "@/components/vcc/use-vcc-projects";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { openLocation } from "@/lib/outside";
import { cn } from "@/lib/utils";
import type { VccProjectSnapshot } from "@/types";

function NoProjects({ vcc }: { vcc: VccProjectsController }) {
  return (
    <div className="absolute inset-0 flex flex-col items-start justify-end px-(--edge) pb-12">
      <h1 className="max-w-[16ch] text-display font-semibold text-balance">
        看看 Unity 專案裡裝了哪些套件
      </h1>
      {vcc.error && (
        <Notice tone="danger" className="mt-4">
          {vcc.error}
        </Notice>
      )}
      <Button className="mt-9" disabled={vcc.busy} onClick={() => void vcc.addProject()}>
        加入專案
      </Button>
    </div>
  );
}

function ProjectDetail({
  vcc,
  snapshot,
}: {
  vcc: VccProjectsController;
  snapshot: VccProjectSnapshot;
}) {
  const [filter, setFilter] = useState<PackageFilter>("installed");
  const [removing, setRemoving] = useState(false);
  const { project } = snapshot;

  return (
    <div>
      <p
        data-context-path={project.path}
        className="text-sm text-dim select-text [overflow-wrap:anywhere]"
      >
        {project.path}
      </p>
      <div className="mt-4 mb-10 flex flex-wrap gap-2">
        <Button
          variant="quiet"
          size="sm"
          data-context-path={project.path}
          onClick={() => void openLocation(project.path)}
        >
          開啟位置
        </Button>
        <Button
          variant="quiet"
          size="sm"
          disabled={vcc.busy}
          onClick={() => void vcc.scanProject(project.id)}
        >
          重新讀取
        </Button>
        <Button variant="quiet" size="sm" disabled={vcc.busy} onClick={() => setRemoving(true)}>
          移除
        </Button>
      </div>
      {vcc.error && (
        <Notice tone="danger" className="mb-8">
          {vcc.error}
        </Notice>
      )}
      {snapshot.scan_error ? (
        <Notice tone="danger">{snapshot.scan_error}</Notice>
      ) : (
        <>
          {snapshot.failed_sources.length > 0 && (
            <Notice tone="warning" className="mb-8">
              讀不到 {snapshot.failed_sources.join("、")}，最新版本可能不對
            </Notice>
          )}
          <PackageList packages={snapshot.packages} filter={filter} onFilterChange={setFilter} />
        </>
      )}
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={`移除「${project.name}」嗎？`}
        description="只會從這個清單移除。Unity 專案的資料夾不會被刪除。"
        confirmLabel="移除"
        danger
        onConfirm={async () => {
          await vcc.removeProject(project.id);
        }}
      />
    </div>
  );
}

/** Projects by name on the left, the packages of the chosen one next to them. */
export function VccView() {
  const vcc = useVccProjects();
  const [showSources, setShowSources] = useState(false);
  const { snapshots, selected } = vcc;

  if (!snapshots) {
    return vcc.error ? (
      <NoProjects vcc={vcc} />
    ) : (
      <p role="status" className="absolute bottom-12 left-(--edge) text-title font-medium text-dim">
        讀取專案
      </p>
    );
  }
  if (!selected) return <NoProjects vcc={vcc} />;

  return (
    <div className="absolute inset-0 flex">
      <div className="flex w-[clamp(300px,34vw,520px)] shrink-0 flex-col pl-(--edge)">
        <nav
          aria-label="專案"
          className="-ml-2 min-h-0 flex-1 overflow-y-auto pt-28 pr-10 pb-8 pl-2"
        >
          <ul className="space-y-3">
            {snapshots.map((snapshot) => {
              const current = snapshot === selected;

              return (
                <li key={snapshot.project.id}>
                  <button
                    type="button"
                    aria-current={current ? "true" : undefined}
                    className={cn(
                      "rounded-md text-left text-title font-semibold transition-colors [overflow-wrap:anywhere]",
                      current ? "text-white" : "text-dim hover:text-white",
                      snapshot.scan_error && "text-danger",
                    )}
                    onClick={() => vcc.select(snapshot.project.id)}
                  >
                    {snapshot.project.name}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="flex shrink-0 flex-wrap gap-2 pt-4 pr-8 pb-12">
          <Button variant="quiet" disabled={vcc.busy} onClick={() => void vcc.addProject()}>
            加入專案
          </Button>
          <Button variant="quiet" onClick={() => setShowSources(true)}>
            套件來源
          </Button>
          <Button variant="quiet" disabled={vcc.busy} onClick={() => void vcc.scanAll()}>
            {vcc.busy ? "讀取中" : "全部重新讀取"}
          </Button>
        </div>
      </div>
      <div className="min-w-0 flex-1 overflow-y-auto pt-[7.4rem] pr-(--edge) pb-12">
        <ProjectDetail key={selected.project.id} vcc={vcc} snapshot={selected} />
      </div>
      <RepositoriesDialog vcc={vcc} open={showSources} onOpenChange={setShowSources} />
    </div>
  );
}
