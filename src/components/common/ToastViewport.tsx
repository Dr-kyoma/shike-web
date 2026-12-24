import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "@/utils/cn";

export type ToastType = "info" | "success" | "warning" | "error";

export interface ToastItem {
  id: string;
  message: string;
  type: ToastType;
  durationMs?: number;
}

export interface ToastViewportProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
};

const STYLES: Record<ToastType, string> = {
  info: "border-info-border bg-elevated text-ink",
  success: "border-success-border bg-elevated text-ink",
  warning: "border-warning-border bg-elevated text-ink",
  error: "border-danger-border bg-elevated text-ink",
};

const ICON_COLORS: Record<ToastType, string> = {
  info: "text-info",
  success: "text-success",
  warning: "text-warning",
  error: "text-danger",
};

function ToastRow({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}) {
  const [paused, setPaused] = useState(false);
  const Icon = ICONS[toast.type];

  useEffect(() => {
    const duration = toast.durationMs ?? 3200;
    if (paused || duration <= 0) return;
    const timer = window.setTimeout(() => onDismiss(toast.id), duration);
    return () => window.clearTimeout(timer);
  }, [toast.id, toast.durationMs, paused, onDismiss]);

  return (
    <div
      role={toast.type === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cn(
        "pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 shadow-lg",
        "max-w-[360px] w-full text-[13px] leading-snug transition-all duration-150",
        STYLES[toast.type],
      )}
    >
      <Icon className={cn("h-4 w-4 shrink-0 mt-0.5", ICON_COLORS[toast.type])} aria-hidden="true" />
      <span className="flex-1 min-w-0 break-words">{toast.message}</span>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="关闭通知"
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-tertiary hover:bg-hover hover:text-ink transition-colors -mr-1 -mt-0.5"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastViewport({ toasts, onDismiss }: ToastViewportProps) {
  const latestMessage = toasts.length > 0 ? toasts[toasts.length - 1].message : "";

  return (
    <>
      {/* Pre-mounted accessible live region for screen readers */}
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {latestMessage}
      </div>

      <div
        role="region"
        aria-label="系统通知"
        className="pointer-events-none fixed right-3 sm:right-4 bottom-[calc(var(--bottom-nav-height)+var(--safe-bottom)+12px)] lg:bottom-4 z-[60] flex flex-col items-end gap-2 max-w-[calc(100vw-1.5rem)]"
      >
        {toasts.map((toast) => (
          <ToastRow key={toast.id} toast={toast} onDismiss={onDismiss} />
        ))}
      </div>
    </>
  );
}
