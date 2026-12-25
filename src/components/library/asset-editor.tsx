import { useEffect, useRef } from "react";

import { BoothFields } from "@/components/asset-form/booth-fields";
import {
  BoothModelSuggestions,
  BoothTagSuggestions,
} from "@/components/asset-form/booth-suggestions";
import { ChoiceField } from "@/components/asset-form/choice-field";
import { RelatedLinksEditor } from "@/components/asset-form/related-links-editor";
import type { useAssetDraft } from "@/components/library/use-asset-draft";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { Textarea } from "@/components/ui/textarea";
import type { Asset, Model, Tag } from "@/types";

export type AssetDraft = ReturnType<typeof useAssetDraft>;

type AssetEditorProps = {
  asset: Asset;
  draft: AssetDraft;
  models: Model[];
  tags: Tag[];
  saving: boolean;
  /** Opened because the file is gone: go to its address at once. */
  startAtLocation: boolean;
  onBrowseFile: () => void;
  onBrowseFolder: () => void;
  onOpenBooth: () => void;
  onOpenShop: () => void;
  onDelete: () => void;
};

export function AssetEditor(props: AssetEditorProps) {
  const { asset, draft, models, tags } = props;
  const nameRef = useRef<HTMLInputElement>(null);
  const locationRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const field = props.startAtLocation ? locationRef.current : nameRef.current;
    field?.focus({ preventScroll: true });
    if (props.startAtLocation) field?.scrollIntoView({ block: "center" });
  }, [props.startAtLocation]);

  return (
    <form
      aria-label="編輯素材"
      className="flex h-full min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (draft.hasChanges && !props.saving) void draft.saveDraft().catch(() => undefined);
      }}
    >
      <div className="min-h-0 flex-1 space-y-7 overflow-y-auto pt-9 pr-8 pb-10 pl-(--edge) [scrollbar-gutter:stable]">
        <FormField label="名稱">
          <Input
            ref={nameRef}
            value={draft.editedDisplayName}
            placeholder={asset.name}
            className="h-16 rounded-[20px] px-5 text-title font-semibold"
            onChange={(event) => draft.setEditedDisplayName(event.target.value)}
          />
        </FormField>
        <BoothFields
          boothUrl={draft.editedBoothUrl}
          shopName={draft.editedBoothShopName}
          shopUrl={draft.editedBoothShopUrl}
          fetching={draft.isFetchingProductInfo}
          fetchFailed={draft.isProductFetchFailed}
          onBoothUrlChange={draft.setEditedBoothUrl}
          onShopNameChange={draft.setEditedBoothShopName}
          onShopUrlChange={draft.setEditedBoothShopUrl}
          onFetch={() => void draft.fetchProductInfo()}
          onOpenBooth={props.onOpenBooth}
          onOpenShop={props.onOpenShop}
        />
        <ChoiceField
          label="相容模型"
          emptyText="還沒有模型，可以在篩選裡新增"
          choices={models.map((model) => ({
            id: model.id,
            label: model.display_name || model.name,
          }))}
          selectedIds={draft.editedModelIdSet}
          onSelectAll={() => draft.setEditedModelIds(models.map((model) => model.id))}
          onClear={() => draft.setEditedModelIds([])}
          onToggle={draft.toggleModel}
        />
        <BoothModelSuggestions
          models={draft.suggestedModels}
          onAdd={(model) => void draft.addSuggestedModel(model)}
        />
        <ChoiceField
          label="標籤"
          emptyText="還沒有標籤，可以在篩選裡新增"
          choices={tags.map((tag) => ({ id: tag.id, label: tag.name, color: tag.color }))}
          selectedIds={draft.editedTagIdSet}
          onSelectAll={() => draft.setEditedTagIds(tags.map((tag) => tag.id))}
          onClear={() => draft.setEditedTagIds([])}
          onToggle={draft.toggleTag}
        />
        <BoothTagSuggestions
          origins={draft.suggestedTagOrigins}
          tags={draft.suggestedTags}
          onAdd={(tagName) => void draft.addSuggestedTag(tagName)}
        />
        <RelatedLinksEditor
          links={draft.editedRelatedLinks}
          onAdd={draft.addRelatedLink}
          onUpdate={draft.updateRelatedLink}
          onRemove={draft.removeRelatedLink}
        />
        <FormField label="備註">
          <Textarea
            value={draft.editedNote}
            rows={4}
            onChange={(event) => draft.setEditedNote(event.target.value)}
          />
        </FormField>
        <div className="space-y-2">
          <FormField label="位置">
            <Input
              ref={locationRef}
              value={draft.editedFilePath}
              onChange={(event) => draft.setEditedFilePath(event.target.value)}
            />
          </FormField>
          {!asset.file_exists && <Notice tone="danger">檔案不在這裡了</Notice>}
          <div className="flex gap-2 pt-1">
            <Button variant="quiet" size="sm" onClick={props.onBrowseFile}>
              選檔案
            </Button>
            <Button variant="quiet" size="sm" onClick={props.onBrowseFolder}>
              選資料夾
            </Button>
          </div>
        </div>
        <ConfirmDialog
          danger
          title={`刪除「${asset.display_name || asset.name}」？`}
          description="素材庫不再記得它。硬碟上的檔案不會被刪除。"
          confirmLabel="刪除"
          onConfirm={props.onDelete}
          trigger={
            <Button variant="danger" size="sm" disabled={props.saving}>
              刪除素材
            </Button>
          }
        />
      </div>
      <div className="flex shrink-0 gap-3 pt-4 pr-8 pb-12 pl-(--edge)">
        <Button type="submit" disabled={!draft.hasChanges || props.saving}>
          {props.saving ? "儲存中" : "儲存"}
        </Button>
        <Button variant="quiet" disabled={props.saving} onClick={draft.cancelEditing}>
          取消
        </Button>
      </div>
    </form>
  );
}
