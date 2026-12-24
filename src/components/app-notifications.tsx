import { useEffect } from "react";
import { Toaster, toast } from "sonner";

import { BoothShopBackfillProgressView } from "@/components/booth-shop-backfill-progress";
import { useAssetStore } from "@/stores/asset-store";

const noticeId = "asset-store-notice";
const errorId = "asset-store-error";

/** Says what the store has done, where the screen itself does not show it. */
export function AppNotifications() {
  const error = useAssetStore((state) => state.error);
  const notice = useAssetStore((state) => state.notice);
  const backfilling = useAssetStore((state) => state.boothShopBackfilling);
  const progress = useAssetStore((state) => state.boothShopBackfillProgress);
  const clearError = useAssetStore((state) => state.clearError);
  const clearNotice = useAssetStore((state) => state.clearNotice);

  useEffect(() => {
    if (!error) return;
    toast.error("沒有成功", {
      description: error,
      id: errorId,
      duration: 8000,
      onDismiss: clearError,
      onAutoClose: clearError,
    });
  }, [clearError, error]);

  useEffect(() => {
    if (backfilling) {
      toast(<BoothShopBackfillProgressView progress={progress} />, {
        id: noticeId,
        duration: Infinity,
      });
      return;
    }
    if (!notice) {
      toast.dismiss(noticeId);
      return;
    }

    const ending = { id: noticeId, duration: 6000, onDismiss: clearNotice, onAutoClose: clearNotice };
    if (progress && progress.total > 0) {
      toast(<BoothShopBackfillProgressView progress={progress} finished />, ending);
    } else {
      toast(notice, ending);
    }
  }, [backfilling, clearNotice, notice, progress]);

  return (
    <Toaster
      theme="dark"
      position="bottom-right"
      closeButton
      offset={{ bottom: 48, right: "var(--edge)" }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "relative flex w-[380px] items-start gap-3 rounded-[20px] bg-[#1d1d1f] py-4 pr-12 pl-5 text-sm font-semibold text-white shadow-[0_24px_60px_rgb(0_0_0/0.6)] [overflow-wrap:anywhere]",
          content: "min-w-0 flex-1",
          description: "mt-1 font-medium text-dim",
          icon: "hidden",
          closeButton:
            "absolute top-3 right-3 grid size-8 place-items-center rounded-full text-dim hover:bg-field hover:text-white [&_svg]:size-4",
        },
      }}
    />
  );
}
