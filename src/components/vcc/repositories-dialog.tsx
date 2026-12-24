import { X } from "lucide-react";
import { useState } from "react";

import { isProtectedRepository } from "@/components/vcc/types";
import type { VccProjectsController } from "@/components/vcc/use-vcc-projects";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import type { VccRepository } from "@/types";

type RepositoriesDialogProps = {
  vcc: VccProjectsController;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Where the packages come from. */
export function RepositoriesDialog({ vcc, open, onOpenChange }: RepositoriesDialogProps) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [removing, setRemoving] = useState<VccRepository | null>(null);

  const add = async () => {
    if (!url.trim() || vcc.busy) return;
    if (await vcc.addRepository(name, url)) {
      setName("");
      setUrl("");
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[760px]">
          <DialogHeader>
            <DialogTitle>套件來源</DialogTitle>
          </DialogHeader>
          <DialogBody className="space-y-8">
            {vcc.error && <Notice tone="danger">{vcc.error}</Notice>}
            <ul className="space-y-4">
              {vcc.repositories.map((repository) => (
                <li key={repository.id} className="flex items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold [overflow-wrap:anywhere]">{repository.name}</p>
                    <p
                      data-context-url={repository.url}
                      className="text-sm text-dim select-text [overflow-wrap:anywhere]"
                    >
                      {repository.url}
                    </p>
                  </div>
                  {!isProtectedRepository(repository) && (
                    <IconButton
                      label={`移除 ${repository.name}`}
                      icon={<X className="size-4" />}
                      disabled={vcc.busy}
                      onClick={() => setRemoving(repository)}
                    />
                  )}
                </li>
              ))}
            </ul>
            <form
              className="grid items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]"
              onSubmit={(event) => {
                event.preventDefault();
                void add();
              }}
            >
              <FormField label="名稱">
                <Input value={name} onChange={(event) => setName(event.target.value)} />
              </FormField>
              <FormField label="網址">
                <Input
                  value={url}
                  placeholder="https://example.com/index.json"
                  onChange={(event) => setUrl(event.target.value)}
                />
              </FormField>
              <Button type="submit" disabled={!url.trim() || vcc.busy}>
                加入
              </Button>
            </form>
            <Button variant="quiet" disabled={vcc.busy} onClick={() => void vcc.syncRepositories()}>
              {vcc.busy ? "處理中" : "從 VCC 讀取來源"}
            </Button>
          </DialogBody>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => !next && setRemoving(null)}
        title={`移除「${removing?.name ?? ""}」嗎？`}
        description="只會從這個程式移除。你的 Unity 專案和裝好的套件都不會變。"
        confirmLabel="移除"
        danger
        onConfirm={async () => {
          if (removing) await vcc.removeRepository(removing.id);
        }}
      />
    </>
  );
}
