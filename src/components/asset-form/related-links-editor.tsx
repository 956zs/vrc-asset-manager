import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import type { RelatedLinkDraft } from "@/lib/asset-links";

type RelatedLinksEditorProps = {
  links: readonly RelatedLinkDraft[];
  onAdd: () => void;
  onUpdate: (index: number, field: keyof RelatedLinkDraft, value: string) => void;
  onRemove: (index: number) => void;
};

export function RelatedLinksEditor({
  links,
  onAdd,
  onUpdate,
  onRemove,
}: RelatedLinksEditorProps) {
  return (
    <div role="group" aria-label="相關連結" className="min-w-0">
      <p className="mb-2 text-sm text-dim">相關連結</p>
      <div className="space-y-3">
        {links.map((link, index) => (
          <div
            key={index}
            className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] gap-2"
          >
            <Input
              value={link.label}
              aria-label={`第 ${index + 1} 個連結的名稱`}
              placeholder="改色教學"
              onChange={(event) => onUpdate(index, "label", event.target.value)}
            />
            <Input
              value={link.url}
              aria-label={`第 ${index + 1} 個連結的網址`}
              placeholder="https://"
              onChange={(event) => onUpdate(index, "url", event.target.value)}
            />
            <IconButton
              label="移除連結"
              icon={<X className="size-4" />}
              onClick={() => onRemove(index)}
            />
          </div>
        ))}
        <Button variant="quiet" size="sm" onClick={onAdd}>
          新增連結
        </Button>
      </div>
    </div>
  );
}
