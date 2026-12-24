import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/utils/cn";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "subtle"
  | "danger"
  | "danger-soft";

export type ButtonSize = "xs" | "sm" | "md" | "lg" | "icon" | "icon-sm";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-ink-inverse border border-transparent shadow-xs hover:bg-accent-hover active:brightness-95",
  secondary:
    "bg-surface text-ink border border-line-default shadow-xs hover:bg-hover hover:border-line-strong",
  outline:
    "bg-transparent text-ink-secondary border border-line-default hover:bg-hover hover:text-ink hover:border-line-strong",
  ghost:
    "bg-transparent text-ink-secondary border border-transparent hover:bg-hover hover:text-ink",
  subtle:
    "bg-subtle text-ink border border-transparent hover:bg-hover",
  danger:
    "bg-danger text-ink-inverse border border-transparent shadow-xs hover:bg-danger-hover",
  "danger-soft":
    "bg-danger-soft text-danger-text border border-danger-border hover:brightness-95",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: "min-h-6.5 px-2 text-xs gap-1 rounded-[6px]",
  sm: "min-h-8 px-2.5 text-[13px] gap-1.5 rounded-[7px]",
  md: "min-h-9 px-3.5 text-sm gap-2 rounded-[8px]",
  lg: "min-h-10 px-4 text-sm gap-2 rounded-[9px]",
  icon: "min-h-8.5 min-w-8.5 p-1.5 rounded-[8px]",
  "icon-sm": "min-h-7 min-w-7 p-1 rounded-[6px]",
};

const EXPLICIT_DISPLAY_RE =
  /(?:^|\s)(?:hidden|block|inline-block|inline|flex|inline-flex|grid|inline-grid|contents)(?:\s|$)/;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "secondary",
    size = "md",
    loading = false,
    leftIcon,
    rightIcon,
    disabled,
    type = "button",
    className,
    children,
    ...rest
  },
  ref,
) {
  const hasExplicitDisplay = Boolean(className && EXPLICIT_DISPLAY_RE.test(className));

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        !hasExplicitDisplay && "inline-flex",
        "items-center justify-center font-medium whitespace-nowrap select-none",
        "transition-colors duration-150 disabled:opacity-50",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
      ) : (
        leftIcon
      )}
      {children}
      {!loading && rightIcon}
    </button>
  );
});
