import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { GripVertical } from "lucide-react";

import { TagDot } from "@/components/asset-form/choice-field";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { moveId } from "@/lib/id-list";
import { cn } from "@/lib/utils";

type OrganizeItem = { id: number; label: string; color?: string };

type OrganizeListProps = {
  kind: "模型" | "標籤";
  items: readonly OrganizeItem[];
  onReorder: (ids: number[]) => Promise<void>;
  onEdit: (id: number) => void;
  onDelete: (id: number) => Promise<void>;
};

const rowSelector = "[data-organize-id]";

/** Models or tags one under the other: drag or arrow keys for the order, rename, delete. */
export function OrganizeList({ kind, items, onReorder, onEdit, onDelete }: OrganizeListProps) {
  const [drag, setDrag] = useState<{ id: number; order: number[] } | null>(null);
  const ids = items.map((item) => item.id);
  const order = drag?.order ?? ids;
  const byId = new Map(items.map((item) => [item.id, item]));

  const commit = (next: number[]) => {
    if (next.some((id, index) => id !== ids[index])) {
      // The store shows the error and restores the order.
      void onReorder(next).catch(() => undefined);
    }
  };
  const finish = useRef<(order: number[] | null) => void>(() => undefined);
  finish.current = (next) => {
    setDrag(null);
    if (next) commit(next);
  };
  const handleKey = (event: KeyboardEvent<HTMLButtonElement>, id: number) => {
    const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    if (!step) return;
    event.preventDefault();
    commit(moveId(ids, id, ids.indexOf(id) + step));
  };

  const draggedId = drag?.id ?? null;
  const latestOrder = useRef(order);
  latestOrder.current = order;

  // Rows change places while one is dragged, so the pointer is followed on the window.
  useEffect(() => {
    if (draggedId === null) return;

    const move = (event: PointerEvent) => {
      const row = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>(rowSelector);
      const target = Number(row?.dataset.organizeId);
      const index = latestOrder.current.indexOf(target);
      if (!row || index < 0 || target === draggedId) return;
      setDrag({ id: draggedId, order: moveId(latestOrder.current, draggedId, index) });
    };
    const drop = () => finish.current(latestOrder.current);
    const cancel = () => finish.current(null);

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [draggedId]);

  return (
    <ul className={cn("max-w-[640px]", drag && "select-none")}>
      {order.map((id) => {
        const item = byId.get(id);
        if (!item) return null;

        return (
          <li
            key={id}
            data-organize-id={id}
            className={cn(
              "flex h-13 items-center gap-3 rounded-2xl pr-2 transition-colors",
              drag?.id === id ? "bg-field-hover" : "hover:bg-field",
            )}
          >
            <button
              type="button"
              aria-label={`移動${item.label}，用上下鍵也可以`}
              title="拖曳來排序"
              className="grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-2xl text-dim hover:text-white active:cursor-grabbing"
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                  event.currentTarget.releasePointerCapture(event.pointerId);
                }
                setDrag({ id, order: ids });
              }}
              onKeyDown={(event) => handleKey(event, id)}
            >
              <GripVertical className="size-5" />
            </button>
            <span className="mr-auto min-w-0 truncate font-semibold">
              {item.color && <TagDot color={item.color} />}
              {item.label}
            </span>
            <Button variant="quiet" size="sm" onClick={() => onEdit(id)}>
              改
            </Button>
            <ConfirmDialog
              danger
              title={`刪除${kind}「${item.label}」？`}
              description={`所有素材都會拿掉這個${kind}。硬碟上的檔案不會被刪除。`}
              confirmLabel="刪除"
              onConfirm={() => onDelete(id).catch(() => undefined)}
              trigger={
                <Button variant="danger" size="sm">
                  刪除
                </Button>
              }
            />
          </li>
        );
      })}
    </ul>
  );
}
