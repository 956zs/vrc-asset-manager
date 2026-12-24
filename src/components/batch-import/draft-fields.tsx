import { isSupported, sourceKind, type BatchDraft } from "@/components/batch-import/drafts";
import type { BatchImport } from "@/components/batch-import/use-batch-import";
import { BoothFields } from "@/components/asset-form/booth-fields";
import {
  BoothModelSuggestions,
  BoothTagSuggestions,
} from "@/components/asset-form/booth-suggestions";
import { ChoiceField } from "@/components/asset-form/choice-field";
import { ImportRulesFields } from "@/components/asset-form/import-rules";
import { RelatedLinksEditor } from "@/components/asset-form/related-links-editor";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { Textarea } from "@/components/ui/textarea";
import { addEmptyRelatedLink, removeRelatedLink, updateRelatedLink } from "@/lib/asset-links";
import { toggleId } from "@/lib/id-list";
import { sourceName } from "@/lib/import-options";

type DraftFieldsProps = {
  batch: BatchImport;
  draft: BatchDraft;
};

/** Everything that can be said about one dropped file before it is added. */
export function DraftFields({ batch, draft }: DraftFieldsProps) {
  const { models, tags } = batch;
  const path = draft.sourcePath;
  const kind = sourceKind(draft);
  const change = (patch: Partial<BatchDraft>) => batch.change(path, patch);

  if (!isSupported(draft)) {
    return (
      <div className="space-y-2">
        <Notice tone="danger">{draft.sourceInfo?.message ?? "這個檔案不能加入素材庫"}</Notice>
        <p className="text-sm text-dim select-text [overflow-wrap:anywhere]">{path}</p>
      </div>
    );
  }

  return (
    <>
      <ImportRulesFields
        rules={draft}
        isZip={kind === "zip"}
        preview={batch.previews[path]}
        rootPath={batch.rootPath}
        onChange={change}
      />
      {(batch.drafts.length > 1 || kind !== "unityPackage") && (
        <div className="flex flex-wrap gap-2">
          {batch.drafts.length > 1 && (
            <Button variant="quiet" size="sm" onClick={batch.applyToAll}>
              全部都這樣放
            </Button>
          )}
          {kind !== "unityPackage" && (
            <Button variant="quiet" size="sm" onClick={() => void batch.showContents(path)}>
              看裡面有什麼
            </Button>
          )}
        </div>
      )}
      <FormField label="名稱">
        <Input
          value={draft.displayName}
          placeholder={sourceName(path)}
          onChange={(event) => change({ displayName: event.target.value })}
        />
      </FormField>
      <div className="space-y-3">
        <BoothFields
          boothUrl={draft.boothUrl}
          shopName={draft.boothShopName}
          shopUrl={draft.boothShopUrl}
          fetching={draft.boothFetch === "loading"}
          onBoothUrlChange={(boothUrl) => change({ boothUrl, boothFetch: "idle" })}
          onShopNameChange={(boothShopName) => change({ boothShopName })}
          onShopUrlChange={(boothShopUrl) => change({ boothShopUrl })}
          onFetch={() => void batch.fetchBooth(draft)}
        />
        {draft.boothFetch === "failed" && (
          <Notice tone="danger">抓不到這個商品的資訊，請檢查連結再試一次</Notice>
        )}
      </div>
      <ChoiceField
        label="相容模型"
        emptyText="還沒有模型，可以在篩選裡新增"
        choices={models.map((model) => ({ id: model.id, label: model.display_name || model.name }))}
        selectedIds={new Set(draft.modelIds)}
        onSelectAll={() => change({ modelIds: models.map((model) => model.id) })}
        onClear={() => change({ modelIds: [] })}
        onToggle={(id) => change({ modelIds: toggleId(draft.modelIds, id) })}
      />
      <BoothModelSuggestions
        models={draft.suggestedModels}
        onAdd={(model) => void batch.addSuggestedModel(path, model).catch(() => undefined)}
      />
      <ChoiceField
        label="標籤"
        emptyText="還沒有標籤，可以在篩選裡新增"
        choices={tags.map((tag) => ({ id: tag.id, label: tag.name, color: tag.color }))}
        selectedIds={new Set(draft.tagIds)}
        onSelectAll={() => change({ tagIds: tags.map((tag) => tag.id) })}
        onClear={() => change({ tagIds: [] })}
        onToggle={(id) => change({ tagIds: toggleId(draft.tagIds, id) })}
      />
      <BoothTagSuggestions
        origins={draft.suggestedTagOrigins}
        tags={draft.suggestedTags}
        onAdd={(tagName) => void batch.addSuggestedTag(path, tagName).catch(() => undefined)}
      />
      <RelatedLinksEditor
        links={draft.relatedLinks}
        onAdd={() => change({ relatedLinks: addEmptyRelatedLink(draft.relatedLinks) })}
        onUpdate={(index, field, value) =>
          change({ relatedLinks: updateRelatedLink({ links: draft.relatedLinks, index, field, value }) })
        }
        onRemove={(index) => change({ relatedLinks: removeRelatedLink(draft.relatedLinks, index) })}
      />
      <FormField label="備註">
        <Textarea
          value={draft.note}
          rows={3}
          onChange={(event) => change({ note: event.target.value })}
        />
      </FormField>
    </>
  );
}
