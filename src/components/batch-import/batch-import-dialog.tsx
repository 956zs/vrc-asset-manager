import { useState } from "react";

import { DraftFields } from "@/components/batch-import/draft-fields";
import { DraftList } from "@/components/batch-import/draft-list";
import { draftName, isSupported, type BatchDraft } from "@/components/batch-import/drafts";
import { ImportReport } from "@/components/batch-import/import-report";
import { useBatchImport, type BatchImport } from "@/components/batch-import/use-batch-import";
import { FileList } from "@/components/asset-form/file-list";
import { LibraryFolderButton } from "@/components/asset-form/library-folder";
import { AssetPicture, type PictureShape } from "@/components/library/asset-picture";
import { NameText } from "@/components/library/name-text";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { targetText } from "@/lib/import-options";
import { openLocation } from "@/lib/outside";
import { hasSensitiveTags } from "@/lib/sensitive-content";
import { cn } from "@/lib/utils";
import { useAssetStore } from "@/stores/asset-store";
import type { ManagedImportBatchReport } from "@/types";

function DraftPicture({ batch, draft }: { batch: BatchImport; draft: BatchDraft }) {
  const url = draft.thumbnailUrl.trim();
  const [measured, setMeasured] = useState<{ url: string; shape: PictureShape } | null>(null);
  if (!url) return null;

  return (
    <AssetPicture
      key={url}
      name={draftName(draft)}
      url={url}
      sensitive={hasSensitiveTags(batch.tags.filter((tag) => draft.tagIds.includes(tag.id)))}
      shape={measured?.url === url ? measured.shape : "loading"}
      editing
      onShapeChange={(shape) => setMeasured({ url, shape })}
    />
  );
}

function ContentsDialog({ batch }: { batch: BatchImport }) {
  const draft = batch.drafts.find((candidate) => candidate.sourcePath === batch.contentsPath);
  const contents = draft && batch.contents[draft.sourcePath];

  return (
    <Dialog open={Boolean(draft)} onOpenChange={(open) => !open && batch.hideContents()}>
      {draft && (
        <DialogContent className="max-w-[680px]">
          <DialogHeader>
            <DialogTitle className="line-clamp-2 [overflow-wrap:anywhere]">
              {draftName(draft)}
            </DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-6">
            <Button
              variant="quiet"
              size="sm"
              onClick={() => void openLocation(draft.sourcePath)}
            >
              開啟位置
            </Button>
            {contents ? (
              <FileList
                entries={
                  contents.entries ??
                  contents.paths.map((path) => ({ path, isDirectory: false, sizeBytes: null }))
                }
                totalCount={contents.fileCount}
                truncated={contents.truncated}
              />
            ) : batch.contentsFailure ? (
              <Notice tone="danger">讀不到裡面的檔案：{batch.contentsFailure}</Notice>
            ) : (
              <p role="status" className="text-sm text-dim">
                讀取中
              </p>
            )}
          </DialogBody>
        </DialogContent>
      )}
    </Dialog>
  );
}

function DraftActions({
  batch,
  draft,
  onAdd,
  onRemove,
}: {
  batch: BatchImport;
  draft: BatchDraft;
  onAdd: () => void;
  onRemove: () => void;
}) {
  const everythingConfirmed = batch.readyCount > 0 && batch.waiting === 0;

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-3 pt-4 pr-8 pb-12">
      {everythingConfirmed ? (
        <Button
          disabled={batch.saving || batch.looking || batch.chosenCount === 0}
          onClick={onAdd}
        >
          {batch.saving ? "加入中" : `加入 ${batch.chosenCount} 個素材`}
        </Button>
      ) : isSupported(draft) && !draft.confirmed ? (
        <Button onClick={batch.confirm}>確認</Button>
      ) : (
        <Button disabled={batch.waiting === 0} onClick={batch.showNextUnconfirmed}>
          下一個
        </Button>
      )}
      {draft.confirmed && (
        <Button
          variant="quiet"
          disabled={batch.saving}
          onClick={() => batch.change(draft.sourcePath, { confirmed: false })}
        >
          取消確認
        </Button>
      )}
      <Button variant="quiet" disabled={batch.saving} onClick={onRemove}>
        不加入這個
      </Button>
    </div>
  );
}

type BatchImportDialogProps = {
  open: boolean;
  paths: readonly string[];
  /** What became of the last files; `paths` are the ones that still wait. */
  report: ManagedImportBatchReport | null;
  onReport: (report: ManagedImportBatchReport | null, added?: readonly string[]) => void;
  onOpenChange: (open: boolean) => void;
  onRemovePath: (path: string) => void;
};

/** Dropped files, looked at one after the other and then added together. */
export function BatchImportDialog({
  open,
  paths,
  report,
  onReport,
  onOpenChange,
  onRemovePath,
}: BatchImportDialogProps) {
  const batch = useBatchImport({ open, paths });
  const selectAsset = useAssetStore((state) => state.selectAsset);
  const unsavedEdit = useAssetStore((state) => state.unsavedEdit);
  const [asking, setAsking] = useState<"close" | "overwrite" | null>(null);
  const draft = batch.current;
  const hasPicture = Boolean(draft?.thumbnailUrl.trim());

  const close = () => {
    const firstAdded = report?.results.find((result) => result.asset)?.asset;
    setAsking(null);
    onOpenChange(false);
    onReport(null);
    if (firstAdded && !unsavedEdit) selectAsset(firstAdded.id);
  };
  const closeReport = () => (paths.length > 0 ? onReport(null) : close());
  const requestClose = () => {
    if (batch.saving) return;
    if (report) closeReport();
    else if (batch.drafts.length === 0) close();
    else setAsking("close");
  };
  // The store owns the visible error message.
  const add = () =>
    void batch.submit().then(
      (result) => onReport(result, paths),
      () => undefined,
    );
  const remove = (path: string) => {
    onRemovePath(path);
    if (batch.drafts.length === 1) onOpenChange(false);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : requestClose())}>
        <DialogContent full>
          {report ? (
            <ImportReport report={report} onClose={closeReport} />
          ) : !batch.rootPath ? (
            <div className="mt-auto px-(--edge) pb-12">
              <DialogTitle className="text-display">素材庫要放在哪裡？</DialogTitle>
              <p className="mt-3 text-title font-medium text-dim">
                加入的檔案都會放進這個資料夾
              </p>
              <div className="mt-9">
                <LibraryFolderButton first />
              </div>
            </div>
          ) : (
            draft && (
              <div className="flex min-h-0 flex-1">
                {batch.drafts.length > 1 && (
                  <nav
                    aria-label="拖進來的檔案"
                    className="w-[clamp(230px,24vw,340px)] shrink-0 overflow-y-auto pt-9 pb-12 pl-[calc(var(--edge)-16px)]"
                  >
                    <DraftList
                      drafts={batch.drafts}
                      current={draft}
                      previews={batch.previews}
                      shared={batch.shared}
                      onSelect={batch.select}
                    />
                  </nav>
                )}
                <div
                  className={cn(
                    "flex min-w-0 flex-1 flex-col",
                    batch.drafts.length > 1 ? "pl-10" : "pl-(--edge)",
                    hasPicture ? "min-[1100px]:max-w-[calc(38vw+60px)]" : "max-w-[760px]",
                  )}
                >
                  <div
                    key={draft.sourcePath}
                    className="-ml-2 min-h-0 flex-1 space-y-7 overflow-y-auto pt-9 pr-8 pb-10 pl-2 [scrollbar-gutter:stable]"
                  >
                    <DialogTitle className="line-clamp-3 pr-16 [overflow-wrap:anywhere]">
                      <NameText name={draftName(draft)} />
                    </DialogTitle>
                    <DraftFields batch={batch} draft={draft} />
                  </div>
                  <DraftActions
                    batch={batch}
                    draft={draft}
                    onAdd={() => (batch.overwriting.length > 0 ? setAsking("overwrite") : add())}
                    onRemove={() => remove(draft.sourcePath)}
                  />
                </div>
                {hasPicture && (
                  <div className="relative hidden min-w-0 flex-1 min-[1100px]:block">
                    <DraftPicture batch={batch} draft={draft} />
                  </div>
                )}
              </div>
            )
          )}
        </DialogContent>
      </Dialog>
      <ContentsDialog batch={batch} />
      <ConfirmDialog
        open={asking === "close"}
        onOpenChange={(next) => !next && setAsking(null)}
        title="不加入這些素材了嗎？"
        description="填好的資料會消失。你的檔案不會動。"
        confirmLabel="不加入"
        cancelLabel="繼續編輯"
        onConfirm={close}
      />
      <ConfirmDialog
        open={asking === "overwrite"}
        onOpenChange={(next) => !next && setAsking(null)}
        title={`要蓋掉 ${batch.overwriting.length} 個舊的檔案嗎？`}
        description={
          <ul className="max-h-48 space-y-1 overflow-y-auto">
            {batch.overwriting.map((item) => (
              <li key={item.sourcePath} className="[overflow-wrap:anywhere]">
                {targetText(batch.previews[item.sourcePath], batch.rootPath)}
              </li>
            ))}
          </ul>
        }
        confirmLabel="蓋掉並加入"
        danger
        onConfirm={() => {
          setAsking(null);
          add();
        }}
      />
    </>
  );
}
