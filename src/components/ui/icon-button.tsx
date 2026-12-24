import type { ComponentProps, ReactNode } from "react";

import { Button } from "@/components/ui/button";

type IconButtonProps = Omit<ComponentProps<typeof Button>, "children" | "size"> & {
  icon: ReactNode;
  label: string;
};

function IconButton({ icon, label, variant = "quiet", ...props }: IconButtonProps) {
  return (
    <Button variant={variant} size="icon" title={label} aria-label={label} {...props}>
      {icon}
    </Button>
  );
}

export { IconButton };
