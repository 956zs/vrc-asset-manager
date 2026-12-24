import { useState, type ReactNode } from "react";

import { assetName } from "@/components/library/asset-tile";
import { useElementSize } from "@/components/library/use-element-size";
import { Button } from "@/components/ui/button";
import type { ModelFit } from "@/lib/asset-fit";
import { NameText } from "@/components/library/name-text";
import { nameSize } from "@/lib/asset-picture";
import { openLink, openLocation } from "@/lib/outside";
import { cn } from "@/lib/utils";
import type { Asset, Tag } from "@/types";

export type AssetWordsActions = {
  onShowFitting: (modelId: number) => void;
  onShowModel: (modelId: number) => void;
  onShowTag: (tag: Tag) => void;
  onShowShop: () => void;
  onEdit: () => void;
  onRelocate: () => void;
};

type AssetWordsProps = AssetWordsActions & {
  asset: Asset;
  fits: readonly ModelFit[];
  /** The name already stands in the place of the picture. */
  nameShown: boolean;
  /** Words lie next to each other when they stand under a wide picture. */
  across: boolean;
};

const shownModels = 3;

function Word({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      className="rounded-md text-left text-white/80 transition-colors hover:text-white"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function ShopName({ asset, onShowShop }: { asset: Asset; onShowShop: () => void }) {
  if (!asset.booth_shop_name) return null;

  const url = asset.booth_shop_url?.trim();
  return (
    <button
      type="button"
      className="mt-1 max-w-full truncate rounded-md text-left text-title font-medium text-dim transition-colors hover:text-white"
      data-context-url={url || undefined}
      onClick={() => (url ? void openLink(url) : onShowShop())}
    >
      {asset.booth_shop_name}
    </button>
  );
}

function FitWords({
  asset,
  fits,
  onShowFitting,
  onShowModel,
}: Pick<AssetWordsProps, "asset" | "fits" | "onShowFitting" | "onShowModel">) {
  const [expanded, setExpanded] = useState(false);

  if (asset.category === "avatar") {
    return fits.map((fit) => (
      <Word key={fit.modelId} onClick={() => onShowFitting(fit.modelId)}>
        {fits.length > 1 ? `${fit.label}的配件` : "能用的配件"}
        <span className="ml-2 font-semibold text-white">{fit.count}</span>
      </Word>
    ));
  }

  const hidden = expanded ? 0 : Math.max(0, asset.models.length - shownModels);
  const models = hidden > 1 ? asset.models.slice(0, shownModels) : asset.models;

  return (
    <>
      {models.map((model) => (
        <Word key={model.id} onClick={() => onShowModel(model.id)}>
          <span className="font-semibold text-white">{model.display_name || model.name}</span>
        </Word>
      ))}
      {hidden > 1 && <Word onClick={() => setExpanded(true)}>還有 {hidden} 個</Word>}
    </>
  );
}

function AssetButtons({
  asset,
  onEdit,
  onRelocate,
}: Pick<AssetWordsProps, "asset" | "onEdit" | "onRelocate">) {
  const boothUrl = asset.booth_url?.trim();

  return (
    <div className="flex flex-wrap gap-3">
      {asset.file_exists ? (
        <Button data-context-path={asset.file_path} onClick={() => void openLocation(asset.file_path)}>
          開啟資料夾
        </Button>
      ) : (
        <Button data-context-path={asset.file_path} onClick={onRelocate}>
          重新指定位置
        </Button>
      )}
      {boothUrl && (
        <Button variant="glass" data-context-url={boothUrl} onClick={() => void openLink(boothUrl)}>
          BOOTH
        </Button>
      )}
      {asset.related_links.map((link) => (
        <Button
          key={link.id}
          variant="glass"
          className="max-w-56"
          title={link.url}
          data-context-url={link.url}
          onClick={() => void openLink(link.url)}
        >
          <span className="truncate">{link.label || link.url}</span>
        </Button>
      ))}
      <Button variant="glass" onClick={onEdit}>
        編輯
      </Button>
    </div>
  );
}

/** Everything about an asset that is not its picture. */
export function AssetWords(props: AssetWordsProps) {
  const { asset, across } = props;
  const [ref, size] = useElementSize<HTMLDivElement>();
  const name = assetName(asset);
  const hasWords =
    asset.tags.length > 0 ||
    (asset.category === "avatar" ? props.fits.length > 0 : asset.models.length > 0);

  return (
    <div
      ref={ref}
      className={cn(
        "pointer-events-auto flex min-h-0 min-w-0 flex-col",
        across && "w-full",
      )}
    >
      {!props.nameShown && size.width > 0 && (
        <h1
          className="shrink-0 font-semibold tracking-[-0.03em] text-balance [overflow-wrap:anywhere]"
          style={{
            fontSize: across ? Math.min(nameSize(name, size.width), 72) : nameSize(name, size.width),
            lineHeight: 1.1,
          }}
        >
          <NameText name={name} />
        </h1>
      )}
      <ShopName asset={asset} onShowShop={props.onShowShop} />
      {hasWords && (
        <div className="mt-6 flex shrink-0 flex-wrap gap-x-7 gap-y-2">
          <FitWords {...props} />
          {asset.tags.map((tag) => (
            <Word key={tag.id} onClick={() => props.onShowTag(tag)}>
              {tag.name}
            </Word>
          ))}
        </div>
      )}
      {asset.note && (
        <p
          tabIndex={0}
          className={cn(
            "mt-5 min-h-12 overflow-y-auto text-sm whitespace-pre-wrap text-white/80 select-text [overflow-wrap:anywhere]",
            across ? "max-h-24 max-w-[64ch]" : "max-h-48",
          )}
        >
          {asset.note}
        </p>
      )}
      {!asset.file_exists && (
        <p
          className="mt-5 shrink-0 text-sm text-danger select-text [overflow-wrap:anywhere]"
          data-context-path={asset.file_path}
        >
          檔案不在 {asset.file_path}
        </p>
      )}
      <div className="mt-7 shrink-0">
        <AssetButtons {...props} />
      </div>
    </div>
  );
}
