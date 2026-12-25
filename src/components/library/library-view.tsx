import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";

import { AssetStage } from "@/components/library/asset-stage";
import { AssetWall, wallTile } from "@/components/library/asset-wall";
import { useAssetDraft } from "@/components/library/use-asset-draft";
import { Button } from "@/components/ui/button";
import { activeFilters, emptyFilters } from "@/lib/asset-filters";
import { fittingAccessories } from "@/lib/asset-fit";
import { openLink } from "@/lib/outside";
import { changePicture } from "@/lib/picture-transition";
import { selectSelectedAsset, useAssetStore } from "@/stores/asset-store";
import type { Asset, AssetFilters } from "@/types";

/** The whole library, for what an asset has to do with the ones that are filtered out. */
function useAllAssets(assets: Asset[], narrowed: boolean) {
  const getAllAssets = useAssetStore((state) => state.getAllAssets);
  const [all, setAll] = useState<Asset[]>([]);

  useEffect(() => {
    if (!narrowed) {
      setAll(assets);
      return;
    }

    let current = true;
    getAllAssets()
      .then((loaded) => {
        if (current) setAll(loaded);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [assets, getAllAssets, narrowed]);

  return all;
}

const isTyping = (target: EventTarget | null) =>
  target instanceof Element &&
  Boolean(target.closest("input, textarea, select, [contenteditable='true'], [data-wall-tile]"));

const hasOpenDialog = () =>
  Boolean(
    document.querySelector("[data-slot='dialog-content'], [data-slot='alert-dialog-content']"),
  );

function EmptyLibrary({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="absolute inset-0 flex flex-col items-start justify-end px-(--edge) pb-12">
      <h1 className="text-display font-semibold text-balance">把素材的檔案拖進來</h1>
      <p className="mt-3 text-title font-medium text-dim">資料夾、ZIP、unitypackage 都可以</p>
      <Button className="mt-9" onClick={onAdd}>
        加入素材
      </Button>
    </div>
  );
}

function LoadFailure({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="absolute inset-0 flex flex-col items-start justify-end px-(--edge) pb-12">
      <h1 className="text-display font-semibold">素材庫讀不出來</h1>
      <p className="mt-3 max-w-[60ch] text-base text-dim select-text [overflow-wrap:anywhere]">
        {message}
      </p>
      <Button className="mt-9" onClick={onRetry}>
        重試
      </Button>
    </div>
  );
}

/** One asset as large as the window, or all of them next to each other. */
export function LibraryView({ onEditingChange }: { onEditingChange: (editing: boolean) => void }) {
  const store = useAssetStore();
  const { assets, filters, models, tags, selectedAssetId, selectAsset, setFilters } = store;
  const asset = useAssetStore(selectSelectedAsset);
  const [lastId, setLastId] = useState<number | null>(null);
  const [startAtLocation, setStartAtLocation] = useState(false);
  const active = useMemo(() => activeFilters(filters, { models, tags }), [filters, models, tags]);
  const narrowed = active.length > 0;
  const allAssets = useAllAssets(assets, narrowed);
  /** The asset that was on screen last, and the filters that let it through. */
  const shown = useRef<{ assetId: number | null; filters: AssetFilters }>({
    assetId: null,
    filters,
  });
  const draft = useAssetDraft({
    addModel: store.addModel,
    addTag: store.addTag,
    asset,
    models,
    saving: store.saving,
    tags,
    editingAssetRequestId: store.editingAssetRequestId,
    updateAsset: store.updateAsset,
    clearAssetEditRequest: store.clearAssetEditRequest,
    leaveEdit: store.leaveEdit,
  });
  const { hasChanges, isEditingAsset } = draft;
  const { setUnsavedEdit } = store;
  const fits = useMemo(
    () => (asset ? fittingAccessories(asset, allAssets) : []),
    [allAssets, asset],
  );

  const openAsset = useCallback(
    (assetId: number, tile?: HTMLElement) =>
      changePicture(() => selectAsset(assetId), { from: tile }),
    [selectAsset],
  );
  const showAll = useCallback(() => {
    const id = useAssetStore.getState().selectedAssetId;
    if (id === null) return;
    changePicture(
      () => {
        setLastId(id);
        selectAsset(null);
      },
      { to: () => wallTile(id) },
    );
  }, [selectAsset]);
  const showOnly = (part: Partial<AssetFilters>) => {
    setFilters({ ...emptyFilters, sortOrder: filters.sortOrder, ...part });
    selectAsset(null);
  };

  // An asset that is asked for by name is shown even when the filters leave it out; new filters
  // or an edit that leave out the asset on screen lead to the wall.
  useEffect(() => {
    if (store.loading) return;
    if (selectedAssetId === null || asset) {
      shown.current = { assetId: selectedAssetId, filters };
    } else if (
      narrowed &&
      shown.current.filters === filters &&
      shown.current.assetId !== selectedAssetId
    ) {
      setFilters({ ...emptyFilters, sortOrder: filters.sortOrder });
    } else {
      selectAsset(null);
    }
  }, [asset, filters, narrowed, selectAsset, selectedAssetId, setFilters, store.loading]);

  useEffect(() => {
    if (!isEditingAsset) setStartAtLocation(false);
    onEditingChange(isEditingAsset);
  }, [isEditingAsset, onEditingChange]);

  useLayoutEffect(() => {
    setUnsavedEdit(hasChanges);
    return () => setUnsavedEdit(false);
  }, [hasChanges, setUnsavedEdit]);

  useEffect(() => {
    if (!asset || isEditingAsset) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || hasOpenDialog()) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;

      if (event.key === "Escape") {
        event.preventDefault();
        if (!document.querySelector("[role='menu']")) showAll();
        return;
      }
      if (isTyping(event.target)) return;

      const step =
        event.key === "ArrowRight" || event.key === "ArrowDown"
          ? 1
          : event.key === "ArrowLeft" || event.key === "ArrowUp"
            ? -1
            : 0;
      const index = assets.findIndex((candidate) => candidate.id === asset.id);
      const next = assets[(index + step + assets.length) % assets.length];
      if (!step || !next || next.id === asset.id) return;
      event.preventDefault();
      openAsset(next.id);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [asset, assets, isEditingAsset, openAsset, showAll]);

  const browse = async (directory: boolean) => {
    const selected = await openDialog({
      title: directory ? "選擇素材資料夾" : "選擇素材檔案",
      multiple: false,
      directory,
      defaultPath: draft.editedFilePath.trim() || undefined,
    });
    draft.setSelectedPath(selected);
  };

  if (asset) {
    return (
      <AssetStage
        asset={asset}
        assets={assets}
        fits={fits}
        draft={draft}
        models={models}
        tags={tags}
        saving={store.saving}
        startAtLocation={startAtLocation}
        onShowFitting={(modelId) => showOnly({ modelIds: [modelId], category: "accessory" })}
        onShowModel={(modelId) => showOnly({ modelIds: [modelId] })}
        onShowTag={(tag) => showOnly({ tagIds: [tag.id] })}
        onShowShop={() =>
          showOnly({
            shopFilters: [{ name: asset.booth_shop_name ?? "", url: asset.booth_shop_url }],
          })
        }
        onEdit={draft.startEditing}
        onRelocate={() => {
          setStartAtLocation(true);
          draft.startEditing();
        }}
        onDelete={() => void store.deleteAsset(asset.id).catch(() => undefined)}
        onBrowse={(directory) => void browse(directory)}
        onOpenLink={(url) => void openLink(url)}
        onOpenAsset={openAsset}
        onShowAll={showAll}
      />
    );
  }

  if (store.loadFailure !== null && !store.loading) {
    return <LoadFailure message={store.loadFailure} onRetry={() => void store.loadAll()} />;
  }
  if (!store.librarySettings) {
    return (
      <p role="status" className="absolute bottom-12 left-(--edge) text-title font-medium text-dim">
        讀取素材庫
      </p>
    );
  }
  if (assets.length === 0 && !narrowed && !store.loading) {
    return <EmptyLibrary onAdd={() => store.setAddAssetDialogOpen(true)} />;
  }

  return (
    <AssetWall
      assets={assets}
      filters={active}
      lastId={lastId}
      onOpen={openAsset}
      onChangeFilters={setFilters}
      onClearFilters={() => setFilters({ ...emptyFilters, sortOrder: filters.sortOrder })}
    />
  );
}
