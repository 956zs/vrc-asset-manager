import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

type WordToggleProps = Omit<ComponentProps<"button">, "children"> & {
  selected: boolean;
  children: ReactNode;
};

/** A choice among several, shown as a pill: filled when it is on. */
function WordToggle({ selected, className, children, ...props }: WordToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        "inline-flex h-9 min-w-0 max-w-full items-center rounded-full px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45",
        selected ? "bg-white text-black" : "bg-field text-white/80 hover:bg-field-hover",
        className,
      )}
      {...props}
    >
      <span className="truncate">{children}</span>
    </button>
  );
}

export { WordToggle };
