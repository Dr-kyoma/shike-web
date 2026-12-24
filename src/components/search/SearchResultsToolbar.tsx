import { Copy, Download, History, LayoutGrid, List, Sparkles } from "lucide-react";
import type { RecentViewedCourse, ResultViewMode, SearchResultStats } from "@/api/types";
import { Badge, Button } from "@/components/common";
import { cn } from "@/utils/cn";
import { valueText } from "@/utils/course";

export function SearchRecentChips({
  recentSearches,
  recentViewed,
  onSelectSearch,
  onClearSearches,
  onSelectViewed,
  onClearViewed,
}: {
  recentSearches: string[];
  recentViewed: RecentViewedCourse[];
  onSelectSearch: (kw: string) => void;
  onClearSearches: () => void;
  onSelectViewed: (code: string) => void;
  onClearViewed: () => void;
}) {
  if (recentSearches.length === 0 && recentViewed.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 border-t border-line text-xs">
      {recentSearches.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-ink-tertiary">
            <History className="h-3 w-3" aria-hidden="true" />
            最近搜索
          </span>
          {recentSearches.map((kw) => (
            <button
              key={kw}
              type="button"
              onClick={() => onSelectSearch(kw)}
              className="rounded-md bg-subtle px-2 py-0.5 text-ink-secondary hover:bg-hover hover:text-ink transition-colors"
            >
              {kw}
            </button>
          ))}
          <button
            type="button"
            onClick={onClearSearches}
            className="text-[11px] text-ink-muted hover:text-ink px-1"
          >
            清空
          </button>
        </div>
      )}

      {recentViewed.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-ink-tertiary">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            最近查看
          </span>
          {recentViewed.map((item) => (
            <button
              key={item.code}
              type="button"
              onClick={() => onSelectViewed(item.code)}
              className="rounded-md border border-line bg-surface px-2 py-0.5 text-ink-secondary hover:border-accent-border hover:text-accent-text transition-colors"
            >
              {valueText(item.name) || item.code}
            </button>
          ))}
          <button
            type="button"
            onClick={onClearViewed}
            className="text-[11px] text-ink-muted hover:text-ink px-1"
          >
            清空
          </button>
        </div>
      )}
    </div>
  );
}

export function SearchResultsToolbar({
  total,
  stats,
  resultView,
  onChangeView,
  onCopySummary,
  onExportCsv,
}: {
  total: number;
  stats: SearchResultStats | undefined;
  resultView: ResultViewMode;
  onChangeView: (view: ResultViewMode) => void;
  onCopySummary: () => void;
  onExportCsv: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-sm font-semibold text-ink">查询结果</span>
        {stats && (
          <>
            <Badge variant="neutral" size="sm">
              班次 <strong className="text-ink ml-0.5">{total}</strong>
            </Badge>
            <Badge variant="neutral" size="sm">
              去重课程 <strong className="text-ink ml-0.5">{stats.result_courses}</strong>
            </Badge>
            <Badge variant="success" size="sm">已修 {stats.completed_courses}</Badge>
            {stats.failed_courses > 0 && (
              <Badge variant="danger" size="sm">曾挂科 {stats.failed_courses}</Badge>
            )}
            <Badge variant="warning" size="sm">必修 {stats.required_courses}</Badge>
            <Badge variant="info" size="sm">网课 {stats.online_courses}</Badge>
            {stats.hidden_conflict_rows > 0 && (
              <Badge variant="danger" size="sm">已滤除 {stats.hidden_conflict_rows} 条冲突</Badge>
            )}
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="结果展示视图"
          className="inline-flex rounded-lg border border-line bg-subtle p-0.5"
        >
          <button
            type="button"
            aria-pressed={resultView === "table"}
            onClick={() => onChangeView("table")}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              resultView === "table"
                ? "bg-surface text-ink shadow-xs"
                : "text-ink-secondary hover:text-ink",
            )}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            表格
          </button>
          <button
            type="button"
            aria-pressed={resultView === "card"}
            onClick={() => onChangeView("card")}
            className={cn(
              "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              resultView === "card"
                ? "bg-surface text-ink shadow-xs"
                : "text-ink-secondary hover:text-ink",
            )}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            卡片
          </button>
        </div>

        <Button
          variant="secondary"
          size="xs"
          onClick={onCopySummary}
          leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          复制摘要
        </Button>
        <Button
          variant="secondary"
          size="xs"
          onClick={onExportCsv}
          leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          导出 CSV
        </Button>
      </div>
    </div>
  );
}
