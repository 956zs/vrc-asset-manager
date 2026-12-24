import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useState } from "react";

import {
  toRepository,
  toSnapshot,
  type BackendVccProject,
  type BackendVccProjectSnapshot,
  type BackendVccRepository,
} from "@/components/vcc/types";
import { invokeTauri } from "@/lib/tauri-runtime";
import type { VccProjectSnapshot, VccRepository } from "@/types";

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Unity projects, their packages and where packages come from. */
export function useVccProjects() {
  const [snapshots, setSnapshots] = useState<VccProjectSnapshot[] | null>(null);
  const [repositories, setRepositories] = useState<VccRepository[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Runs one thing after the other; true when it worked. */
  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (reason) {
      setError(reasonOf(reason));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const loadProjects = useCallback(async () => {
    const loaded = await invokeTauri<BackendVccProjectSnapshot[]>("scan_vcc_projects");
    setSnapshots(loaded.map(toSnapshot));
  }, []);
  const loadRepositories = useCallback(async () => {
    const loaded = await invokeTauri<BackendVccRepository[]>("get_vcc_repositories");
    setRepositories(loaded.map(toRepository));
  }, []);

  useEffect(() => {
    void run(async () => {
      await Promise.all([loadRepositories(), loadProjects()]);
    });
  }, [loadProjects, loadRepositories, run]);

  const addProject = async () => {
    const path = await openDialog({
      title: "選擇 Unity 專案的資料夾",
      multiple: false,
      directory: true,
    });
    if (typeof path !== "string") return;

    await run(async () => {
      const project = await invokeTauri<BackendVccProject>("add_vcc_project", { input: { path } });
      await loadProjects();
      setSelectedId(project.id);
    });
  };

  return {
    /** Null until the first look at the projects is over. */
    snapshots,
    repositories,
    selected: snapshots?.find(({ project }) => project.id === selectedId) ?? snapshots?.[0] ?? null,
    busy,
    error,
    select: setSelectedId,
    addProject,
    scanAll: () => run(loadProjects),
    scanProject: (id: number) =>
      run(async () => {
        const scanned = await invokeTauri<BackendVccProjectSnapshot>("scan_vcc_project", { id });
        setSnapshots(
          (current) =>
            current?.map((item) => (item.project.id === id ? toSnapshot(scanned) : item)) ?? null,
        );
      }),
    removeProject: (id: number) =>
      run(async () => {
        await invokeTauri("delete_vcc_project", { id });
        setSnapshots((current) => current?.filter(({ project }) => project.id !== id) ?? null);
      }),
    syncRepositories: () =>
      run(async () => {
        const synced = await invokeTauri<BackendVccRepository[]>("sync_vcc_repositories");
        setRepositories(synced.map(toRepository));
        await loadProjects();
      }),
    addRepository: (name: string, url: string) =>
      run(async () => {
        await invokeTauri<BackendVccRepository>("add_vcc_repository", {
          input: { name: name.trim() || null, url: url.trim() },
        });
        await loadRepositories();
        await loadProjects();
      }),
    removeRepository: (id: number) =>
      run(async () => {
        await invokeTauri("delete_vcc_repository", { id });
        await loadRepositories();
        await loadProjects();
      }),
  };
}

export type VccProjectsController = ReturnType<typeof useVccProjects>;
