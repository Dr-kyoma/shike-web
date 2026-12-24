import { CheckCircle2 } from "lucide-react";
import type { GraduationRequirementItem, GraduationSummary } from "@/api/types";
import { Badge, Card } from "@/components/common";
import { cn } from "@/utils/cn";
import { formatCredits } from "@/utils/course";

export interface CreditProgressRingProps {
  summary: GraduationSummary;
  requirements: GraduationRequirementItem[];
}

export function CreditProgressRing({ summary, requirements }: CreditProgressRingProps) {
  const overallPct = Math.round(Math.min(100, Math.max(0, summary.overall_progress_ratio * 100)));
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const totalReq = Math.max(0.001, summary.total_required_credits);

  // Per-bucket clamped cumulative credits ensure over-credited buckets never distort the ring
  const clampedCompletedSum = requirements.reduce(
    (acc, r) => acc + Math.min(r.required_credits, Math.max(0, r.completed_credits)),
    0,
  );
  const clampedLockedSum = requirements.reduce(
    (acc, r) =>
      acc +
      Math.min(
        r.required_credits,
        Math.max(0, r.completed_credits) + Math.max(0, r.committed_credits),
      ),
    0,
  );
  const clampedProjectedSum = requirements.reduce(
    (acc, r) =>
      acc +
      Math.min(
        r.required_credits,
        Math.max(0, r.completed_credits) +
          Math.max(0, r.committed_credits) +
          Math.max(0, r.selected_credits),
      ),
    0,
  );

  const completedDash = Math.min(1, clampedCompletedSum / totalReq) * circumference;
  const lockedDash = Math.min(1, clampedLockedSum / totalReq) * circumference;
  const projectedDash = Math.min(1, clampedProjectedSum / totalReq) * circumference;

  const hasCompletedArc = completedDash > 0.05;
  const hasCommittedArc = lockedDash - completedDash > 0.05;
  const hasSelectedArc = projectedDash - lockedDash > 0.05;

  const committedCompletedCount = summary.committed_completed_requirements ?? 0;
  const willCompleteCount = summary.will_complete_requirements ?? 0;
  const combinedFutureCompleted = committedCompletedCount + willCompleteCount;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <Card elevated padding="md" className="lg:col-span-6 flex flex-col sm:flex-row items-center gap-4 sm:gap-5">
        <div className="relative h-28 w-28 sm:h-32 sm:w-32 shrink-0">
          <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90" aria-hidden="true">
            {/* Base track */}
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke="var(--bg-subtle)"
              strokeWidth="12"
            />
            {/* Tier 3: Selected / Candidate (Indigo #6366f1) */}
            {hasSelectedArc && (
              <circle
                cx="64"
                cy="64"
                r={radius}
                fill="none"
                stroke="#6366f1"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={`${projectedDash} ${circumference}`}
                className="transition-all duration-500"
              />
            )}
            {/* Tier 2: Committed / Active Across Terms (Cyan/Sky #0ea5e9) */}
            {hasCommittedArc && (
              <circle
                cx="64"
                cy="64"
                r={radius}
                fill="none"
                stroke="#0ea5e9"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={`${lockedDash} ${circumference}`}
                className="transition-all duration-500"
              />
            )}
            {/* Tier 1: Completed Grades (Emerald #10b981) */}
            {hasCompletedArc && (
              <circle
                cx="64"
                cy="64"
                r={radius}
                fill="none"
                stroke="#10b981"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={`${completedDash} ${circumference}`}
                className="transition-all duration-500"
              />
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-ink leading-none">
              {overallPct}%
            </span>
            <span className="text-[11px] text-ink-tertiary mt-1">预计达成</span>
          </div>
        </div>

        <div className="w-full min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {summary.total_remaining_credits > 0 ? (
              <Badge variant="warning" size="md">
                仍需补齐 {formatCredits(summary.total_remaining_credits)} 学分
              </Badge>
            ) : (
              <Badge
                variant="success"
                size="md"
                icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                全部板块学分已达标
              </Badge>
            )}
            {summary.has_any_manual_override && (
              <Badge variant="accent" size="xs">
                含手动校准
              </Badge>
            )}
          </div>

          <dl className="space-y-1.5 text-xs tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-ink-secondary whitespace-nowrap">
                <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                已修学分
              </dt>
              <dd className="font-mono font-semibold text-success-text whitespace-nowrap">
                {formatCredits(summary.total_completed_credits)} 分
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-ink-secondary whitespace-nowrap">
                <span className="h-2 w-2 rounded-full bg-sky-500 shrink-0" aria-hidden="true" />
                正式选定·在修
              </dt>
              <dd className="font-mono font-semibold text-info-text whitespace-nowrap">
                +{formatCredits(summary.total_committed_credits)} 分
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="flex items-center gap-1.5 text-ink-secondary whitespace-nowrap">
                <span className="h-2 w-2 rounded-full bg-indigo-500 shrink-0" aria-hidden="true" />
                当前备选拟修
              </dt>
              <dd className="font-mono font-semibold text-accent-text whitespace-nowrap">
                +{formatCredits(summary.total_selected_credits)} 分
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-line">
              <dt className="text-ink-tertiary whitespace-nowrap">毕业要求总计</dt>
              <dd className="font-mono font-semibold text-ink whitespace-nowrap">
                {formatCredits(summary.total_required_credits)} 分
              </dd>
            </div>
          </dl>
        </div>
      </Card>

      <div className="lg:col-span-6 grid grid-cols-2 gap-3">
        <Card padding="md" className="flex flex-col justify-between min-w-0">
          <span className="text-xs text-ink-tertiary whitespace-nowrap truncate">考核板块总数</span>
          <strong className="text-2xl font-bold font-mono tabular-nums text-ink mt-1.5">
            {summary.total_requirements}
          </strong>
          <span className="text-[11px] text-ink-muted mt-1 whitespace-nowrap truncate">
            培养方案模块
          </span>
        </Card>

        <Card padding="md" className="flex flex-col justify-between min-w-0">
          <span className="text-xs text-ink-tertiary whitespace-nowrap truncate">已修满足</span>
          <strong className="text-2xl font-bold font-mono tabular-nums text-success-text mt-1.5">
            {summary.completed_requirements}
          </strong>
          <span className="text-[11px] text-success-text/80 mt-1 whitespace-nowrap truncate">
            成绩单已修齐
          </span>
        </Card>

        <Card padding="md" className="flex flex-col justify-between min-w-0">
          <span className="text-xs text-ink-tertiary whitespace-nowrap truncate">
            选定+备选后满足
          </span>
          <strong
            className={cn(
              "text-2xl font-bold font-mono tabular-nums mt-1.5",
              committedCompletedCount > 0 && willCompleteCount === 0
                ? "text-info-text"
                : "text-accent-text",
            )}
          >
            {combinedFutureCompleted}
          </strong>
          <span className="text-[11px] text-ink-secondary mt-1 whitespace-nowrap truncate tabular-nums">
            选定满足 {committedCompletedCount} · 备选补齐 {willCompleteCount}
          </span>
        </Card>

        <Card padding="md" className="flex flex-col justify-between min-w-0">
          <span className="text-xs text-ink-tertiary whitespace-nowrap truncate">仍缺学分板块</span>
          <strong className="text-2xl font-bold font-mono tabular-nums text-danger-text mt-1.5">
            {summary.missing_requirements}
          </strong>
          <span className="text-[11px] text-danger-text/80 mt-1 whitespace-nowrap truncate">
            一键去选补差
          </span>
        </Card>
      </div>
    </div>
  );
}
