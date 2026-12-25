import { isMovedWithoutRecord, reportTitle } from "@/components/batch-import/drafts";
import { Button } from "@/components/ui/button";
import { DialogTitle } from "@/components/ui/dialog";
import { Notice } from "@/components/ui/notice";
import { sourceName } from "@/lib/import-options";
import { openLocation } from "@/lib/outside";
import type { ManagedImportBatchReport, ManagedImportItemResult } from "@/types";

const stageText = {
  preflight: "檔案沒有動過",
  fileOperation: "搬檔案的時候出錯",
  dbRecord: "寫進素材庫的時候出錯",
} as const;

function failureText(result: ManagedImportItemResult) {
  const stage = result.failureStage && stageText[result.failureStage];
  return [result.message, stage].filter(Boolean).join("。");
}

function ReportRow({ result }: { result: ManagedImportItemResult }) {
  const halfDone = isMovedWithoutRecord(result);

  return (
    <li className="flex items-start gap-6">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold [overflow-wrap:anywhere]">{sourceName(result.sourcePath)}</p>
        {!result.success && (
          <Notice tone={halfDone ? "warning" : "danger"}>{failureText(result)}</Notice>
        )}
        {result.warning && <Notice tone="warning">{result.warning}</Notice>}
        {halfDone && (
          <p className="text-sm text-dim">
            檔案已經在素材庫的資料夾裡，但是還沒有素材資料。把它拖進來再加入一次就好。
          </p>
        )}
        <p className="text-sm text-dim select-text [overflow-wrap:anywhere]">
          {result.finalPath ?? result.sourcePath}
        </p>
      </div>
      {result.finalPath && (
        <Button
          variant="quiet"
          size="sm"
          onClick={() => void openLocation(result.finalPath ?? "")}
        >
          開啟位置
        </Button>
      )}
    </li>
  );
}

type ImportReportProps = {
  report: ManagedImportBatchReport;
  onClose: () => void;
};

/** What became of every file; the ones that went wrong come first. */
export function ImportReport({ report, onClose }: ImportReportProps) {
  const results = [
    ...report.results.filter((result) => !result.success),
    ...report.results.filter((result) => result.success),
  ];

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-(--edge) pt-9 pb-10">
        <DialogTitle className="max-w-[20ch] text-display">{reportTitle(results)}</DialogTitle>
        <ul className="mt-12 max-w-[920px] space-y-8">
          {results.map((result) => (
            <ReportRow key={result.sourcePath} result={result} />
          ))}
        </ul>
      </div>
      <div className="shrink-0 px-(--edge) pt-4 pb-12">
        <Button onClick={onClose}>完成</Button>
      </div>
    </>
  );
}
