import * as React from "react";

import { cn } from "@/lib/utils";

type ButtonVariant = "default" | "glass" | "quiet" | "word" | "danger";
type ButtonSize = "default" | "sm" | "icon";

const baseButtonClassName =
  "inline-flex min-w-0 shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0";

const buttonVariantClassNames: Record<ButtonVariant, string> = {
  /** The one main action of a view. */
  default: "bg-white text-black hover:bg-white/85",
  /** Stands on a picture. */
  glass: "bg-glass text-white ring-1 ring-inset ring-line hover:bg-[#2a2a2d]",
  /** Stands on black or on a dialog. */
  quiet: "bg-field text-white hover:bg-field-hover",
  word: "rounded-md text-dim hover:text-white",
  danger: "bg-field text-danger hover:bg-danger hover:text-black",
};

const buttonSizeClassNames: Record<ButtonSize, string> = {
  default: "h-11 px-6 text-sm",
  sm: "h-9 px-4 text-sm",
  icon: "size-11",
};

function buttonVariants({
  className,
  size = "default",
  variant = "default",
}: {
  className?: string;
  size?: ButtonSize | null;
  variant?: ButtonVariant | null;
} = {}) {
  return cn(
    baseButtonClassName,
    buttonSizeClassNames[size ?? "default"],
    variant === "word" && "h-9 px-0",
    buttonVariantClassNames[variant ?? "default"],
    className,
  );
}

function Button({
  className,
  variant,
  size,
  type = "button",
  ...props
}: React.ComponentProps<"button"> & {
  size?: ButtonSize | null;
  variant?: ButtonVariant | null;
}) {
  return (
    <button
      type={type}
      data-slot="button"
      className={buttonVariants({ variant, size, className })}
      {...props}
    />
  );
}

export { Button, buttonVariants };
