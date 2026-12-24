import { useEffect, useRef } from "react";

import { AssetTile, assetContextData, assetName } from "@/components/library/asset-tile";
import { assetsAfter } from "@/lib/asset-fit";
import type { Asset } from "@/types";

type AssetStripProps = {
  assets: readonly Asset[];
  currentId: number;
  onOpen: (assetId: number, tile: HTMLElement) => void;
  onShowAll: () => void;
};

/** The other assets, cropped by the right edge of the window, next one first. */
export function AssetStrip({ assets, currentId, onOpen, onShowAll }: AssetStripProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const others = assetsAfter(assets, currentId);

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [currentId]);

  return (
    <nav aria-label="其他素材" className="absolute inset-y-0 right-0 z-10 w-(--strip) bg-black">
      <ul ref={listRef} className="no-scrollbar h-full overflow-y-auto overscroll-contain">
        {others.map((asset) => (
          <li key={asset.id} className="[contain-intrinsic-size:auto_var(--strip)] [content-visibility:auto]">
            <button
              type="button"
              {...assetContextData(asset)}
              aria-label={assetName(asset)}
              title={assetName(asset)}
              className="tile-button block w-full brightness-90 transition-[filter] duration-150 hover:brightness-110 focus-visible:brightness-100"
              onClick={(event) => {
                const tile = event.currentTarget.firstElementChild;
                if (tile instanceof HTMLElement) onOpen(asset.id, tile);
              }}
            >
              <AssetTile asset={asset} />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="absolute bottom-6 left-1/2 h-11 -translate-x-1/2 rounded-full bg-glass px-5 text-sm font-semibold whitespace-nowrap ring-1 ring-line ring-inset transition-colors hover:bg-[#2a2a2d]"
        onClick={onShowAll}
      >
        全部 {assets.length}
      </button>
    </nav>
  );
}
