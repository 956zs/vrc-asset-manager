import { useEffect, useRef, type KeyboardEvent } from "react";
import { X } from "lucide-react";

import { AssetTile, assetContextData, assetName } from "@/components/library/asset-tile";
import { Button } from "@/components/ui/button";
import type { ActiveFilter } from "@/lib/asset-filters";
import type { Asset, AssetFilters } from "@/types";

type AssetWallProps = {
  assets: readonly Asset[];
  filters: readonly ActiveFilter[];
  /** The asset that was on screen before; its square keeps the focus. */
  lastId: number | null;
  onOpen: (assetId: number, tile: HTMLElement) => void;
  onChangeFilters: (filters: AssetFilters) => void;
  onClearFilters: () => void;
};

const tileSelector = "[data-wall-tile]";

/** The square of an asset on the wall, brought into view. */
export function wallTile(assetId: number) {
  const button = document.querySelector<HTMLElement>(`${tileSelector}[data-context-asset-id="${assetId}"]`);
  button?.scrollIntoView({ block: "center" });
  button?.focus({ preventScroll: true });
  const tile = button?.firstElementChild;
  return tile instanceof HTMLElement ? tile : null;
}

/** Read from the list item: what lies in it is only laid out near the screen. */
const rowTop = (tile: HTMLElement) => (tile.closest("li") ?? tile).getBoundingClientRect().top;

function moveFocus(event: KeyboardEvent<HTMLUListElement>) {
  const steps: Record<string, [across: number, down: number]> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  };
  const step = steps[event.key];
  if (!step || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;

  const tiles = [...event.currentTarget.querySelectorAll<HTMLElement>(tileSelector)];
  const index = tiles.indexOf(document.activeElement as HTMLElement);
  if (index < 0) return;

  const firstTop = rowTop(tiles[0]);
  const secondRow = tiles.findIndex((tile) => rowTop(tile) !== firstTop);
  const columns = secondRow < 0 ? tiles.length : secondRow;
  event.preventDefault();
  tiles[index + step[0] + step[1] * columns]?.focus();
}

function FilterWords({
  count,
  filters,
  onChangeFilters,
  onClearFilters,
}: Pick<AssetWallProps, "filters" | "onChangeFilters" | "onClearFilters"> & { count: number }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-7 gap-y-2 px-(--edge) pb-10">
      <h1 className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-title font-semibold">
        {filters.map((filter) => (
          <span key={filter.key} className="flex max-w-full min-w-0 items-center gap-1.5">
            <span className="min-w-0 truncate">{filter.label}</span>
            <button
              type="button"
              aria-label={`不要篩選${filter.label}`}
              title={`不要篩選${filter.label}`}
              className="grid size-9 shrink-0 place-items-center rounded-full text-dim transition-colors hover:bg-field-hover hover:text-white"
              onClick={() => onChangeFilters(filter.rest)}
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </span>
        ))}
        <span role="status" className="font-medium text-dim">
          {count} 個
        </span>
      </h1>
      {filters.length > 1 && (
        <Button variant="word" onClick={onClearFilters}>
          全部清除
        </Button>
      )}
    </div>
  );
}

/** The whole library, square next to square. */
export function AssetWall({
  assets,
  filters,
  lastId,
  onOpen,
  onChangeFilters,
  onClearFilters,
}: AssetWallProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const filterKey = filters.map((filter) => filter.key + filter.label).join("|");
  const firstFilterKey = useRef(filterKey);

  useEffect(() => {
    if (firstFilterKey.current === filterKey) return;
    firstFilterKey.current = filterKey;
    scrollRef.current?.scrollTo({ top: 0 });
  }, [filterKey]);

  return (
    <div ref={scrollRef} className="absolute inset-0 overflow-y-auto overscroll-contain bg-black pt-32 pb-16">
      {filters.length > 0 && (
        <FilterWords
          count={assets.length}
          filters={filters}
          onChangeFilters={onChangeFilters}
          onClearFilters={onClearFilters}
        />
      )}
      {assets.length === 0 ? (
        <p className="px-(--edge) text-display font-semibold">沒有符合的素材</p>
      ) : (
        <ul
          aria-label="素材"
          className="grid grid-cols-[repeat(auto-fill,minmax(clamp(208px,19vw,340px),1fr))] gap-y-10"
          onKeyDown={moveFocus}
        >
          {assets.map((asset) => (
            <li key={asset.id} className="min-w-0 [contain-intrinsic-size:auto_360px] [content-visibility:auto]">
              <button
                type="button"
                data-wall-tile=""
                {...assetContextData(asset)}
                tabIndex={0}
                aria-current={asset.id === lastId || undefined}
                className="tile-button group block w-full text-left"
                onClick={(event) => {
                  const tile = event.currentTarget.firstElementChild;
                  if (tile instanceof HTMLElement) onOpen(asset.id, tile);
                }}
              >
                <AssetTile
                  asset={asset}
                  className="transition-[filter] duration-150 group-hover:brightness-115"
                />
                <span className="mt-3 block truncate px-4 font-semibold">{assetName(asset)}</span>
                {!asset.file_exists && (
                  <span className="block px-4 text-sm text-danger">檔案遺失</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
