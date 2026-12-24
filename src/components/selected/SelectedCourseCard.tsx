import {
  BookmarkPlus,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Pin,
  X,
} from "lucide-react";
import type { SelectedCourseItem } from "@/api/types";
import { Badge, Tooltip } from "@/components/common";
import { cn } from "@/utils/cn";
import { courseCategory, formatCredits } from "@/utils/course";

export interface SelectedCourseCardProps {
  row: SelectedCourseItem;
  isCommitted: boolean;
  committing?: boolean;
  inTimetable: boolean;
  isDuplicate: boolean;
  conflictReasons: string[];
  onHover: (row: SelectedCourseItem | null) => void;
  onOpenDetail: () => void;
  onToggleCommitted: () => void;
  onToggleTimetable: () => void;
  onRemove: () => void;
}

export function SelectedCourseCard({
  row,
  isCommitted,
  committing = false,
  inTimetable,
  isDuplicate,
  conflictReasons,
  onHover,
  onOpenDetail,
  onToggleCommitted,
  onToggleTimetable,
  onRemove,
}: SelectedCourseCardProps) {
  const hasConflict = conflictReasons.length > 0;
  const hasFailed = row.has_failed === 1 && row.is_completed !== 1;
  const category = row.category || courseCategory(row);

  return (
    <article
      onMouseEnter={() => onHover(row)}
      onMouseLeave={() => onHover(null)}
      className={cn(
        "group rounded-xl border p-3 transition-all duration-150",
        hasConflict
          ? "border-danger-border bg-danger-soft/20 shadow-[inset_3px_0_0_0_var(--danger)]"
          : isCommitted
            ? "border-success-border bg-success-soft/30 shadow-[inset_3px_0_0_0_var(--success)] hover:border-success/60 hover:shadow-[inset_3px_0_0_0_var(--success),var(--shadow-xs)]"
            : "border-line bg-surface hover:border-line-default hover:shadow-xs",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={onOpenDetail}
          className="min-w-0 flex-1 text-left group/title"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {isCommitted && (
              <Pin
                className="h-3 w-3 shrink-0 text-success-text"
                aria-hidden="true"
              />
            )}
            <span className="text-[13px] font-semibold text-ink leading-snug group-hover/title:text-accent-text transition-colors truncate">
              {row.course_name || "未命名课程"}
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono text-ink-tertiary tabular-nums">
            <span>{row.course_code || "无代码"}</span>
            {row.teacher && <span className="font-sans truncate">· {row.teacher}</span>}
          </div>
        </button>
        <Badge variant={isCommitted ? "success" : "accent"} size="xs" className="shrink-0">
          {formatCredits(row.credits)} 分
        </Badge>
      </div>

      <div className="mt-1.5 text-[11px] text-ink-tertiary leading-relaxed line-clamp-2">
        <span>{category}</span>
        {row.time_raw && <span> · {row.time_raw}</span>}
        {row.location && <span> · {row.location}</span>}
      </div>

      {(isCommitted ||
        hasConflict ||
        hasFailed ||
        row.is_completed === 1 ||
        row.is_required === 1 ||
        row.is_online === 1 ||
        isDuplicate) && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {isCommitted && (
            <Badge
              variant="success"
              size="xs"
              icon={<CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />}
            >
              正式选定
            </Badge>
          )}
          {hasConflict && (
            <Tooltip content={conflictReasons.join("\n")} side="top">
              <Badge variant="danger" size="xs" dot>
                时间冲突
              </Badge>
            </Tooltip>
          )}
          {hasFailed && (
            <Badge variant="danger" size="xs" dot>
              曾挂科·待重修
            </Badge>
          )}
          {row.is_completed === 1 && (
            <Badge variant="success" size="xs">
              已修过
            </Badge>
          )}
          {row.is_required === 1 && (
            <Badge variant="warning" size="xs">
              必修
            </Badge>
          )}
          {row.is_online === 1 && (
            <Badge variant="info" size="xs">
              网课
            </Badge>
          )}
          {isDuplicate && (
            <Badge variant="warning" size="xs">
              同课多班
            </Badge>
          )}
        </div>
      )}

      <div className="mt-2.5 pt-2 border-t border-line/70 flex items-center justify-between gap-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={committing}
            aria-pressed={isCommitted}
            onClick={onToggleCommitted}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-60",
              isCommitted
                ? "bg-success text-ink-inverse shadow-xs hover:brightness-95"
                : "border border-line-default bg-surface text-ink-secondary hover:border-success-border hover:bg-success-soft/60 hover:text-success-text",
            )}
            title={
              isCommitted
                ? "已正式选定并持久化至本地存储，点击退回纯备选"
                : "转为正式选定并持久化至本地存储"
            }
          >
            {committing ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : isCommitted ? (
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            ) : (
              <BookmarkPlus className="h-3 w-3" aria-hidden="true" />
            )}
            {isCommitted ? "正式选定" : "转为选定"}
          </button>

          <button
            type="button"
            aria-pressed={inTimetable}
            onClick={onToggleTimetable}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors",
              inTimetable
                ? "bg-accent-soft text-accent-text border border-accent-border"
                : "text-ink-tertiary hover:bg-hover hover:text-ink",
            )}
            title="排入或移出周课表"
          >
            {inTimetable ? (
              <CalendarCheck2 className="h-3 w-3" aria-hidden="true" />
            ) : (
              <CalendarPlus className="h-3 w-3" aria-hidden="true" />
            )}
            {inTimetable ? "在课表" : "入课表"}
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          {row.course_code && (
            <button
              type="button"
              onClick={onOpenDetail}
              aria-label={`查看 ${row.course_name} 详情`}
              className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-md text-ink-tertiary hover:bg-hover hover:text-ink transition-colors"
              title="查看详情"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onRemove}
            aria-label={`从备选移出 ${row.course_name}`}
            className="inline-flex h-6.5 w-6.5 items-center justify-center rounded-md text-ink-tertiary hover:bg-danger-soft hover:text-danger-text transition-colors"
            title="移出备选"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
