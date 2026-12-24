import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type NoticeProps = {
  children: ReactNode;
  className?: string;
  tone?: "plain" | "danger" | "warning";
};

const toneClassNames = {
  plain: "text-dim",
  danger: "text-danger",
  warning: "text-warning",
} as const;

/** One sentence about something that needs attention. */
function Notice({ children, className, tone = "plain" }: NoticeProps) {
  return (
    <p
      role={tone === "plain" ? undefined : "status"}
      className={cn("text-sm [overflow-wrap:anywhere]", toneClassNames[tone], className)}
    >
      {children}
    </p>
  );
}

export { Notice };
