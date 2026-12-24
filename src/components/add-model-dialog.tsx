import { useEffect, useState, type FormEvent } from "react";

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

/** Adds a model, or changes the one that is being edited. */
export function AddModelDialog() {
  const editing = useAssetStore((state) => state.editingModel);
  const adding = useAssetStore((state) => state.isAddModelDialogOpen);
  const setAdding = useAssetStore((state) => state.setAddModelDialogOpen);
  const setEditing = useAssetStore((state) => state.setEditingModel);
  const addModel = useAssetStore((state) => state.addModel);
  const updateModel = useAssetStore((state) => state.updateModel);
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const open = adding || editing !== null;
  const canSubmit = name.trim().length > 0;

  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? "");
    setDisplayName(editing?.display_name ?? "");
  }, [editing, open]);

  const close = () => {
    setAdding(false);
    setEditing(null);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;

    try {
      if (editing) {
        await updateModel(editing.id, name.trim(), displayName.trim() || undefined);
      } else {
        await addModel(name.trim(), displayName.trim() || undefined);
      }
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
            <DialogTitle>{editing ? "編輯模型" : "新增模型"}</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-5">
            <FormField label="名稱">
              <Input
                value={name}
                required
                placeholder="Kitsune"
                onChange={(event) => setName(event.target.value)}
              />
            </FormField>
            <FormField label="顯示成別的名稱（可以不填）">
              <Input
                value={displayName}
                placeholder="桔子"
                onChange={(event) => setDisplayName(event.target.value)}
              />
            </FormField>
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
