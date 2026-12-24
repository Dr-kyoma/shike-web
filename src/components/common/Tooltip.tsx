import { useId, useState, type ReactElement, type ReactNode } from "react";
import { cn } from "@/utils/cn";

export interface TooltipProps {
  content: ReactNode;
  side?: "top" | "bottom" | "left" | "right";
  children: ReactElement;
  className?: string;
  wrapperClassName?: string;
}

const POSITION_CLASSES: Record<NonNullable<TooltipProps["side"]>, string> = {
  top: "bottom-full left-1/2 -translate-x-1/2 mb-1.5",
  bottom: "top-full left-1/2 -translate-x-1/2 mt-1.5",
  left: "right-full top-1/2 -translate-y-1/2 mr-1.5",
  right: "left-full top-1/2 -translate-y-1/2 ml-1.5",
};

export function Tooltip({
  content,
  side = "top",
  children,
  className,
  wrapperClassName,
}: TooltipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  if (!content) return children;

  return (
    <span
      className={cn("relative", wrapperClassName ?? "inline-flex items-center")}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <span
        aria-describedby={open ? tooltipId : undefined}
        className={cn(wrapperClassName ? "block w-full h-full" : "inline-flex")}
      >
        {children}
      </span>
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className={cn(
            "pointer-events-auto absolute z-50 max-w-xs whitespace-pre-line rounded-lg",
            "border border-line-default bg-elevated px-2.5 py-1.5 text-xs font-normal text-ink shadow-md",
            POSITION_CLASSES[side],
            className,
          )}
        >
          {content}
        </span>
      )}
    </span>
  );
}
