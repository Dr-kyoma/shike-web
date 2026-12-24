import { CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/common";
import { cn } from "@/utils/cn";
import { formatCredits } from "@/utils/course";

export interface ArchiveDraftRow {
  key: string;
  course_code: string;
  course_name: string;
  credits: number;
  category_raw: string;
  category_norm: string;
  isCommitted: boolean;
  checked: boolean;
  isFailed: boolean;
  failTouched: boolean;
  score: string;
}

export interface ArchiveCourseRowProps {
  row: ArchiveDraftRow;
  onToggleChecked: (checked: boolean) => void;
  onScoreChange: (score: string) => void;
  onToggleFailed: () => void;
}

export function ArchiveCourseRow({
  row,
  onToggleChecked,
  onScoreChange,
  onToggleFailed,
}: ArchiveCourseRowProps) {
  return (
    <div
      className={cn(
        "flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-2.5 transition-colors",
        !row.checked
          ? "opacity-60 bg-subtle/20"
          : row.isFailed
            ? "bg-danger-soft/25"
            : row.isCommitted
              ? "bg-success-soft/15"
              : "bg-surface",
      )}
    >
      <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
        <input
          type="checkbox"
          checked={row.checked}
          onChange={(e) => onToggleChecked(e.target.checked)}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong accent-[var(--accent)]"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[13px] font-semibold text-ink truncate">{row.course_name}</span>
            {row.isCommitted ? (
              <Badge
                variant="success"
                size="xs"
                icon={<CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />}
              >
                正式选定
              </Badge>
            ) : (
              <Badge variant="neutral" size="xs">
                纯备选
              </Badge>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-tertiary tabular-nums">
            {row.course_code && <span className="font-mono">{row.course_code}</span>}
            <span>·</span>
            {row.checked && row.isFailed ? (
              <span className="font-mono">
                <span className="line-through text-ink-muted">{formatCredits(row.credits)}分</span>{" "}
                <strong className="text-danger-text">0 分</strong>
              </span>
            ) : (
              <span className="font-mono text-ink-secondary">{formatCredits(row.credits)} 分</span>
            )}
            {row.category_norm && (
              <>
                <span>·</span>
                <span className="truncate">{row.category_norm}</span>
              </>
            )}
          </div>
        </div>
      </label>

      <div className="flex items-center gap-2 pl-6 sm:pl-0 shrink-0">
        <input
          type="text"
          disabled={!row.checked}
          value={row.score}
          onChange={(e) => onScoreChange(e.target.value)}
          placeholder="成绩（选填）"
          aria-label={`${row.course_name} 成绩`}
          className="h-7.5 w-28 rounded-lg border border-line-default bg-surface px-2.5 text-xs text-ink placeholder:text-ink-muted tabular-nums disabled:opacity-50"
        />

        <button
          type="button"
          role="switch"
          aria-checked={row.isFailed}
          aria-label={`标记 ${row.course_name} 为挂科`}
          disabled={!row.checked}
          onClick={onToggleFailed}
          className={cn(
            "inline-flex items-center gap-1.5 h-7.5 rounded-lg border px-2.5 text-xs font-medium transition-colors disabled:opacity-50",
            row.isFailed
              ? "border-danger-border bg-danger text-ink-inverse shadow-xs"
              : "border-line-default bg-surface text-ink-secondary hover:bg-hover hover:text-ink",
          )}
        >
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              row.isFailed ? "bg-ink-inverse" : "bg-ink-muted/60",
            )}
            aria-hidden="true"
          />
          <span>挂科</span>
        </button>
      </div>
    </div>
  );
}
