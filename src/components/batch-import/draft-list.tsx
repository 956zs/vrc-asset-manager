import { Check } from "lucide-react";
import { useEffect, useRef } from "react";

import { draftName, isSupported, type BatchDraft } from "@/components/batch-import/drafts";
import { NameText } from "@/components/library/name-text";
import { cn } from "@/lib/utils";
import type { ImportTargetPreview } from "@/types";

type DraftListProps = {
  drafts: readonly BatchDraft[];
  current: BatchDraft | null;
  previews: Readonly<Record<string, ImportTargetPreview>>;
  /** Paths of the drafts that would get the same name as another one. */
  shared: ReadonlySet<string>;
  onSelect: (path: string) => void;
};

/** What was dropped, in order. Only the unusual gets a word of its own. */
export function DraftList({ drafts, current, previews, shared, onSelect }: DraftListProps) {
  const currentRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: "nearest" });
  }, [current?.sourcePath]);

  return (
    <ul className="space-y-1">
      {drafts.map((draft) => {
        const selected = draft.sourcePath === current?.sourcePath;
        const conflict =
          isSupported(draft) &&
          (previews[draft.sourcePath]?.conflict || shared.has(draft.sourcePath));

        return (
          <li key={draft.sourcePath}>
            <button
              ref={selected ? currentRef : undefined}
              type="button"
              aria-current={selected ? "true" : undefined}
              className={cn(
                "flex w-full scroll-my-8 items-start gap-3 rounded-2xl px-4 py-2.5 text-left text-sm font-semibold transition-colors",
                selected ? "bg-field text-white" : "text-dim hover:text-white",
              )}
              onClick={() => onSelect(draft.sourcePath)}
            >
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 [overflow-wrap:anywhere]">
                  <NameText name={draftName(draft)} />
                </span>
                {!isSupported(draft) ? (
                  <span className="block text-danger">不能加入</span>
                ) : (
                  conflict && <span className="block text-warning">同名</span>
                )}
              </span>
              {draft.confirmed && (
                <Check role="img" aria-label="確認過了" className="mt-px size-5 shrink-0" />
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
