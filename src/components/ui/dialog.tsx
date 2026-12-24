import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function Dialog(props: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

const surfaceClassName =
  "fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100vh-3rem)] w-full max-w-[calc(100%-3rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[28px] bg-surface text-white outline-none";
const overlayClassName = "fixed inset-0 z-50 bg-black/70";

/** The context menu lies outside the dialog it was opened on, but belongs to it. */
const contextMenuSelector = "[data-context-menu]";

function keepOpenForMenuPress(event: CustomEvent<{ originalEvent: Event }>) {
  const { target } = event.detail.originalEvent;
  if (target instanceof Element && target.closest(contextMenuSelector)) event.preventDefault();
}

function keepOpenForMenuEscape(event: KeyboardEvent) {
  if (document.querySelector(contextMenuSelector)) event.preventDefault();
}

/** A window over the current view, or with `full` a view of its own on black. */
function DialogContent({
  className,
  children,
  full = false,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  full?: boolean;
  showCloseButton?: boolean;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay data-slot="dialog-overlay" className={overlayClassName} />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        aria-describedby={undefined}
        onInteractOutside={keepOpenForMenuPress}
        onEscapeKeyDown={keepOpenForMenuEscape}
        className={cn(
          full
            ? "fixed inset-0 z-50 flex flex-col bg-black text-white outline-none"
            : surfaceClassName,
          className,
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            aria-label="關閉"
            title="關閉"
            className={buttonVariants({
              variant: full ? "glass" : "quiet",
              size: "icon",
              className: cn("absolute z-10", full ? "top-8 right-[clamp(32px,6.25vw,104px)]" : "top-6 right-6"),
            })}
          >
            <X className="size-5" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("shrink-0 px-8 pt-8 pr-20", className)}
      {...props}
    />
  );
}

function DialogBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-body"
      className={cn("min-h-0 flex-1 overflow-y-auto px-8 pt-6 pb-8", className)}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "flex shrink-0 flex-wrap items-center justify-end gap-3 px-8 pt-2 pb-8",
        className,
      )}
      {...props}
    />
  );
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-title font-semibold text-balance", className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  overlayClassName,
  surfaceClassName,
};
