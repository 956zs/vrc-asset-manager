import { getVersion } from "@tauri-apps/api/app";
import { useEffect, useState, type ReactNode } from "react";

import { AppVersion } from "@/components/settings/app-version";
import { Backup } from "@/components/settings/backup";
import { FileCheck } from "@/components/settings/file-check";
import { FolderNamesForm, LibraryPlace } from "@/components/settings/library-settings";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAssetStore } from "@/stores/asset-store";

type SettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenReleaseNotes: () => void;
  onOpenShortcuts: () => void;
  onShowAssets: () => void;
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-12 gap-y-5 lg:grid-cols-[240px_minmax(0,1fr)]">
      <h2 className="text-title font-semibold">{title}</h2>
      <div className="min-w-0 lg:pt-1.5">{children}</div>
    </section>
  );
}

/** Everything about the program itself, on one page. */
export function SettingsDialog({
  open,
  onOpenChange,
  onOpenReleaseNotes,
  onOpenShortcuts,
  onShowAssets,
}: SettingsDialogProps) {
  const assets = useAssetStore((state) => state.assets);
  const getAllAssets = useAssetStore((state) => state.getAllAssets);
  const selectAsset = useAssetStore((state) => state.selectAsset);
  const requestAssetEdit = useAssetStore((state) => state.requestAssetEdit);
  const [version, setVersion] = useState<string | null>(null);
  const [assetCount, setAssetCount] = useState(assets.length);

  useEffect(() => {
    if (!open) return;
    getVersion()
      .then(setVersion)
      .catch(() => setVersion(null));
  }, [open]);

  // The list on screen may be filtered; the count is about the whole library.
  useEffect(() => {
    if (!open) return;
    getAllAssets()
      .then((all) => setAssetCount(all.length))
      .catch(() => setAssetCount(assets.length));
  }, [assets, getAllAssets, open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent full>
        <DialogTitle className="sr-only">設定</DialogTitle>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="max-w-[1180px] space-y-20 px-(--edge) pt-28 max-xl:pr-[calc(var(--edge)+60px)] pb-24">
            <LibraryPlace assetCount={assetCount} />
            <Section title="資料夾">
              <FolderNamesForm />
            </Section>
            <Section title="檔案">
              <FileCheck
                onEditAsset={(assetId) => {
                  onShowAssets();
                  selectAsset(assetId);
                  requestAssetEdit(assetId);
                  onOpenChange(false);
                }}
              />
            </Section>
            <Section title="備份">
              <Backup />
            </Section>
            <Section title="版本">
              <AppVersion version={version} onOpenReleaseNotes={onOpenReleaseNotes} />
            </Section>
            <Section title="鍵盤">
              <Button variant="quiet" onClick={onOpenShortcuts}>
                看所有快捷鍵
              </Button>
            </Section>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
