import * as React from "react";
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog";

import { buttonVariants } from "@/components/ui/button";
import { overlayClassName, surfaceClassName } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type ConfirmDialogProps = {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  /** Stays open while the action runs; the caller closes it. */
  keepOpen?: boolean;
  onConfirm: () => void | Promise<void>;
};

/** Asks before something that cannot be taken back. */
function ConfirmDialog({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  confirmLabel,
  cancelLabel = "取消",
  danger = false,
  keepOpen = false,
  onConfirm,
}: ConfirmDialogProps) {
  const focusedBefore = React.useRef<Element | null>(null);

  return (
    <AlertDialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {trigger && (
        <AlertDialogPrimitive.Trigger asChild>{trigger}</AlertDialogPrimitive.Trigger>
      )}
      <AlertDialogPrimitive.Portal>
        <AlertDialogPrimitive.Overlay
          data-slot="alert-dialog-overlay"
          className={cn(overlayClassName, "z-[60]")}
        />
        <AlertDialogPrimitive.Content
          data-slot="alert-dialog-content"
          className={cn(surfaceClassName, "z-[60] max-w-[520px] p-8")}
          onOpenAutoFocus={() => {
            focusedBefore.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            // With a trigger the focus goes back to it on its own.
            if (trigger || !(focusedBefore.current instanceof HTMLElement)) return;
            event.preventDefault();
            focusedBefore.current.focus({ preventScroll: true });
          }}
        >
          <AlertDialogPrimitive.Title className="text-title font-semibold text-balance">
            {title}
          </AlertDialogPrimitive.Title>
          <AlertDialogPrimitive.Description asChild>
            <div className="mt-4 text-base text-dim">{description}</div>
          </AlertDialogPrimitive.Description>
          <div className="mt-8 flex justify-end gap-3">
            <AlertDialogPrimitive.Cancel className={buttonVariants({ variant: "quiet" })}>
              {cancelLabel}
            </AlertDialogPrimitive.Cancel>
            <AlertDialogPrimitive.Action
              className={buttonVariants({
                className: danger ? "bg-danger hover:bg-danger/85" : undefined,
              })}
              onClick={(event) => {
                if (keepOpen) event.preventDefault();
                void onConfirm();
              }}
            >
              {confirmLabel}
            </AlertDialogPrimitive.Action>
          </div>
        </AlertDialogPrimitive.Content>
      </AlertDialogPrimitive.Portal>
    </AlertDialogPrimitive.Root>
  );
}

export { ConfirmDialog };
