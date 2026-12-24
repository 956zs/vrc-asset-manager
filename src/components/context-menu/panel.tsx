import { useEffect, type KeyboardEvent, type MouseEvent, type RefObject } from "react";

import { FloatingSurface } from "@/components/ui/floating-surface";
import type { ContextMenuItem, MenuState } from "./types";

type ContextMenuPanelProps = {
  menu: MenuState;
  items: ContextMenuItem[];
  menuRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
};

function stopNestedContextMenu(event: MouseEvent<HTMLDivElement>) {
  event.preventDefault();
  event.stopPropagation();
}

function moveInMenu(event: KeyboardEvent<HTMLDivElement>) {
  const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
  if (!step) return;

  event.preventDefault();
  event.stopPropagation();
  const rows = [
    ...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
  ];
  const index = rows.indexOf(document.activeElement as HTMLButtonElement);
  rows[(index + step + rows.length) % rows.length]?.focus();
}

export function ContextMenuPanel({ menu, items, menuRef, onClose }: ContextMenuPanelProps) {
  // A text field keeps the focus: cut and paste work on its selection.
  useEffect(() => {
    if (!menu.editable) menuRef.current?.focus({ preventScroll: true });
  }, [menu, menuRef]);

  if (!items.some((item) => item.type === "item")) {
    return null;
  }

  return (
    <FloatingSurface
      ref={menuRef}
      // An open dialog switches off the pointer for everything outside it.
      className="pointer-events-auto fixed z-[1000] w-56"
      data-context-menu
      style={{ left: menu.x, top: menu.y }}
      role="menu"
      tabIndex={-1}
      onContextMenu={stopNestedContextMenu}
      onKeyDown={moveInMenu}
    >
      {items.map((item) =>
        item.type === "separator" ? (
          <div key={item.id} role="separator" className="h-2" />
        ) : (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            className="flex h-10 w-full items-center justify-between gap-4 rounded-xl px-3 text-left text-sm font-semibold transition-colors hover:bg-field-hover focus-visible:bg-field-hover focus-visible:outline-none disabled:opacity-45 disabled:hover:bg-transparent"
            onClick={() => {
              onClose();
              void Promise.resolve(item.onSelect()).catch(console.warn);
            }}
          >
            {item.label}
            {item.shortcut && <span className="font-medium text-dim">{item.shortcut}</span>}
          </button>
        ),
      )}
    </FloatingSurface>
  );
}
