import { useEffect } from "react";

import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { isTauriRuntime } from "@/lib/tauri-runtime";
import { useAssetStore } from "@/stores/asset-store";

/** Closing the window goes through the same question, but only while there is something to lose. */
function useAskBeforeClosing() {
  const unsaved = useAssetStore((state) => state.unsavedEdit);
  const leaveEdit = useAssetStore((state) => state.leaveEdit);

  useEffect(() => {
    if (!unsaved || !isTauriRuntime()) return;

    let stopped = false;
    let unlisten: (() => void) | undefined;
    import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => {
        const current = getCurrentWindow();
        return current.onCloseRequested((event) => {
          event.preventDefault();
          leaveEdit(() => void current.destroy());
        });
      })
      .then((stop) => {
        if (stopped) stop();
        else unlisten = stop;
      })
      .catch((error) => console.warn("Failed to watch for the window closing", error));

    return () => {
      stopped = true;
      unlisten?.();
    };
  }, [leaveEdit, unsaved]);
}

/** Asks before something else takes the place of an edit that is not saved. */
export function LeaveEditDialog() {
  const waiting = useAssetStore((state) => state.waitingToLeave !== null);
  const answer = useAssetStore((state) => state.answerLeaveEdit);
  useAskBeforeClosing();

  return (
    <ConfirmDialog
      open={waiting}
      onOpenChange={(open) => !open && answer(false)}
      title="不儲存這些修改嗎？"
      description="剛才改的內容會消失。"
      confirmLabel="不儲存"
      cancelLabel="繼續編輯"
      danger
      onConfirm={() => answer(true)}
    />
  );
}
