import { useId, useRef, useState } from "react";
import { CheckCircle2, FileSpreadsheet, Upload, X } from "lucide-react";
import { cn } from "@/utils/cn";

export interface FileDropZoneProps {
  label: string;
  description?: string;
  required?: boolean;
  accept?: string;
  file: File | null;
  error?: string;
  disabled?: boolean;
  onChange: (file: File | null) => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function isValidExcelFile(file: File): boolean {
  return /\.(xlsx|xls|csv)$/i.test(file.name);
}

export function FileDropZone({
  label,
  description,
  required = false,
  accept = ".xlsx,.xls,.csv",
  file,
  error,
  disabled = false,
  onChange,
}: FileDropZoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const pickFile = (candidate: File | null) => {
    if (!candidate) {
      onChange(null);
      return;
    }
    onChange(candidate);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    const dropped = e.dataTransfer.files?.[0] || null;
    if (dropped) pickFile(dropped);
  };

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-xs font-medium text-ink">
          {label}
          {required && (
            <span className="text-danger ml-0.5" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {description && <span className="text-[11px] text-ink-tertiary">{description}</span>}
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "relative flex items-center gap-3 rounded-xl border border-dashed px-3 py-2.5 transition-colors",
          disabled && "opacity-55 pointer-events-none",
          error
            ? "border-danger bg-danger-soft/30"
            : dragging
              ? "border-accent bg-accent-soft/60"
              : file
                ? "border-success-border bg-success-soft/30"
                : "border-line-default bg-surface hover:border-accent-border hover:bg-hover/40",
        )}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={accept}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          onChange={(e) => {
            const selected = e.target.files?.[0] || null;
            pickFile(selected);
            e.target.value = "";
          }}
          className="visually-hidden"
        />

        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className="flex flex-1 min-w-0 items-center gap-2.5 text-left"
        >
          <span
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border",
              file
                ? "border-success-border bg-surface text-success-text"
                : "border-line bg-subtle text-ink-tertiary",
            )}
          >
            {file ? (
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Upload className="h-4 w-4" aria-hidden="true" />
            )}
          </span>

          <div className="min-w-0 flex-1">
            {file ? (
              <>
                <div className="flex items-center gap-1 text-xs font-medium text-ink truncate">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" aria-hidden="true" />
                  <span className="truncate">{file.name}</span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-ink-tertiary">
                  {formatSize(file.size)} · 点击或拖拽可替换
                </div>
              </>
            ) : (
              <>
                <div className="text-xs font-medium text-ink-secondary">
                  拖拽或点击选择教务表格文件
                </div>
                <div className="text-[11px] text-ink-muted">支持 .xlsx / .xls / .csv（纯浏览器本地解析）</div>
              </>
            )}
          </div>
        </button>

        {file && !disabled && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={`移除已选文件 ${label}`}
            className="shrink-0 rounded-md p-1 text-ink-tertiary hover:bg-hover hover:text-ink transition-colors"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-[11px] text-danger-text">
          {error}
        </p>
      )}
    </div>
  );
}
