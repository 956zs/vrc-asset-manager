import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { BoothShopBackfillProgress } from "@/types";

type BoothShopBackfillProgressViewProps = {
  className?: string;
  progress: BoothShopBackfillProgress | null;
  finished?: boolean;
};

/** How far the shop names of older assets have been looked up. */
export function BoothShopBackfillProgressView({
  className,
  progress,
  finished = false,
}: BoothShopBackfillProgressViewProps) {
  const total = progress?.total ?? 0;
  const current = finished ? total : progress?.current ?? 0;
  const preparing = !finished && total === 0;

  return (
    <div role="status" className={cn("grid w-full gap-3 text-sm", className)}>
      <p className="font-semibold">
        {preparing
          ? "正在找還沒有店家的素材"
          : finished
            ? `補齊了 ${progress?.updated ?? 0} 個素材的店家`
            : `正在補齊店家，${current} / ${total}`}
      </p>
      <Progress
        aria-label="補齊店家的進度"
        value={current}
        max={total || 1}
        indeterminate={preparing}
      />
      {Boolean(progress?.skipped || progress?.failed) && (
        <p className="text-dim">
          {[
            progress?.skipped ? `略過 ${progress.skipped}` : null,
            progress?.failed ? `失敗 ${progress.failed}` : null,
          ]
            .filter(Boolean)
            .join("，")}
        </p>
      )}
    </div>
  );
}
