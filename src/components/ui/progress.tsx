import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

type ProgressProps = HTMLAttributes<HTMLDivElement> & {
  value?: number | null;
  max?: number;
  indeterminate?: boolean;
};

function Progress({
  className,
  value = 0,
  max = 100,
  indeterminate = false,
  ...props
}: ProgressProps) {
  const safeMax = max > 0 ? max : 100;
  const percentage = Math.min(100, Math.max(0, ((value ?? 0) / safeMax) * 100));

  return (
    <div
      data-slot="progress"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={indeterminate ? undefined : Math.round((percentage * safeMax) / 100)}
      aria-busy={indeterminate || undefined}
      className={cn("h-1 overflow-hidden rounded-full bg-field", className)}
      {...props}
    >
      <div
        className={cn(
          "h-full rounded-full bg-white transition-[width] duration-300 ease-out",
          indeterminate && "progress-indeterminate w-2/5",
        )}
        style={indeterminate ? undefined : { width: `${percentage}%` }}
      />
    </div>
  );
}

export { Progress };
