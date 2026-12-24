import { useEffect, useState, type FormEvent } from "react";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useAssetStore } from "@/stores/asset-store";

const presetColors = [
  "#f59e0b",
  "#8b5cf6",
  "#3b82f6",
  "#ec4899",
  "#10b981",
  "#6366f1",
  "#ef4444",
  "#14b8a6",
  "#f97316",
  "#84cc16",
];

const isHexColor = (value: string) => /^#[0-9a-f]{6}$/i.test(value);

function ColorField({ color, onChange }: { color: string; onChange: (color: string) => void }) {
  return (
    <div role="group" aria-label="顏色">
      <p className="mb-2 text-sm text-dim">顏色</p>
      <div className="flex flex-wrap gap-2.5">
        {presetColors.map((preset) => {
          const selected = preset.toLowerCase() === color.toLowerCase();
          return (
            <button
              key={preset}
              type="button"
              aria-label={`顏色 ${preset}`}
              aria-pressed={selected}
              className="grid size-9 place-items-center rounded-full text-black"
              style={{ backgroundColor: preset }}
              onClick={() => onChange(preset)}
            >
              {selected && <Check aria-hidden="true" className="size-5" strokeWidth={3} />}
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex gap-2">
        <input
          type="color"
          aria-label="挑選顏色"
          value={isHexColor(color) ? color : "#000000"}
          className="h-11 w-14 shrink-0 cursor-pointer rounded-2xl bg-field p-1.5"
          onChange={(event) => onChange(event.target.value)}
        />
        <Input
          value={color}
          aria-label="色碼"
          placeholder="#f59e0b"
          spellCheck={false}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}

/** Adds a tag, or changes the one that is being edited. */
export function AddTagDialog() {
  const editing = useAssetStore((state) => state.editingTag);
  const adding = useAssetStore((state) => state.isAddTagDialogOpen);
  const setAdding = useAssetStore((state) => state.setAddTagDialogOpen);
  const setEditing = useAssetStore((state) => state.setEditingTag);
  const addTag = useAssetStore((state) => state.addTag);
  const updateTag = useAssetStore((state) => state.updateTag);
  const [name, setName] = useState("");
  const [color, setColor] = useState(presetColors[0]);
  const open = adding || editing !== null;
  const canSubmit = name.trim().length > 0;

  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? "");
    setColor(editing?.color ?? presetColors[0]);
  }, [editing, open]);

  const close = () => {
    setAdding(false);
    setEditing(null);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;

    try {
      if (editing) await updateTag(editing.id, name.trim(), color);
      else await addTag(name.trim(), color);
      close();
    } catch {
      // The store owns the visible error message.
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="max-w-[480px]">
        <form className="flex min-h-0 flex-col" onSubmit={(event) => void submit(event)}>
          <DialogHeader>
            <DialogTitle>{editing ? "編輯標籤" : "新增標籤"}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-5">
            <FormField label="名稱">
              <Input
                value={name}
                required
                placeholder="飾品"
                onChange={(event) => setName(event.target.value)}
              />
            </FormField>
            <ColorField color={color} onChange={setColor} />
          </DialogBody>
          <DialogFooter>
            <Button variant="quiet" onClick={close}>
              取消
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {editing ? "儲存" : "新增"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
