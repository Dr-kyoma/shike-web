import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/utils/cn";

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  ariaLabel?: string;
  size?: "sm" | "md" | "lg" | "palette" | "sheet";
  lightDismiss?: boolean;
  dismissible?: boolean;
  hideHeader?: boolean;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

let cachedSupportsDisplayTransition: boolean | undefined;

function canTransitionDisplay(): boolean {
  if (cachedSupportsDisplayTransition !== undefined) return cachedSupportsDisplayTransition;
  if (
    typeof window === "undefined" ||
    !window.CSS?.supports?.("transition-behavior", "allow-discrete") ||
    !document.body
  ) {
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  cachedSupportsDisplayTransition = getComputedStyle(probe).display === "block";
  probe.remove();
  return cachedSupportsDisplayTransition;
}

function supportsTopLayerExit(): boolean {
  return Boolean(window.CSS?.supports?.("overlay", "auto") && canTransitionDisplay());
}

async function animateCloseDialog(dialog: HTMLDialogElement): Promise<void> {
  if (!dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute("data-closing", "");
    const animations = dialog.getAnimations?.({ subtree: true }) ?? [];
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => setTimeout(resolve, 260)),
      ]);
    }
    dialog.removeAttribute("data-closing");
  }
  if (dialog.open) {
    dialog.close();
  }
}

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  ariaLabel,
  size = "md",
  lightDismiss = true,
  dismissible = true,
  hideHeader = false,
  footer,
  children,
  className,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  const openRef = useRef(open);
  const dismissibleRef = useRef(dismissible);
  onCloseRef.current = onClose;
  openRef.current = open;
  dismissibleRef.current = dismissible;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      dialog.removeAttribute("data-closing");
      if (!dialog.open) {
        if (typeof dialog.showModal === "function") {
          dialog.showModal();
        } else {
          dialog.setAttribute("open", "");
        }
      }
    } else if (dialog.open) {
      void animateCloseDialog(dialog);
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      if (!openRef.current) return;
      if (!dismissibleRef.current) {
        if (typeof dialog.showModal === "function") {
          dialog.showModal();
        } else {
          dialog.setAttribute("open", "");
        }
        return;
      }
      onCloseRef.current();
    };

    const handleCancel = (event: Event) => {
      event.preventDefault();
      if (dismissibleRef.current) {
        onCloseRef.current();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !dismissibleRef.current) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("keydown", handleKeyDown);

    // Fallback light-dismiss for browsers without native `closedby` attribute support
    const supportsClosedBy = "closedBy" in HTMLDialogElement.prototype;
    let pressedOutside = false;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (!dismissibleRef.current) {
        pressedOutside = false;
        return;
      }
      pressedOutside = isOutside(e);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (dismissibleRef.current && pressedOutside && isOutside(e)) {
        onCloseRef.current();
      }
      pressedOutside = false;
    };

    if (dismissible && lightDismiss && !supportsClosedBy) {
      dialog.addEventListener("pointerdown", handlePointerDown);
      dialog.addEventListener("pointerup", handlePointerUp);
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("keydown", handleKeyDown);
      dialog.removeEventListener("pointerdown", handlePointerDown);
      dialog.removeEventListener("pointerup", handlePointerUp);
    };
  }, [dismissible, lightDismiss]);

  const sizeClass =
    size === "sm"
      ? "planner-dialog-sm"
      : size === "lg"
        ? "planner-dialog-lg"
        : size === "palette"
          ? "planner-dialog-palette"
          : size === "sheet"
            ? "planner-dialog-sheet"
            : "";

  const closedByValue = !dismissible ? "none" : lightDismiss ? "any" : "closerequest";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={title && !hideHeader ? titleId : undefined}
      aria-label={!title || hideHeader ? ariaLabel || title || "对话框" : undefined}
      {...({ closedby: closedByValue } as Record<string, string>)}
      className={cn("planner-dialog", sizeClass, className)}
    >
      {!hideHeader && (
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-line shrink-0">
          <div className="min-w-0">
            {title && (
              <h1 id={titleId} className="text-base font-semibold text-ink tracking-tight leading-snug">
                {title}
              </h1>
            )}
            {subtitle && (
              <p className="text-xs text-ink-tertiary mt-1 leading-relaxed">{subtitle}</p>
            )}
          </div>
          {dismissible && (
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭对话框"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-tertiary hover:bg-hover hover:text-ink transition-colors"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <div className={cn("min-h-0 flex-1 overflow-y-auto custom-scroll", !hideHeader && "p-5")}>
        {children}
      </div>

      {footer && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-line bg-subtle/50 shrink-0">
          {footer}
        </div>
      )}
    </dialog>
  );
}
