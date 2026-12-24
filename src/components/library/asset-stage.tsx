import { useState } from "react";

import { AssetEditor, type AssetDraft } from "@/components/library/asset-editor";
import { AssetPicture, type PictureShape } from "@/components/library/asset-picture";
import { AssetStrip } from "@/components/library/asset-strip";
import { assetContextData, assetName } from "@/components/library/asset-tile";
import { AssetWords, type AssetWordsActions } from "@/components/library/asset-words";
import type { ModelFit } from "@/lib/asset-fit";
import { hasSensitiveTags } from "@/lib/sensitive-content";
import { cn } from "@/lib/utils";
import type { Asset, Model, Tag } from "@/types";

type AssetStageProps = Omit<AssetWordsActions, "onEdit"> & {
  asset: Asset;
  assets: readonly Asset[];
  fits: readonly ModelFit[];
  draft: AssetDraft;
  models: Model[];
  tags: Tag[];
  saving: boolean;
  startAtLocation: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onBrowse: (directory: boolean) => void;
  onOpenLink: (url: string) => void;
  onOpenAsset: (assetId: number, tile: HTMLElement) => void;
  onShowAll: () => void;
};

/** One asset fills the window: its picture from edge to edge, its words on black beside or under it. */
export function AssetStage(props: AssetStageProps) {
  const { asset, draft } = props;
  const editing = draft.isEditingAsset;
  const url = (editing ? draft.editedThumbnailUrl : asset.thumbnail_url ?? "").trim() || null;
  const pictureKey = `${asset.id}|${url ?? ""}`;
  const [measured, setMeasured] = useState<{ key: string; shape: PictureShape } | null>(null);
  const shape: PictureShape =
    measured?.key === pictureKey ? measured.shape : url ? "loading" : "none";
  const across = !editing && (shape === "wide" || shape === "none");
  const sensitive = hasSensitiveTags(
    editing ? props.tags.filter((tag) => draft.editedTagIdSet.has(tag.id)) : asset.tags,
  );

  return (
    <section
      aria-label={assetName(asset)}
      data-shape={shape}
      className="absolute inset-0 overflow-hidden bg-black"
    >
      <div
        className={cn("absolute inset-y-0 left-0", editing ? "right-0" : "right-(--strip)")}
        {...(editing ? {} : assetContextData(asset))}
      >
        <div className={cn("flex h-full", across && "flex-col")}>
          {!across && (
            <div
              className={cn(
                "shrink-0",
                editing
                  ? "w-[clamp(500px,46vw,680px)]"
                  : "w-[calc(var(--edge)+var(--words))]",
              )}
            />
          )}
          <div
            className={cn(
              "relative min-h-0 min-w-0 flex-1",
              shape === "none" && !editing && "mx-(--edge) mt-28 mb-2",
              shape === "none" && editing && "mt-28 mr-(--edge) mb-12",
            )}
          >
            <AssetPicture
              key={pictureKey}
              name={editing ? draft.editedDisplayName || asset.name : assetName(asset)}
              url={url}
              sensitive={sensitive}
              shape={shape}
              editing={editing}
              onShapeChange={(next) => setMeasured({ key: pictureKey, shape: next })}
            />
          </div>
          {!editing && (
            <div
              className={cn(
                "pointer-events-none flex flex-col justify-end pb-12 [view-transition-name:asset-words]",
                across
                  ? "max-h-[62%] shrink-0 px-(--edge) pt-7"
                  : "absolute top-32 bottom-0 left-(--edge) w-(--words)",
              )}
            >
              <AssetWords
                key={asset.id}
                asset={asset}
                fits={props.fits}
                nameShown={shape === "none"}
                across={across}
                onShowFitting={props.onShowFitting}
                onShowModel={props.onShowModel}
                onShowTag={props.onShowTag}
                onShowShop={props.onShowShop}
                onEdit={props.onEdit}
                onRelocate={props.onRelocate}
              />
            </div>
          )}
        </div>
      </div>
      {editing ? (
        <div className="absolute inset-y-0 left-0 w-[clamp(500px,46vw,680px)]">
          <AssetEditor
            asset={asset}
            draft={draft}
            models={props.models}
            tags={props.tags}
            saving={props.saving}
            startAtLocation={props.startAtLocation}
            onBrowseFile={() => props.onBrowse(false)}
            onBrowseFolder={() => props.onBrowse(true)}
            onOpenBooth={() => props.onOpenLink(draft.editedBoothUrl)}
            onOpenShop={() => props.onOpenLink(draft.editedBoothShopUrl)}
            onDelete={props.onDelete}
          />
        </div>
      ) : (
        <AssetStrip
          assets={props.assets}
          currentId={asset.id}
          onOpen={props.onOpenAsset}
          onShowAll={props.onShowAll}
        />
      )}
    </section>
  );
}
