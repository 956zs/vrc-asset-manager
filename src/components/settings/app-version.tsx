import { useAppUpdate } from "@/components/settings/use-app-update";
import { releaseUrl } from "@/components/settings/utils";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { openLink } from "@/lib/outside";
import { useAssetStore } from "@/stores/asset-store";

type AppVersionProps = {
  version: string | null;
  onOpenReleaseNotes: () => void;
};

export function AppVersion({ version, onOpenReleaseNotes }: AppVersionProps) {
  const { state, percent, checkForUpdate, download, install } = useAppUpdate(version);
  const saving = useAssetStore((store) => store.saving);
  const waiting =
    state.step === "checking" || state.step === "downloading" || state.step === "installing";

  return (
    <div className="space-y-6">
      <p className="text-base">
        {version ?? "讀不到版本"}
        {state.step === "current" && "，已經是最新的"}
      </p>
      {state.step === "available" && (
        <div className="space-y-2">
          <p className="font-semibold">有新版本 {state.update.version}</p>
          {state.update.body && (
            <p className="max-h-60 overflow-y-auto text-sm whitespace-pre-wrap text-dim select-text">
              {state.update.body}
            </p>
          )}
        </div>
      )}
      {state.step === "downloading" && (
        <div role="status" className="max-w-[420px] space-y-3">
          <p className="text-sm">{percent === null ? "下載中" : `下載中，${percent}%`}</p>
          <Progress aria-label="下載進度" value={percent} indeterminate={percent === null} />
        </div>
      )}
      {(state.step === "ready" || state.step === "installing") && (
        <p className="text-base">新版本下載好了</p>
      )}
      {"error" in state && state.error && <Notice tone="danger">{state.error}</Notice>}
      <div className="flex flex-wrap gap-3">
        {state.step === "available" && (
          <Button onClick={() => void download()}>下載</Button>
        )}
        {(state.step === "ready" || state.step === "installing") && (
          <Button disabled={waiting || saving} onClick={() => void install()}>
            {state.step === "installing" ? "安裝中" : "安裝並重新開啟"}
          </Button>
        )}
        {state.step !== "available" && state.step !== "ready" && state.step !== "installing" && (
          <Button variant="quiet" disabled={waiting} onClick={() => void checkForUpdate()}>
            {state.step === "checking" && <Spinner />}
            {state.step === "checking" ? "檢查中" : "檢查更新"}
          </Button>
        )}
        <Button variant="quiet" onClick={onOpenReleaseNotes}>
          這一版改了什麼
        </Button>
        <Button
          variant="quiet"
          data-context-url={releaseUrl}
          onClick={() => void openLink(releaseUrl)}
        >
          GitHub
        </Button>
      </div>
    </div>
  );
}
