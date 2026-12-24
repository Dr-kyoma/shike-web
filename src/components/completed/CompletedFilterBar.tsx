import { RotateCcw, Search, X, Zap } from "lucide-react";
import type { CompletedFilterOptions, CompletedSummary } from "@/api/types";
import { Badge, Button, Card } from "@/components/common";
import { cn } from "@/utils/cn";
import { formatCredits } from "@/utils/course";
import type { CompletedStatusFilter } from "./CompletedSummaryHeader";

export interface CompletedFilterBarProps {
  term: string;
  categoryNorm: string;
  status: CompletedStatusFilter;
  keyword: string;
  filterOptions: CompletedFilterOptions;
  summary: CompletedSummary;
  filteredSummary: CompletedSummary;
  queryMs?: number;
  onChangeTerm: (term: string) => void;
  onChangeCategory: (category: string) => void;
  onChangeStatus: (status: CompletedStatusFilter) => void;
  onChangeKeyword: (keyword: string) => void;
  onReset: () => void;
}

export function CompletedFilterBar({
  term,
  categoryNorm,
  status,
  keyword,
  filterOptions,
  summary,
  filteredSummary,
  queryMs,
  onChangeTerm,
  onChangeCategory,
  onChangeStatus,
  onChangeKeyword,
  onReset,
}: CompletedFilterBarProps) {
  const hasFilters = Boolean(term || categoryNorm || status !== "all" || keyword.trim());

  const statusTabs: Array<{
    id: CompletedStatusFilter;
    label: string;
    count: number;
    tone: "accent" | "success" | "danger" | "warning";
  }> = [
    { id: "all", label: "全部", count: summary.total_courses, tone: "accent" },
    { id: "passed", label: "通过", count: summary.passed_count, tone: "success" },
    { id: "failed", label: "挂科", count: summary.failed_count, tone: "danger" },
    { id: "pending", label: "待出分", count: summary.pending_count, tone: "warning" },
  ];

  const pillClasses = (active: boolean, tone: "accent" | "success" | "danger" | "warning", count: number) => {
    if (active) {
      if (tone === "danger") return "border-danger-border bg-danger-soft text-danger-text font-semibold";
      if (tone === "success") return "border-success-border bg-success-soft text-success-text font-semibold";
      if (tone === "warning") return "border-warning-border bg-warning-soft text-warning-text font-semibold";
      return "border-accent-border bg-accent-soft text-accent-text font-semibold";
    }
    if (tone === "danger" && count > 0) {
      return "border-danger-border/60 bg-danger-soft/20 text-danger-text hover:bg-danger-soft/45";
    }
    return "border-line bg-surface text-ink-secondary hover:border-line-default hover:bg-hover hover:text-ink";
  };

  return (
    <Card elevated padding="md" className="space-y-3">
      {/* Row 1: Status quick pills + live result count */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="按课程通过状态筛选"
          className="chip-scroller gap-1.5 w-full sm:w-auto sm:flex-wrap sm:overflow-visible"
        >
          {statusTabs.map((tab) => {
            const active = status === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeStatus(tab.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors select-none",
                  pillClasses(active, tab.tone, tab.count),
                )}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-85">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary tabular-nums">
          <span>
            当前筛选 <strong className="text-ink">{filteredSummary.total_courses}</strong> 门 · 实得{" "}
            <strong className="text-accent-text">{formatCredits(filteredSummary.total_earned_credits)}</strong> 分
          </span>
          {typeof queryMs === "number" && (
            <Badge
              variant="success"
              size="xs"
              icon={<Zap className="h-2.5 w-2.5" aria-hidden="true" />}
              className="font-mono"
            >
              {queryMs.toFixed(1)} ms
            </Badge>
          )}
        </div>
      </div>

      {/* Row 2: Term select + Category select + Keyword search */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
        <div className="sm:col-span-4 space-y-1">
          <label htmlFor="completed-term-filter" className="block text-[11px] font-medium text-ink-tertiary">
            所属学期
          </label>
          <select
            id="completed-term-filter"
            value={term}
            onChange={(e) => onChangeTerm(e.target.value)}
            className="w-full h-9 rounded-lg border border-line-default bg-surface px-2.5 text-xs text-ink"
          >
            <option value="">全部学期</option>
            {filterOptions.terms.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3 space-y-1">
          <label htmlFor="completed-cat-filter" className="block text-[11px] font-medium text-ink-tertiary">
            毕业板块
          </label>
          <select
            id="completed-cat-filter"
            value={categoryNorm}
            onChange={(e) => onChangeCategory(e.target.value)}
            className="w-full h-9 rounded-lg border border-line-default bg-surface px-2.5 text-xs text-ink"
          >
            <option value="">全部板块</option>
            {filterOptions.categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-5 flex items-center gap-2">
          <div className="relative flex-1">
            <label htmlFor="completed-keyword-input" className="block text-[11px] font-medium text-ink-tertiary mb-1">
              搜索课程名或代码
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-tertiary"
                aria-hidden="true"
              />
              <input
                id="completed-keyword-input"
                type="search"
                value={keyword}
                onChange={(e) => onChangeKeyword(e.target.value)}
                placeholder="输入课程名称、代码或原始类别..."
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="w-full h-9 rounded-lg border border-line-default bg-surface pl-8 pr-8 text-xs text-ink placeholder:text-ink-muted focus:border-accent"
              />
              {keyword && (
                <button
                  type="button"
                  onClick={() => onChangeKeyword("")}
                  aria-label="清空搜索关键词"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-tertiary hover:bg-hover hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onReset}
              leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
              className="mt-5 shrink-0"
            >
              重置
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
