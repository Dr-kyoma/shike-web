import { AlertTriangle, Award, CheckCircle2, Clock, Plus, RefreshCw } from "lucide-react";
import type { CompletedCourseStatus, CompletedSummary } from "@/api/types";
import { Badge, Button, Card } from "@/components/common";
import { cn } from "@/utils/cn";
import { formatCredits } from "@/utils/course";

export type CompletedStatusFilter = "all" | CompletedCourseStatus;

export interface CompletedSummaryHeaderProps {
  summary: CompletedSummary;
  activeStatus: CompletedStatusFilter;
  loading: boolean;
  onSelectStatus: (status: CompletedStatusFilter) => void;
  onRefresh: () => void;
  onOpenCreate: () => void;
}

export function CompletedSummaryHeader({
  summary,
  activeStatus,
  loading,
  onSelectStatus,
  onRefresh,
  onOpenCreate,
}: CompletedSummaryHeaderProps) {
  const hasFailed = summary.failed_count > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-ink">已修课程与挂科管理</h2>
            {hasFailed && (
              <Badge
                variant="danger"
                size="xs"
                icon={<AlertTriangle className="h-3 w-3" aria-hidden="true" />}
              >
                {summary.failed_count} 门挂科未获学分
              </Badge>
            )}
          </div>
          <p className="text-xs text-ink-tertiary mt-0.5">
            管理全部已修成绩记录，一键标记挂科即时同步毕业学分扣减与查选课重修提示
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="xs"
            loading={loading}
            onClick={onRefresh}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            刷新
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={onOpenCreate}
            leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            手动补录课程
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => onSelectStatus("all")}
          aria-pressed={activeStatus === "all"}
          className="text-left rounded-xl focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Card
            padding="md"
            className={cn(
              "h-full flex flex-col justify-between min-w-0 transition-colors",
              activeStatus === "all"
                ? "border-accent-border bg-accent-soft/25"
                : "hover:border-line-default",
            )}
          >
            <div className="flex items-center justify-between gap-1 text-xs text-ink-tertiary">
              <span className="truncate">已修总门数</span>
              <Award className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
            </div>
            <strong className="text-2xl font-bold font-mono tabular-nums text-ink mt-1.5">
              {summary.total_courses}
            </strong>
            <span className="text-[11px] text-ink-muted mt-1 truncate tabular-nums">
              原修 {formatCredits(summary.total_attempted_credits)} 学分
            </span>
          </Card>
        </button>

        <Card padding="md" className="h-full flex flex-col justify-between min-w-0">
          <span className="text-xs text-ink-tertiary truncate">实得总学分</span>
          <strong className="text-2xl font-bold font-mono tabular-nums text-accent-text mt-1.5">
            {formatCredits(summary.total_earned_credits)}
          </strong>
          <span className="text-[11px] text-ink-muted mt-1 truncate tabular-nums">
            必修 {formatCredits(summary.required_credits)} · 选修 {formatCredits(summary.elective_credits)}
          </span>
        </Card>

        <button
          type="button"
          onClick={() => onSelectStatus(activeStatus === "passed" ? "all" : "passed")}
          aria-pressed={activeStatus === "passed"}
          className="text-left rounded-xl focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Card
            padding="md"
            className={cn(
              "h-full flex flex-col justify-between min-w-0 transition-colors",
              activeStatus === "passed"
                ? "border-success-border bg-success-soft/35"
                : "hover:border-success-border/60",
            )}
          >
            <div className="flex items-center justify-between gap-1 text-xs text-ink-tertiary">
              <span className="truncate">通过门数</span>
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
            </div>
            <strong className="text-2xl font-bold font-mono tabular-nums text-success-text mt-1.5">
              {summary.passed_count}
            </strong>
            <span className="text-[11px] text-success-text/80 mt-1 truncate">
              有效计入毕业学分
            </span>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => onSelectStatus(activeStatus === "failed" ? "all" : "failed")}
          aria-pressed={activeStatus === "failed"}
          className="text-left rounded-xl focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Card
            padding="md"
            className={cn(
              "h-full flex flex-col justify-between min-w-0 transition-colors",
              hasFailed
                ? activeStatus === "failed"
                  ? "border-danger bg-danger-soft/65 shadow-xs"
                  : "border-danger-border bg-danger-soft/35 hover:bg-danger-soft/50"
                : activeStatus === "failed"
                  ? "border-danger-border bg-danger-soft/25"
                  : "hover:border-line-default",
            )}
          >
            <div className="flex items-center justify-between gap-1 text-xs text-danger-text font-medium">
              <span className="truncate">挂科门数</span>
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-danger" aria-hidden="true" />
            </div>
            <strong className="text-2xl font-bold font-mono tabular-nums text-danger-text mt-1.5">
              {summary.failed_count}
            </strong>
            <span className="text-[11px] font-medium text-danger-text/90 mt-1 truncate tabular-nums">
              未获 {formatCredits(summary.failed_credits)} 学分
            </span>
          </Card>
        </button>

        <button
          type="button"
          onClick={() => onSelectStatus(activeStatus === "pending" ? "all" : "pending")}
          aria-pressed={activeStatus === "pending"}
          className="col-span-2 sm:col-span-1 text-left rounded-xl focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Card
            padding="md"
            className={cn(
              "h-full flex flex-col justify-between min-w-0 transition-colors",
              activeStatus === "pending"
                ? "border-warning-border bg-warning-soft/35"
                : "hover:border-warning-border/60",
            )}
          >
            <div className="flex items-center justify-between gap-1 text-xs text-ink-tertiary">
              <span className="truncate">待出分门数</span>
              <Clock className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
            </div>
            <strong className="text-2xl font-bold font-mono tabular-nums text-warning-text mt-1.5">
              {summary.pending_count}
            </strong>
            <span className="text-[11px] text-ink-muted mt-1 truncate">
              在修 / 成绩未录入
            </span>
          </Card>
        </button>
      </div>
    </div>
  );
}
