import { AlertTriangle, CheckCircle2, Clock, Pencil, RotateCcw, Trash2, XCircle } from "lucide-react";
import type { CompletedCourseRecord } from "@/api/types";
import { Badge, Button, Card } from "@/components/common";
import { cn } from "@/utils/cn";
import { formatCredits } from "@/utils/course";

export function CompletedStatusBadge({ row }: { row: CompletedCourseRecord }) {
  if (row.is_failed || row.status === "failed") {
    return (
      <Badge variant="danger" size="xs" icon={<XCircle className="h-3 w-3" aria-hidden="true" />}>
        挂科
      </Badge>
    );
  }
  if (row.status === "pending") {
    return (
      <Badge variant="warning" size="xs" icon={<Clock className="h-3 w-3" aria-hidden="true" />}>
        待出分
      </Badge>
    );
  }
  return (
    <Badge variant="success" size="xs" icon={<CheckCircle2 className="h-3 w-3" aria-hidden="true" />}>
      通过
    </Badge>
  );
}

export function CompletedCreditCell({ row }: { row: CompletedCourseRecord }) {
  if (row.is_failed || row.status === "failed") {
    return (
      <span className="inline-flex items-baseline gap-1 font-mono tabular-nums whitespace-nowrap">
        <span className="text-[11px] text-ink-muted line-through">
          {formatCredits(row.credits)}
        </span>
        <strong className="text-xs font-bold text-danger-text">0</strong>
      </span>
    );
  }
  const orig = formatCredits(row.credits);
  const eff = formatCredits(row.effective_credits);
  return (
    <span className="inline-flex items-baseline gap-1 font-mono tabular-nums whitespace-nowrap">
      {orig !== eff && <span className="text-[11px] text-ink-muted">{orig} /</span>}
      <strong className="text-xs font-semibold text-ink">{eff}</strong>
    </span>
  );
}

export interface CompletedCourseMobileListProps {
  rows: CompletedCourseRecord[];
  togglingId: number | null;
  onToggleFailed: (row: CompletedCourseRecord) => void;
  onEdit: (row: CompletedCourseRecord) => void;
  onRequestDelete: (row: CompletedCourseRecord) => void;
  onOpenDetail: (row: CompletedCourseRecord) => void;
}

export function CompletedCourseMobileList({
  rows,
  togglingId,
  onToggleFailed,
  onEdit,
  onRequestDelete,
  onOpenDetail,
}: CompletedCourseMobileListProps) {
  return (
    <div className="md:hidden space-y-2.5">
      {rows.map((row) => {
        const isFailed = row.is_failed || row.status === "failed";
        const isToggling = togglingId === row.id;
        const categoryLabel =
          row.category_norm || (row.is_required === 1 ? "必修" : row.category_raw || "未归类");

        return (
          <Card
            key={row.id}
            padding="sm"
            className={cn("space-y-2.5", isFailed && "border-danger-border bg-danger-soft/20")}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                {row.course_code ? (
                  <button
                    type="button"
                    onClick={() => onOpenDetail(row)}
                    className="text-left text-sm font-semibold text-ink hover:text-accent-text leading-snug"
                  >
                    {row.course_name}
                  </button>
                ) : (
                  <div className="text-sm font-semibold text-ink leading-snug">
                    {row.course_name}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1 text-[11px] text-ink-tertiary">
                  <span className="font-mono tabular-nums">{row.course_code || "无代码"}</span>
                  <span>·</span>
                  <span className="truncate">{row.term || "未知学期"}</span>
                </div>
              </div>
              <CompletedStatusBadge row={row} />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Badge variant={row.is_required === 1 ? "warning" : "neutral"} size="xs">
                {row.is_required === 1 ? "必修" : "选修"}
              </Badge>
              <Badge variant="neutral" size="xs">{categoryLabel}</Badge>
              {row.is_manual && <Badge variant="accent" size="xs">补录</Badge>}
              {row.has_manual_override && !row.is_manual && (
                <Badge variant="info" size="xs">手动调整</Badge>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg bg-subtle/60 px-2.5 py-1.5 text-xs">
              <span className="text-ink-secondary">
                学分：<CompletedCreditCell row={row} />
              </span>
              <span className="text-ink-secondary font-mono tabular-nums">
                成绩：
                <strong className={isFailed ? "text-danger-text" : "text-ink"}>
                  {row.score || "—"}
                </strong>
              </span>
            </div>

            <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-line">
              <Button
                variant={isFailed ? "secondary" : "danger-soft"}
                size="xs"
                loading={isToggling}
                onClick={() => onToggleFailed(row)}
                leftIcon={
                  isFailed ? (
                    <RotateCcw className="h-3 w-3 text-success-text" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  )
                }
              >
                {isFailed ? "取消挂科" : "标为挂科"}
              </Button>
              <Button
                variant="outline"
                size="xs"
                onClick={() => onEdit(row)}
                leftIcon={<Pencil className="h-3 w-3" aria-hidden="true" />}
              >
                编辑
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => onRequestDelete(row)}
                leftIcon={<Trash2 className="h-3 w-3" aria-hidden="true" />}
                className="text-danger-text hover:bg-danger-soft/50"
              >
                删除
              </Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
