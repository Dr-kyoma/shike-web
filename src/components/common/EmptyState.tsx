import type { ReactNode } from "react";
import { cn } from "@/utils/cn";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-line-default/80 bg-subtle/30",
        compact ? "px-4 py-7 gap-2" : "px-6 py-12 gap-3",
        className,
      )}
    >
      {icon && (
        <div
          className={cn(
            "flex items-center justify-center rounded-full bg-surface border border-line text-ink-tertiary shadow-xs",
            compact ? "h-10 w-10" : "h-12 w-12",
          )}
          aria-hidden="true"
        >
          {icon}
        </div>
      )}
      <div className="max-w-sm space-y-1">
        <p className={cn("font-semibold text-ink", compact ? "text-[13px]" : "text-sm")}>
          {title}
        </p>
        {description && (
          <p className="text-xs text-ink-tertiary leading-relaxed">{description}</p>
        )}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
