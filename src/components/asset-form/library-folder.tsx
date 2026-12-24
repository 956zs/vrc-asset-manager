import { open as openDialog } from "@tauri-apps/plugin-dialog";

import { Button } from "@/components/ui/button";
import { useAssetStore } from "@/stores/asset-store";

/** Where the library keeps its files. Everything else waits until that is known. */
export function LibraryFolderButton({ first = false }: { first?: boolean }) {
  const saving = useAssetStore((state) => state.saving);
  const configure = useAssetStore((state) => state.configureLibraryRoot);

  const choose = async () => {
    const selected = await openDialog({
      title: "選擇素材庫的資料夾",
      multiple: false,
      directory: true,
    });
    if (typeof selected === "string") {
      // The store owns the visible error message.
      await configure(selected).catch(() => undefined);
    }
  };

  return (
    <Button
      variant={first ? "default" : "quiet"}
      disabled={saving}
      onClick={() => void choose()}
    >
      {first ? "選資料夾" : "換資料夾"}
    </Button>
  );
}
