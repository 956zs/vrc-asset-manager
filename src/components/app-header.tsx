import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { fieldClassName } from "@/components/ui/input";
import { activeFilters } from "@/lib/asset-filters";
import { cn } from "@/lib/utils";
import { useAssetStore } from "@/stores/asset-store";

export type MainView = "assets" | "vcc";

type AppHeaderProps = {
  view: MainView;
  /** The row of other assets takes the right edge of the window. */
  besideStrip: boolean;
  onShowAssets: () => void;
  onShowVcc: () => void;
  onOpenFilters: () => void;
  onOpenSettings: () => void;
};

const navClassName =
  "h-9 rounded-full px-4 text-sm font-semibold text-white/80 transition-colors hover:text-white aria-[current=page]:text-white";

function LibraryTools({ onOpenFilters }: Pick<AppHeaderProps, "onOpenFilters">) {
  const filters = useAssetStore((state) => state.filters);
  const models = useAssetStore((state) => state.models);
  const tags = useAssetStore((state) => state.tags);
  const assets = useAssetStore((state) => state.assets);
  const setSearch = useAssetStore((state) => state.setSearchFilter);
  const selectAsset = useAssetStore((state) => state.selectAsset);
  const setAdding = useAssetStore((state) => state.setAddAssetDialogOpen);
  const loading = useAssetStore((state) => state.loading);
  const searchRef = useRef<HTMLInputElement>(null);
  /** Enter was pressed; the first result opens as soon as the list is there. */
  const [opening, setOpening] = useState(false);
  const filterCount = useMemo(
    () => activeFilters({ ...filters, search: "" }, { models, tags }).length,
    [filters, models, tags],
  );

  useEffect(() => {
    if (!opening || loading) return;
    setOpening(false);
    if (!assets[0]) return;
    searchRef.current?.blur();
    selectAsset(assets[0].id);
  }, [assets, loading, opening, selectAsset]);

  return (
    <>
      {/* As wide as the words of an asset, so that a picture starts beside these and not under them. */}
      <div className="flex w-(--words) min-w-0 shrink gap-3 pr-4">
        <label className="relative block min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-5 size-5 -translate-y-1/2 text-white/80"
          />
          <input
            ref={searchRef}
            type="search"
            data-shortcut="asset-search"
            aria-label="找素材"
            placeholder="找素材"
            autoComplete="off"
            spellCheck={false}
            value={filters.search}
            className={cn(
              fieldClassName,
              "h-11 rounded-full bg-glass pl-13 ring-1 ring-line ring-inset placeholder:text-white/70 hover:bg-[#1c1c1e] focus:bg-[#1c1c1e]",
            )}
            onChange={(event) => {
              setOpening(false);
              setSearch(event.target.value);
              selectAsset(null);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter" && filters.search.trim()) {
                event.preventDefault();
                setOpening(true);
              } else if (event.key === "Escape") {
                event.preventDefault();
                setOpening(false);
                if (filters.search) setSearch("");
                else event.currentTarget.blur();
              }
            }}
          />
        </label>
        <Button variant="glass" onClick={onOpenFilters}>
          篩選
          {filterCount > 0 && (
            <span aria-label={`${filterCount} 個條件`}>{filterCount}</span>
          )}
        </Button>
      </div>
      <Button variant="glass" className="ml-1" onClick={() => setAdding(true)}>
        加入
      </Button>
    </>
  );
}

/** Stands on whatever fills the window. */
export function AppHeader({
  view,
  besideStrip,
  onShowAssets,
  onShowVcc,
  onOpenFilters,
  onOpenSettings,
}: AppHeaderProps) {
  return (
    <header
      className={cn(
        "pointer-events-none absolute top-8 left-(--edge) z-20 flex items-center gap-3 [view-transition-name:app-header] *:pointer-events-auto",
        besideStrip ? "right-[calc(var(--strip)+28px)]" : "right-(--edge)",
      )}
    >
      {view === "assets" && <LibraryTools onOpenFilters={onOpenFilters} />}
      <nav
        aria-label="主選單"
        className="ml-auto flex shrink-0 rounded-full bg-glass p-1 ring-1 ring-line ring-inset"
      >
        <button
          type="button"
          className={navClassName}
          aria-current={view === "assets" ? "page" : undefined}
          onClick={onShowAssets}
        >
          素材庫
        </button>
        <button
          type="button"
          className={navClassName}
          aria-current={view === "vcc" ? "page" : undefined}
          onClick={onShowVcc}
        >
          VCC
        </button>
        <button type="button" className={navClassName} onClick={onOpenSettings}>
          設定
        </button>
      </nav>
    </header>
  );
}
