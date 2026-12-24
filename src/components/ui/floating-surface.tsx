import * as React from "react";

import { cn } from "@/lib/utils";

const FloatingSurface = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      "rounded-[20px] bg-[#1d1d1f] p-2 text-white shadow-[0_24px_60px_rgb(0_0_0/0.6)] outline-none",
      className,
    )}
    {...props}
  />
));

FloatingSurface.displayName = "FloatingSurface";

export { FloatingSurface };
