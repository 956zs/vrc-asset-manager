import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { useState } from "react";

import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useAssetStore } from "@/stores/asset-store";

const filters = [{ name: "JSON 存檔", extensions: ["json"] }];

/** Everything the library knows, as one file. The store owns the visible error messages. */
export function Backup() {
  const saving = useAssetStore((state) => state.saving);
  const exportSave = useAssetStore((state) => state.exportSave);
  const importSave = useAssetStore((state) => state.importSave);
  const [importPath, setImportPath] = useState<string | null>(null);

  const exportTo = async () => {
    const selected = await saveDialog({
      title: "匯出存檔",
      defaultPath: "vrc-asset-manager-save.json",
      filters,
    });
    if (typeof selected === "string") await exportSave(selected).catch(() => undefined);
  };
  const chooseImport = async () => {
    const selected = await openDialog({
      title: "匯入存檔",
      multiple: false,
      directory: false,
      filters,
    });
    if (typeof selected === "string") setImportPath(selected);
  };

  return (
    <div className="flex flex-wrap gap-3">
      <Button variant="quiet" disabled={saving} onClick={() => void exportTo()}>
        匯出存檔
      </Button>
      <Button variant="quiet" disabled={saving} onClick={() => void chooseImport()}>
        匯入存檔
      </Button>
      <ConfirmDialog
        open={importPath !== null}
        onOpenChange={(open) => !open && setImportPath(null)}
        title="用這個存檔取代現在的資料嗎？"
        description="素材、模型、標籤、VCC 專案和套件來源都會換成存檔裡的。素材的檔案不會被刪除，VCC 自己的設定也不會變。"
        confirmLabel={saving ? "匯入中" : "取代"}
        danger
        keepOpen
        onConfirm={async () => {
          if (!importPath || saving) return;
          await importSave(importPath)
            .then(() => setImportPath(null))
            .catch(() => undefined);
        }}
      />
    </div>
  );
}
