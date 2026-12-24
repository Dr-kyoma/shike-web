import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/utils/cn";

export type BadgeVariant =
  | "neutral"
  | "accent"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "outline";

export type BadgeSize = "xs" | "sm" | "md";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
  icon?: ReactNode;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-subtle text-ink-secondary border-line",
  accent: "bg-accent-soft text-accent-text border-accent-border",
  success: "bg-success-soft text-success-text border-success-border",
  warning: "bg-warning-soft text-warning-text border-warning-border",
  danger: "bg-danger-soft text-danger-text border-danger-border",
  info: "bg-info-soft text-info-text border-info-border",
  outline: "bg-transparent text-ink-secondary border-line-default",
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-ink-tertiary",
  accent: "bg-accent",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  info: "bg-info",
  outline: "bg-ink-tertiary",
};

const SIZE_CLASSES: Record<BadgeSize, string> = {
  xs: "px-1.5 py-0.5 text-[11px] leading-tight gap-1",
  sm: "px-2 py-0.5 text-xs leading-tight gap-1.5",
  md: "px-2.5 py-1 text-xs leading-tight gap-1.5",
};

const EXPLICIT_DISPLAY_RE =
  /(?:^|\s)(?:hidden|block|inline-block|inline|flex|inline-flex|grid|inline-grid|contents)(?:\s|$)/;

export function Badge({
  variant = "neutral",
  size = "sm",
  dot = false,
  icon,
  className,
  children,
  ...rest
}: BadgeProps) {
  const hasExplicitDisplay = Boolean(className && EXPLICIT_DISPLAY_RE.test(className));

  return (
    <span
      className={cn(
        !hasExplicitDisplay && "inline-flex",
        "items-center font-medium rounded-full border whitespace-nowrap tabular-nums max-w-full",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      {dot && (
        <span
          className={cn("h-1.5 w-1.5 rounded-full shrink-0", DOT_CLASSES[variant])}
          aria-hidden="true"
        />
      )}
      {icon && <span className="shrink-0 inline-flex items-center">{icon}</span>}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}
