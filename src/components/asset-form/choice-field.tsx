import { useId } from "react";

import { Button } from "@/components/ui/button";
import { WordToggle } from "@/components/ui/word-toggle";
import { cn } from "@/lib/utils";

type Choice = { id: number; label: string; color?: string };

type ChoiceFieldProps = {
  label: string;
  emptyText: string;
  choices: readonly Choice[];
  selectedIds: ReadonlySet<number>;
  className?: string;
  onSelectAll: () => void;
  onClear: () => void;
  onToggle: (id: number) => void;
};

/** Any number out of a list: models or tags of an asset. */
export function ChoiceField({
  label,
  emptyText,
  choices,
  selectedIds,
  className,
  onSelectAll,
  onClear,
  onToggle,
}: ChoiceFieldProps) {
  const labelId = useId();

  return (
    <div role="group" aria-labelledby={labelId} className={cn("min-w-0", className)}>
      <div className="mb-2 flex items-center gap-4 text-sm">
        <p id={labelId} className="mr-auto text-dim">
          {label}
        </p>
        <Button
          variant="word"
          className="h-auto"
          disabled={choices.length === 0 || selectedIds.size === choices.length}
          onClick={onSelectAll}
        >
          全選
        </Button>
        <Button
          variant="word"
          className="h-auto"
          disabled={selectedIds.size === 0}
          onClick={onClear}
        >
          全不選
        </Button>
      </div>
      {choices.length === 0 ? (
        <p className="text-sm text-dim">{emptyText}</p>
      ) : (
        <div className="-m-1 flex max-h-52 flex-wrap gap-2 overflow-y-auto p-1">
          {choices.map((choice) => (
            <WordToggle
              key={choice.id}
              selected={selectedIds.has(choice.id)}
              onClick={() => onToggle(choice.id)}
            >
              {choice.color && <TagDot color={choice.color} />}
              {choice.label}
            </WordToggle>
          ))}
        </div>
      )}
    </div>
  );
}

export function TagDot({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="mr-2 inline-block size-2 rounded-full align-middle"
      style={{ backgroundColor: color }}
    />
  );
}
