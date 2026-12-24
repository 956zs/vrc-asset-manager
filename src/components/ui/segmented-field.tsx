import { useId } from "react";

import { cn } from "@/lib/utils";

type SegmentedFieldOption<TValue extends string> = {
  value: TValue;
  label: string;
  tone?: "danger";
};

type SegmentedControlProps<TValue extends string> = {
  className?: string;
  labelledBy?: string;
  options: readonly SegmentedFieldOption<TValue>[];
  value: TValue;
  onChange: (value: TValue) => void;
};

type SegmentedFieldProps<TValue extends string> = {
  label: string;
  /** What the chosen value does; only where the word alone does not say it. */
  hint?: string;
  value: TValue;
  options: readonly SegmentedFieldOption<TValue>[];
  onChange: (value: TValue) => void;
};

function SegmentedControl<TValue extends string>({
  className,
  labelledBy,
  options,
  value,
  onChange,
}: SegmentedControlProps<TValue>) {
  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      className={cn("inline-flex max-w-full rounded-full bg-field p-1", className)}
    >
      {options.map((option) => {
        const selected = option.value === value;

        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            className={cn(
              "h-9 min-w-0 truncate rounded-full px-4 text-sm font-semibold transition-colors",
              !selected && "text-dim hover:text-white",
              selected && "bg-white text-black",
              selected && option.tone === "danger" && "bg-danger",
            )}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function SegmentedField<TValue extends string>({
  label,
  hint,
  value,
  options,
  onChange,
}: SegmentedFieldProps<TValue>) {
  const labelId = useId();

  return (
    <div className="min-w-0">
      <p id={labelId} className="mb-2 text-sm text-dim">
        {label}
      </p>
      <SegmentedControl
        labelledBy={labelId}
        options={options}
        value={value}
        onChange={onChange}
      />
      {hint && <p className="mt-2 text-sm text-dim">{hint}</p>}
    </div>
  );
}
