import { useState } from "react";

import { healthText, issueLabel, issueName, toMessage } from "@/components/settings/utils";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Spinner } from "@/components/ui/spinner";
import { openLocation } from "@/lib/outside";
import { invokeTauri } from "@/lib/tauri-runtime";
import type { AssetHealthSummary } from "@/types";

/** Reads every file of the library once and lists the ones that need a look. */
export function FileCheck({ onEditAsset }: { onEditAsset: (assetId: number) => void }) {
  const [summary, setSummary] = useState<AssetHealthSummary | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      setSummary(await invokeTauri<AssetHealthSummary>("scan_asset_health"));
    } catch (reason) {
      setError(toMessage(reason));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      {summary && <p className="text-base">{healthText(summary)}</p>}
      {error && <Notice tone="danger">{error}</Notice>}
      {summary && summary.issues.length > 0 && (
        <ul className="space-y-6">
          {summary.issues.map((issue) => (
            <li
              key={`${issue.assetId}-${issue.status}-${issue.filePath}`}
              className="flex flex-wrap items-start gap-x-6 gap-y-3"
            >
              <div className="min-w-0 flex-1 basis-72 space-y-1">
                <p className="font-semibold [overflow-wrap:anywhere]">{issueName(issue)}</p>
                <Notice tone="warning">
                  {issueLabel(issue.status)}
                  {issue.message && `：${issue.message}`}
                </Notice>
                <p
                  data-context-path={issue.filePath}
                  className="text-sm text-dim select-text [overflow-wrap:anywhere]"
                >
                  {issue.filePath}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button variant="quiet" size="sm" onClick={() => void openLocation(issue.filePath)}>
                  開啟位置
                </Button>
                <Button variant="quiet" size="sm" onClick={() => onEditAsset(issue.assetId)}>
                  編輯
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Button variant="quiet" disabled={running} onClick={() => void run()}>
        {running && <Spinner />}
        {running ? "檢查中" : summary ? "再檢查一次" : "檢查所有檔案"}
      </Button>
    </div>
  );
}
