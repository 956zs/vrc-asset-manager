import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";

import { cn } from "@/lib/utils";

type FormFieldProps = {
  children: ReactNode;
  className?: string;
  label: ReactNode;
};

/** The label belongs to the first control when the field holds only one. */
function FormField({ children, className, label }: FormFieldProps) {
  const id = useId();
  const single = isValidElement(children) ? (children as ReactElement<{ id?: string }>) : null;
  const controlId = single?.props.id ?? id;

  return (
    <div role={single ? undefined : "group"} aria-labelledby={single ? undefined : `${id}-label`} className={cn("min-w-0", className)}>
      <label
        id={`${id}-label`}
        htmlFor={single ? controlId : undefined}
        className="mb-2 block text-sm text-dim"
      >
        {label}
      </label>
      {single ? cloneElement(single, { id: controlId }) : children}
    </div>
  );
}

export { FormField };
