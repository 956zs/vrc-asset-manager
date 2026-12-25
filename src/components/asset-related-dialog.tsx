import { useEffect, useMemo, useState } from "react";

import { AssetTile, assetContextData, assetName } from "@/components/library/asset-tile";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { useAssetStore } from "@/stores/asset-store";
import type { Asset } from "@/types";

type RelatedAsset = {
  asset: Asset;
  score: number;
  reasons: string[];
};

type RelatedAssetLookup = {
  sourceModelIds: Set<number>;
  sourceTagIds: Set<number>;
  sourceTokens: Set<string>;
};

const tokenize = (value: string) => {
  const tokens: string[] = [];

  for (const token of value.toLowerCase().split(/[\s_\-()[\]{}.,，。/\\]+/)) {
    const trimmedToken = token.trim();
    if (trimmedToken.length >= 2) {
      tokens.push(trimmedToken);
    }
  }

  return tokens;
};

const buildRelatedAssetLookup = (source: Asset): RelatedAssetLookup => ({
  sourceModelIds: new Set(source.models.map((model) => model.id)),
  sourceTagIds: new Set(source.tags.map((tag) => tag.id)),
  sourceTokens: new Set(tokenize(assetName(source))),
});

const scoreRelatedAsset = (
  asset: Asset,
  lookup: RelatedAssetLookup,
): RelatedAsset | null => {
  const reasons: string[] = [];
  let score = 0;

  for (const model of asset.models) {
    if (lookup.sourceModelIds.has(model.id)) {
      score += 4;
      reasons.push(model.display_name || model.name);
    }
  }

  for (const tag of asset.tags) {
    if (lookup.sourceTagIds.has(tag.id)) {
      score += 3;
      reasons.push(tag.name);
    }
  }

  let tokenReasonCount = 0;
  for (const token of tokenize(assetName(asset))) {
    if (lookup.sourceTokens.has(token)) {
      score += 1;
      if (tokenReasonCount < 2) {
        reasons.push(`「${token}」`);
      }
      tokenReasonCount += 1;
    }
  }

  return score > 0 ? { asset, score, reasons } : null;
};

const buildRelatedAssets = (source: Asset, assets: Asset[]): RelatedAsset[] => {
  const lookup = buildRelatedAssetLookup(source);
  const relatedAssets: RelatedAsset[] = [];

  for (const asset of assets) {
    if (asset.id === source.id) {
      continue;
    }

    const relatedAsset = scoreRelatedAsset(asset, lookup);
    if (relatedAsset) {
      relatedAssets.push(relatedAsset);
    }
  }

  return relatedAssets.sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score;
    }
    return assetName(left.asset).localeCompare(assetName(right.asset));
  });
};

function useRelatedAssets(sourceId: number | null) {
  const getAllAssets = useAssetStore((state) => state.getAllAssets);
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (sourceId === null) return;

    let current = true;
    setAssets(null);
    setFailure(null);
    getAllAssets()
      .then((loaded) => {
        if (current) setAssets(loaded);
      })
      .catch((error) => {
        if (current) setFailure(error instanceof Error ? error.message : String(error));
      });
    return () => {
      current = false;
    };
  }, [getAllAssets, sourceId]);

  return useMemo(() => {
    const source = assets?.find((asset) => asset.id === sourceId) ?? null;
    return {
      failure,
      loading: assets === null && failure === null,
      source,
      related: source && assets ? buildRelatedAssets(source, assets) : [],
    };
  }, [assets, failure, sourceId]);
}

/** Assets that share a model, a tag or a word of the name, closest first. */
export function AssetRelatedDialog() {
  const sourceId = useAssetStore((state) => state.relatedAssetSearchId);
  const close = useAssetStore((state) => state.closeRelatedAssetSearch);
  const selectAsset = useAssetStore((state) => state.selectAsset);
  const leaveEdit = useAssetStore((state) => state.leaveEdit);
  const { failure, loading, source, related } = useRelatedAssets(sourceId);
  const title = loading || failure !== null
    ? "找相關素材"
    : related.length > 0 && source
      ? `和「${assetName(source)}」有關`
      : "沒有相關的素材";

  return (
    <Dialog open={sourceId !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent full>
        <div className="shrink-0 pt-9 pr-[calc(var(--edge)+72px)] pb-8 pl-(--edge)">
          <DialogTitle className="truncate">{title}</DialogTitle>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pb-16">
          {loading && (
            <p role="status" className="px-(--edge) text-dim">
              讀取中
            </p>
          )}
          {failure !== null && (
            <Notice tone="danger" className="px-(--edge)">
              素材庫讀不出來：{failure}
            </Notice>
          )}
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(clamp(208px,19vw,340px),1fr))] gap-y-10">
            {related.map(({ asset, reasons }) => (
              <li key={asset.id} className="min-w-0">
                <button
                  type="button"
                  {...assetContextData(asset)}
                  className="group block w-full text-left focus-visible:-outline-offset-4"
                  onClick={() => {
                    close();
                    leaveEdit(() => selectAsset(asset.id));
                  }}
                >
                  <AssetTile
                    asset={asset}
                    className="transition-[filter] duration-150 group-hover:brightness-115"
                  />
                  <span className="mt-3 block truncate px-4 font-semibold">{assetName(asset)}</span>
                  <span className="block truncate px-4 text-sm text-dim">
                    {reasons.slice(0, 4).join("、")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
