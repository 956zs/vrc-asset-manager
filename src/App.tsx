import { useEffect, useLayoutEffect, useState } from "react";
import "./App.css";

import { AddAssetDialog } from "@/components/add-asset-dialog";
import { AddModelDialog } from "@/components/add-model-dialog";
import { AddTagDialog } from "@/components/add-tag-dialog";
import { AppContextMenu } from "@/components/app-context-menu";
import { AppHeader, type MainView } from "@/components/app-header";
import { AppNotifications } from "@/components/app-notifications";
import { AssetRelatedDialog } from "@/components/asset-related-dialog";
import { BatchImportDialog } from "@/components/batch-import/batch-import-dialog";
import { mergePaths, pathsAfterImport } from "@/components/batch-import/drafts";
import { CommandPalette } from "@/components/command-palette/command-palette";
import { FilterDialog } from "@/components/filter/filter-dialog";
import { LeaveEditDialog } from "@/components/library/leave-edit-dialog";
import { LibraryView } from "@/components/library/library-view";
import { ReleaseNotesDialog } from "@/components/release-notes-dialog";
import { SettingsDialog } from "@/components/settings/settings-dialog";
import { ShortcutHelpDialog } from "@/components/shortcuts/shortcut-help-dialog";
import { useAppShortcuts } from "@/components/shortcuts/use-app-shortcuts";
import { VccView } from "@/components/vcc/vcc-view";
import { isTauriRuntime } from "@/lib/tauri-runtime";
import { useFileDrop } from "@/lib/use-file-drop";
import { useReleaseNotesController } from "@/lib/use-release-notes";
import { selectSelectedAsset, useAssetStore } from "@/stores/asset-store";
import type { ManagedImportBatchReport } from "@/types";

function DesktopOnlyScreen() {
  return (
    <main className="absolute inset-0 flex flex-col justify-end px-(--edge) pb-12">
      <h1 className="text-display font-semibold">請用桌面版開啟</h1>
      <p className="mt-3 text-title font-medium text-dim">瀏覽器讀不到你電腦裡的素材</p>
    </main>
  );
}

function DropScreen() {
  return (
    <div className="pointer-events-none fixed inset-0 z-[80] flex flex-col justify-end bg-black/85 px-(--edge) pb-12">
      <p className="text-display font-semibold">放開就加入</p>
    </div>
  );
}

function DesktopApp() {
  const loadAll = useAssetStore((state) => state.loadAll);
  const libraryOpened = useAssetStore((state) => state.librarySettings !== null);
  const leaveEdit = useAssetStore((state) => state.leaveEdit);
  const onStage = useAssetStore((state) => selectSelectedAsset(state) !== null);
  const [view, setView] = useState<MainView>("assets");
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState<"filters" | "settings" | "shortcuts" | "commands" | null>(null);
  const [importPaths, setImportPaths] = useState<string[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [importReport, setImportReport] = useState<ManagedImportBatchReport | null>(null);
  const releaseNotes = useReleaseNotesController();
  const showAssets = () => setView("assets");
  const showVcc = () => leaveEdit(() => setView("vcc"));
  const changeOpen = (name: NonNullable<typeof open>) => (next: boolean) =>
    setOpen((current) => (next ? name : current === name ? null : current));

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // The program starts with a picture, not with a list.
  useLayoutEffect(() => {
    if (!libraryOpened) return;
    const { assets, filters, selectedAssetId, selectAsset } = useAssetStore.getState();
    if (selectedAssetId === null && !filters.search && assets[0]) selectAsset(assets[0].id);
  }, [libraryOpened]);

  useAppShortcuts({
    isAssetView: view === "assets",
    showAssets,
    showVcc,
    openCommandPalette: () => setOpen("commands"),
    openHelp: () => setOpen("shortcuts"),
  });
  const dragging = useFileDrop((paths) => {
    setImportReport(null);
    setImportPaths((current) => mergePaths(current, paths));
    setImportOpen(true);
    setView("assets");
  });

  return (
    <div className="relative h-full overflow-hidden bg-black">
      <main>{view === "assets" ? <LibraryView onEditingChange={setEditing} /> : <VccView />}</main>
      {!(view === "assets" && editing) && (
        <AppHeader
          view={view}
          besideStrip={view === "assets" && onStage}
          onShowAssets={showAssets}
          onShowVcc={showVcc}
          onOpenFilters={() => setOpen("filters")}
          onOpenSettings={() => setOpen("settings")}
        />
      )}
      <FilterDialog
        open={open === "filters"}
        onOpenChange={changeOpen("filters")}
        onShowResults={() => {
          showAssets();
          setOpen(null);
        }}
      />
      <SettingsDialog
        open={open === "settings"}
        onOpenChange={changeOpen("settings")}
        onOpenReleaseNotes={releaseNotes.onOpenCurrentReleaseNotes}
        onOpenShortcuts={() => setOpen("shortcuts")}
        onShowAssets={showAssets}
      />
      <ShortcutHelpDialog open={open === "shortcuts"} onOpenChange={changeOpen("shortcuts")} />
      <CommandPalette
        open={open === "commands"}
        onOpenChange={changeOpen("commands")}
        showAssets={showAssets}
        showVcc={showVcc}
      />
      <AddAssetDialog />
      <AddModelDialog />
      <AddTagDialog />
      <AssetRelatedDialog />
      <LeaveEditDialog />
      <BatchImportDialog
        open={importOpen}
        paths={importPaths}
        report={importReport}
        onReport={(report, added = []) => {
          setImportReport(report);
          setImportPaths((current) => pathsAfterImport(current, added));
        }}
        onOpenChange={(next) => {
          setImportOpen(next);
          if (!next) setImportPaths([]);
        }}
        onRemovePath={(path) =>
          setImportPaths((current) => current.filter((candidate) => candidate !== path))
        }
      />
      <ReleaseNotesDialog
        notes={releaseNotes.notes}
        open={releaseNotes.open}
        onOpenChange={releaseNotes.onOpenChange}
        onAcknowledge={releaseNotes.onAcknowledge}
      />
      <AppNotifications />
      <AppContextMenu />
      {dragging && <DropScreen />}
    </div>
  );
}

export default function App() {
  return isTauriRuntime() ? <DesktopApp /> : <DesktopOnlyScreen />;
}
