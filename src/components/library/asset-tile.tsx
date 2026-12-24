import { useState } from "react";

import { NameText } from "@/components/library/name-text";
import { useElementSize } from "@/components/library/use-element-size";
import { posterNameSize } from "@/lib/asset-picture";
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

/** The name set as large as its square allows, where there is no picture. */
function NameTile({ name }: { name: string }) {
  const [ref, size] = useElementSize<HTMLSpanElement>();
  const inner = { width: size.width - 32, height: size.height - 28 };

  return (
    <span
      ref={ref}
      className="absolute inset-0 flex items-end overflow-hidden bg-[#0c0c0d] px-4 pb-3.5"
    >
      <span
        className="line-clamp-4 font-semibold tracking-[-0.03em] [overflow-wrap:anywhere]"
        style={{ fontSize: Math.min(posterNameSize(name, inner), 96), lineHeight: 1.08 }}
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
