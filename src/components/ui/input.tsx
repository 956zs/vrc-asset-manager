import * as React from "react";

import { cn } from "@/lib/utils";

const fieldClassName =
  "w-full min-w-0 rounded-2xl bg-field px-4 text-sm text-white transition-colors placeholder:text-dim hover:bg-field-hover focus:bg-field-hover focus:outline-2 focus:outline-offset-0 focus:outline-white disabled:cursor-not-allowed disabled:opacity-45";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(fieldClassName, "h-11", className)}
      {...props}
    />
  );
}

export { fieldClassName, Input };
