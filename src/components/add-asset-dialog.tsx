import { useState } from "react";

import { useAddAssetForm } from "@/components/add-asset-dialog/use-add-asset-form";
import { BoothFields } from "@/components/asset-form/booth-fields";
import {
  BoothModelSuggestions,
  BoothTagSuggestions,
} from "@/components/asset-form/booth-suggestions";
import { ChoiceField } from "@/components/asset-form/choice-field";
import { FileList } from "@/components/asset-form/file-list";
import { ImportRulesFields, type ImportRules } from "@/components/asset-form/import-rules";
import { LibraryFolderButton } from "@/components/asset-form/library-folder";
import { RelatedLinksEditor } from "@/components/asset-form/related-links-editor";
import { AssetPicture, type PictureShape } from "@/components/library/asset-picture";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { Textarea } from "@/components/ui/textarea";
import { hasSensitiveTags } from "@/lib/sensitive-content";
import { sourceName, targetText } from "@/lib/import-options";
import { openLocation } from "@/lib/outside";
import { useAssetStore } from "@/stores/asset-store";
import type { ManagedImportItemResult, Model, Tag } from "@/types";

type AddAssetForm = ReturnType<typeof useAddAssetForm>;

function ZipContents({ form }: { form: AddAssetForm }) {
  if (!form.isZipPath) return null;
  const contents = form.zipLook?.contents;
  const failure = form.zipLook?.failure;
  if (!contents) {
    const reading = Boolean(form.zipLook) && !failure;
    return (
      <div className="space-y-3">
        <Button
          variant="quiet"
          size="sm"
          disabled={reading}
          onClick={() => void form.loadZipContents()}
        >
          {reading ? "讀取中" : "看 ZIP 裡有什麼"}
        </Button>
        {failure && <Notice tone="danger">讀不到裡面的檔案：{failure}</Notice>}
      </div>
    );
  }

  return (
    <div className="max-h-60 overflow-y-auto rounded-2xl bg-field p-4">
      <FileList
        entries={
          contents.entries ??
          contents.paths.map((path) => ({ path, isDirectory: false, sizeBytes: null }))
        }
        totalCount={contents.fileCount}
      />
    </div>
  );
}

function AddAssetFields({
  form,
  models,
  tags,
  rootPath,
}: {
  form: AddAssetForm;
  models: Model[];
  tags: Tag[];
  rootPath: string | null;
}) {
  const changeRules = (change: Partial<ImportRules>) => {
    if (change.category) form.setCategory(change.category);
    if (change.operation) form.setOperation(change.operation);
    if (change.archiveStrategy) form.setArchiveStrategy(change.archiveStrategy);
    if (change.conflictStrategy) form.setConflictStrategy(change.conflictStrategy);
  };

  return (
    <>
      <div className="space-y-2">
        <FormField label="檔案">
          <Input
            value={form.filePath}
            required
            placeholder="D:/Downloads/素材.zip"
            onChange={(event) => form.setFilePath(event.target.value)}
          />
        </FormField>
        <div className="flex gap-2 pt-1">
          <Button variant="quiet" size="sm" onClick={() => void form.browseFile()}>
            選檔案
          </Button>
          <Button variant="quiet" size="sm" onClick={() => void form.browseFolder()}>
            選資料夾
          </Button>
        </div>
      </div>
      <ImportRulesFields
        rules={form}
        isZip={form.isZipPath}
        preview={form.targetPreview}
        rootPath={rootPath}
        onChange={changeRules}
      />
      <ZipContents form={form} />
      <FormField label="名稱">
        <Input
          value={form.displayName}
          placeholder={sourceName(form.filePath)}
          onChange={(event) => form.setDisplayName(event.target.value)}
        />
      </FormField>
      <BoothFields
        boothUrl={form.boothUrl}
        shopName={form.boothShopName}
        shopUrl={form.boothShopUrl}
        fetching={form.isFetchingProductInfo}
        fetchFailed={form.isProductFetchFailed}
        onBoothUrlChange={form.setBoothUrl}
        onShopNameChange={form.setBoothShopName}
        onShopUrlChange={form.setBoothShopUrl}
        onFetch={() => void form.fetchProductInfo()}
      />
      <ChoiceField
        label="相容模型"
        emptyText="還沒有模型，可以在篩選裡新增"
        choices={models.map((model) => ({
          id: model.id,
          label: model.display_name || model.name,
        }))}
        selectedIds={form.selectedModelIdSet}
        onSelectAll={() => form.setSelectedModelIds(models.map((model) => model.id))}
        onClear={() => form.setSelectedModelIds([])}
        onToggle={form.toggleModel}
      />
      <BoothModelSuggestions
        models={form.suggestedModels}
        onAdd={(model) => void form.addSuggestedModel(model).catch(() => undefined)}
      />
      <ChoiceField
        label="標籤"
        emptyText="還沒有標籤，可以在篩選裡新增"
        choices={tags.map((tag) => ({ id: tag.id, label: tag.name, color: tag.color }))}
        selectedIds={form.selectedTagIdSet}
        onSelectAll={() => form.setSelectedTagIds(tags.map((tag) => tag.id))}
        onClear={() => form.setSelectedTagIds([])}
        onToggle={form.toggleTag}
      />
      <BoothTagSuggestions
        origins={form.suggestedTagOrigins}
        tags={form.suggestedTags}
        onAdd={(tagName) => void form.addSuggestedTag(tagName).catch(() => undefined)}
      />
      <RelatedLinksEditor
        links={form.relatedLinks}
        onAdd={form.addRelatedLink}
        onUpdate={form.updateRelatedLink}
        onRemove={form.removeRelatedLink}
      />
      <FormField label="備註">
        <Textarea
          value={form.note}
          rows={3}
          onChange={(event) => form.setNote(event.target.value)}
        />
      </FormField>
    </>
  );
}

function ProductPicture({ form, tags }: { form: AddAssetForm; tags: Tag[] }) {
  const url = form.thumbnailUrl.trim() || null;
  const [measured, setMeasured] = useState<{ url: string; shape: PictureShape } | null>(null);
  if (!url) return null;

  return (
    <AssetPicture
      key={url}
      name={form.displayName || sourceName(form.filePath)}
      url={url}
      sensitive={hasSensitiveTags(tags.filter((tag) => form.selectedTagIdSet.has(tag.id)))}
      shape={measured?.url === url ? measured.shape : "loading"}
      editing
      onShapeChange={(shape) => setMeasured({ url, shape })}
    />
  );
}

/** Puts one file into the library, with everything that is known about it. */
export function AddAssetDialog() {
  const store = useAssetStore();
  const { models, tags, saving } = store;
  const rootPath = store.librarySettings?.rootPath ?? null;
  const [failure, setFailure] = useState<ManagedImportItemResult | null>(null);
  const [asking, setAsking] = useState(false);
  const form = useAddAssetForm({
    addModel: store.addModel,
    addTag: store.addTag,
    listZipContents: store.listZipContents,
    managedImportBatch: store.managedImportBatch,
    models,
    previewManagedImportTarget: store.previewManagedImportTarget,
    tags,
  });
  const close = () => {
    store.setAddAssetDialogOpen(false);
    setFailure(null);
    form.reset();
  };
  const submit = async () => {
    setFailure(null);
    try {
      const report = await form.submit();
      const result = report?.results[0];
      if (!result) return;
      if (!result.success) {
        setFailure(result);
        // The file is in the library already; trying again only has to record it.
        if (result.finalPath) form.setFilePath(result.finalPath);
        return;
      }
      close();
      if (result.warning) store.setNotice(result.warning);
      if (result.asset && !store.unsavedEdit) store.selectAsset(result.asset.id);
    } catch {
      // The store owns the visible error message.
    }
  };

  const overwriting =
    Boolean(form.targetPreview?.conflict) && form.conflictStrategy === "overwrite";

  return (
    <>
      <Dialog
        open={store.isAddAssetDialogOpen}
        onOpenChange={(open) => {
          if (open) store.setAddAssetDialogOpen(true);
          else if (!saving) close();
        }}
      >
        <DialogContent full>
          {rootPath ? (
            <form
              className="flex min-h-0 flex-1"
              onSubmit={(event) => {
                event.preventDefault();
                if (!form.canSubmit || saving) return;
                if (overwriting) setAsking(true);
                else void submit();
              }}
            >
              <div className="flex w-[clamp(560px,52vw,760px)] shrink-0 flex-col">
                <div className="min-h-0 flex-1 space-y-7 overflow-y-auto pt-9 pr-8 pb-10 pl-(--edge) [scrollbar-gutter:stable]">
                  <DialogTitle>加入素材</DialogTitle>
                  <AddAssetFields form={form} models={models} tags={tags} rootPath={rootPath} />
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-3 pt-4 pr-8 pb-12 pl-(--edge)">
                  {failure && (
                    <Notice tone="danger" className="w-full">
                      {failure.message}
                    </Notice>
                  )}
                  <Button type="submit" disabled={!form.canSubmit || saving}>
                    {saving ? "加入中" : "加入"}
                  </Button>
                  <Button variant="quiet" disabled={saving} onClick={close}>
                    取消
                  </Button>
                  {failure?.finalPath && (
                    <Button
                      variant="quiet"
                      onClick={() => void openLocation(failure.finalPath ?? "")}
                    >
                      開啟位置
                    </Button>
                  )}
                </div>
              </div>
              <div className="relative min-w-0 flex-1">
                <ProductPicture form={form} tags={tags} />
              </div>
            </form>
          ) : (
            <div className="mt-auto px-(--edge) pb-12">
              <DialogTitle className="text-display">素材庫要放在哪裡？</DialogTitle>
              <p className="mt-3 text-title font-medium text-dim">加入的檔案都會放進這個資料夾</p>
              <div className="mt-9">
                <LibraryFolderButton first />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="要蓋掉舊的檔案嗎？"
        description={
          <span className="[overflow-wrap:anywhere]">{targetText(form.targetPreview, rootPath)}</span>
        }
        confirmLabel="蓋掉並加入"
        danger
        onConfirm={() => {
          setAsking(false);
          void submit();
        }}
      />
    </>
  );
}
