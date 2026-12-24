import { Archive, CheckCheck, Search } from "lucide-react";
import type { SelectedSortMode, SelectedStatusFilter } from "@/api/types";
import { Button, Tooltip } from "@/components/common";
import { cn } from "@/utils/cn";

export interface CartFilterControlsProps {
  showWorkflowActions: boolean;
  showFilters: boolean;
  hasAnyCommitted: boolean;
  otherTermsCommittedCount?: number;
  committedCount: number;
  uncommittedCount: number;
  committingAll: boolean;
  filterText: string;
  statusFilter: SelectedStatusFilter;
  sortMode: SelectedSortMode;
  onFilterTextChange: (value: string) => void;
  onStatusFilterChange: (value: SelectedStatusFilter) => void;
  onSortModeChange: (value: SelectedSortMode) => void;
  onCommitAll: () => void;
  onOpenArchive: () => void;
}

export function CartFilterControls({
  showWorkflowActions,
  showFilters,
  hasAnyCommitted,
  otherTermsCommittedCount = 0,
  committedCount,
  uncommittedCount,
  committingAll,
  filterText,
  statusFilter,
  sortMode,
  onFilterTextChange,
  onStatusFilterChange,
  onSortModeChange,
  onCommitAll,
  onOpenArchive,
}: CartFilterControlsProps) {
  const archiveTooltip =
    otherTermsCommittedCount > 0 && !hasAnyCommitted
      ? `其他学期还有 ${otherTermsCommittedCount} 门正式选定课程待结课归档，点击选择学期转入已修`
      : otherTermsCommittedCount > 0
        ? `本学期及另 ${otherTermsCommittedCount} 门其他学期选定课程可结课归档至已修台账`
        : "学期结束时将正式选定课程归档至已修课程台账";

  return (
    <>
      {showWorkflowActions && (
        <div className="grid grid-cols-2 gap-1.5">
          <Tooltip
            content="将本方案全部课程转为本学期正式选定并写入数据库"
            side="bottom"
            wrapperClassName="block w-full"
          >
            <Button
              variant="secondary"
              size="xs"
              className="w-full"
              loading={committingAll}
              disabled={uncommittedCount === 0}
              leftIcon={<CheckCheck className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />}
              onClick={onCommitAll}
            >
              全部转为选定
            </Button>
          </Tooltip>

          <Tooltip
            content={archiveTooltip}
            side="bottom"
            wrapperClassName="block w-full"
          >
            <button
              type="button"
              onClick={onOpenArchive}
              className={cn(
                "w-full inline-flex items-center justify-center gap-1 min-h-6.5 px-2 rounded-[6px] text-xs font-medium whitespace-nowrap transition-colors border",
                hasAnyCommitted
                  ? "bg-success-soft text-success-text border-success-border hover:brightness-95"
                  : otherTermsCommittedCount > 0
                    ? "bg-info-soft text-info-text border-info-border hover:brightness-95"
                    : "bg-surface text-ink-secondary border-line-default hover:bg-hover hover:text-ink",
              )}
            >
              <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">结课转入已修</span>
              {otherTermsCommittedCount > 0 && (
                <span
                  className={cn(
                    "inline-flex items-center justify-center rounded-full px-1.5 py-0 text-[10px] font-mono font-semibold leading-4 tabular-nums shrink-0",
                    hasAnyCommitted
                      ? "bg-success/15 text-success-text"
                      : "bg-info/15 text-info-text",
                  )}
                  aria-label={`其他学期待归档 ${otherTermsCommittedCount} 门`}
                >
                  +{otherTermsCommittedCount}
                </span>
              )}
            </button>
          </Tooltip>
        </div>
      )}

      {showFilters && (
        <div className="space-y-1.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filterText}
              onChange={(e) => onFilterTextChange(e.target.value)}
              placeholder="在备选中筛选课程、教师…"
              aria-label="在备选课程中搜索"
              className="h-8 w-full rounded-lg border border-line-default bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted"
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <select
              aria-label="按状态筛选备选课"
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value as SelectedStatusFilter)}
              className="h-7.5 rounded-lg border border-line-default bg-surface px-2 text-xs text-ink-secondary"
            >
              <option value="all">全部状态</option>
              <option value="committed">正式选定 ({committedCount})</option>
              <option value="candidate">纯备选 ({uncommittedCount})</option>
              <option value="timetable">已排课表</option>
              <option value="conflict">冲突</option>
              <option value="completed">已修</option>
              <option value="not_timetable">未排课表</option>
              <option value="required">必修课</option>
              <option value="online">网课</option>
              <option value="no_time">缺少时间</option>
            </select>
            <select
              aria-label="排序备选课"
              value={sortMode}
              onChange={(e) => onSortModeChange(e.target.value as SelectedSortMode)}
              className="h-7.5 rounded-lg border border-line-default bg-surface px-2 text-xs text-ink-secondary"
            >
              <option value="default">选定置顶·默认</option>
              <option value="credits_desc">学分从高到低</option>
              <option value="credits_asc">学分从低到高</option>
              <option value="name">按课程名称</option>
              <option value="time">按上课时间</option>
            </select>
          </div>
        </div>
      )}
    </>
  );
}
