import { useEffect, useState } from "react";

import { folderNames, sameFolderNames, type FolderNames } from "@/components/settings/utils";
import { LibraryFolderButton } from "@/components/asset-form/library-folder";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { openLocation } from "@/lib/outside";
import { useAssetStore } from "@/stores/asset-store";

const folderFields: { key: keyof FolderNames; label: string }[] = [
  { key: "avatarFolder", label: "素體的資料夾" },
  { key: "accessoryFolder", label: "配件的資料夾" },
  { key: "worldFolder", label: "世界的資料夾" },
];

/** The place of the library, in large type: that is what these settings are about. */
export function LibraryPlace({ assetCount }: { assetCount: number }) {
  const rootPath = useAssetStore((state) => state.librarySettings?.rootPath ?? null);
  const modelCount = useAssetStore((state) => state.models.length);
  const tagCount = useAssetStore((state) => state.tags.length);

  if (!rootPath) {
    return (
      <div>
        <h2 className="text-display font-semibold text-balance">素材庫要放在哪裡？</h2>
        <div className="mt-8">
          <LibraryFolderButton first />
        </div>
      </div>
    );
  }

  return (
    <div>
      <h2
        data-context-path={rootPath}
        className={
          rootPath.length > 26
            ? "text-title font-semibold select-text [overflow-wrap:anywhere]"
            : "text-display font-semibold select-text [overflow-wrap:anywhere]"
        }
      >
        {rootPath}
      </h2>
      <p className="mt-4 text-base text-dim">
        {assetCount} 個素材、{modelCount} 個模型、{tagCount} 個標籤
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button variant="quiet" onClick={() => void openLocation(rootPath)}>
          開啟位置
        </Button>
        <LibraryFolderButton />
      </div>
    </div>
  );
}

export function FolderNamesForm() {
  const settings = useAssetStore((state) => state.librarySettings);
  const saving = useAssetStore((state) => state.saving);
  const updateSettings = useAssetStore((state) => state.updateLibrarySettings);
  const [names, setNames] = useState(() => folderNames(settings));
  const changed = !sameFolderNames(names, folderNames(settings));

  useEffect(() => setNames(folderNames(settings)), [settings]);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!changed || saving) return;
        // The store owns the visible error message.
        updateSettings({ rootPath: settings?.rootPath ?? null, ...names }).catch(() => undefined);
      }}
    >
      <div className="grid gap-5 sm:grid-cols-3">
        {folderFields.map(({ key, label }) => (
          <FormField key={key} label={label}>
            <Input
              value={names[key]}
              onChange={(event) => setNames({ ...names, [key]: event.target.value })}
            />
          </FormField>
        ))}
      </div>
      <p className="mt-3 text-sm text-dim">改了名字或換了資料夾，已經加入的檔案不會跟著搬</p>
      {changed && (
        <div className="mt-6 flex gap-3">
          <Button type="submit" disabled={saving}>
            儲存
          </Button>
          <Button variant="quiet" onClick={() => setNames(folderNames(settings))}>
            復原
          </Button>
        </div>
      )}
    </form>
  );
}
