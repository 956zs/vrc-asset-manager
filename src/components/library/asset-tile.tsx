import { useState } from "react";

import { NameText } from "@/components/library/name-text";
import { tileNameSize } from "@/lib/asset-picture";
import { hasSensitiveAssetTags } from "@/lib/sensitive-content";
import { cn } from "@/lib/utils";
import type { Asset } from "@/types";

export const assetName = (asset: Pick<Asset, "name" | "display_name">) =>
  asset.display_name || asset.name;

/** What the right-click menu reads from an element that stands for an asset. */
export const assetContextData = (asset: Asset) => ({
  "data-context-asset-id": asset.id,
  "data-context-asset-name": assetName(asset),
  "data-context-path": asset.file_path,
  "data-context-url": asset.booth_url || undefined,
});

/**
 * The name set as large as its square allows, where there is no picture. The browser works the size
 * out for the squares in view; measuring every one of a long list stops the window for seconds.
 */
function NameTile({ name }: { name: string }) {
  return (
    <span className="absolute inset-0 flex items-end overflow-hidden bg-[#0c0c0d] px-4 pb-3.5 [container-type:size]">
      <span
        className="line-clamp-4 font-semibold tracking-[-0.03em] [overflow-wrap:anywhere]"
        style={{ fontSize: tileNameSize(name), lineHeight: 1.08 }}
      >
        <NameText name={name} />
      </span>
    </span>
  );
}

type AssetTileProps = {
  asset: Asset;
  className?: string;
};

/** The square of an asset: its picture edge to edge, or its name. */
export function AssetTile({ asset, className }: AssetTileProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = asset.thumbnail_url;
  const sensitive = hasSensitiveAssetTags(asset);

  return (
    <span
      className={cn("relative block aspect-square overflow-hidden bg-[#0c0c0d]", className)}
      data-tile-picture={url && failedUrl !== url ? "" : undefined}
      data-sensitive-preview={sensitive && url ? "" : undefined}
    >
      {url && failedUrl !== url ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          className={cn(
            "absolute inset-0 size-full object-cover",
            sensitive && "sensitive-thumbnail-media",
          )}
          onError={() => setFailedUrl(url)}
        />
      ) : (
        <NameTile name={assetName(asset)} />
      )}
    </span>
  );
}
