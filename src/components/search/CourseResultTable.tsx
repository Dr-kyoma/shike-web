import { useId } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, Check, Pin, Plus } from "lucide-react";
import type { CourseSearchRow, SearchSortBy } from "@/api/types";
import { Badge, Button, Tooltip } from "@/components/common";
import { cn } from "@/utils/cn";
import { courseCategory, formatCredits } from "@/utils/course";
import { ConflictBadge } from "./ConflictBadge";

export interface CourseResultTableProps {
  rows: CourseSearchRow[];
  sortBy: SearchSortBy;
  sortDir: "asc" | "desc";
  selectedKeys: Set<string>;
  hasSelectionContext: boolean;
  onSort: (column: SearchSortBy) => void;
  onToggleSelect: (row: CourseSearchRow) => void;
  onOpenDetail: (row: CourseSearchRow) => void;
  onHoverRow: (row: CourseSearchRow | null) => void;
}

interface ColumnDef {
  id: string;
  label: string;
  sortKey?: SearchSortBy;
  widthClass?: string;
  align?: "left" | "right";
  stickyRight?: boolean;
}

const COLUMNS: ColumnDef[] = [
  { id: "name", label: "课程", sortKey: "course_name", widthClass: "min-w-[164px]" },
  { id: "credits", label: "学分", sortKey: "credits", widthClass: "w-[64px]" },
  { id: "category", label: "毕业板块", sortKey: "category_norm", widthClass: "w-[144px]" },
  { id: "teacher", label: "教师", sortKey: "teacher", widthClass: "w-[66px]" },
  { id: "time", label: "时间 / 地点", sortKey: "time", widthClass: "w-[126px]" },
  { id: "conflict", label: "冲突", widthClass: "w-[90px]" },
  { id: "actions", label: "操作", widthClass: "w-[84px]", align: "right", stickyRight: true },
];

export function CourseResultTable({
  rows,
  sortBy,
  sortDir,
  selectedKeys,
  hasSelectionContext,
  onSort,
  onToggleSelect,
  onOpenDetail,
  onHoverRow,
}: CourseResultTableProps) {
  const captionId = useId();

  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby={captionId}
      className="relative overflow-x-auto rounded-xl border border-line bg-surface shadow-[var(--shadow-xs)] custom-scroll focus-visible:outline-2 focus-visible:outline-accent"
    >
      <table className="w-full min-w-[738px] table-fixed border-separate border-spacing-0 text-left text-[13px]">
        <caption id={captionId} className="visually-hidden">
          课程检索结果列表，点击列标题可排序，点击行可查看课程详情
        </caption>
        <thead className="sticky top-0 z-10 bg-subtle">
          <tr>
            {COLUMNS.map((col) => {
              const isSorted = Boolean(col.sortKey && sortBy === col.sortKey);
              const ariaSort = isSorted
                ? sortDir === "asc"
                  ? "ascending"
                  : "descending"
                : undefined;

              return (
                <th
                  key={col.id}
                  scope="col"
                  aria-sort={ariaSort}
                  className={cn(
                    "border-b border-line text-xs font-semibold text-ink-secondary whitespace-nowrap",
                    col.widthClass,
                    col.sortKey ? "p-0" : "px-2.5 py-2.5",
                    col.align === "right" && "text-right",
                    col.stickyRight && "sticky right-0 z-20 bg-subtle shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.12)]",
                  )}
                >
                  {col.sortKey ? (
                    <button
                      type="button"
                      aria-description="Sortable"
                      onClick={() => onSort(col.sortKey!)}
                      className={cn(
                        "flex w-full min-h-[34px] items-center gap-1 px-2.5 py-2 text-xs font-semibold transition-colors",
                        "hover:bg-hover hover:text-ink",
                        isSorted ? "text-accent-text" : "text-ink-secondary",
                      )}
                    >
                      <span className="truncate">{col.label}</span>
                      <span aria-hidden="true" className="shrink-0">
                        {isSorted ? (
                          sortDir === "asc" ? (
                            <ArrowUp className="h-3 w-3" />
                          ) : (
                            <ArrowDown className="h-3 w-3" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 opacity-40" />
                        )}
                      </span>
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody className="divide-y divide-line">
          {rows.map((row) => {
            const selected = selectedKeys.has(row.key);
            const category = courseCategory(row);
            const curriculumCategory = (row.curriculum_category_norm || "").trim();
            const hasDualCategory = Boolean(
              curriculumCategory &&
                row.category_norm &&
                curriculumCategory !== row.category_norm,
            );
            const dualTooltip = hasDualCategory
              ? `本班次按「${row.category_norm}」开课，在你的培养方案中归属「${curriculumCategory}」，筛选任一板块均可命中`
              : "";
            const isConflict = Boolean(row.conflict?.has_conflict);

            const stickyCellBg = selected
              ? "bg-indigo-50 dark:bg-[#19203a] group-hover:bg-indigo-100 dark:group-hover:bg-[#1f2848]"
              : isConflict
                ? "bg-rose-50 dark:bg-[#271522] group-hover:bg-rose-100 dark:group-hover:bg-[#31192a]"
                : "bg-surface group-hover:bg-hover";

            return (
              <tr
                key={row.key}
                onClick={() => onOpenDetail(row)}
                onMouseEnter={() => onHoverRow(row)}
                onMouseLeave={() => onHoverRow(null)}
                className={cn(
                  "group cursor-pointer transition-colors duration-100",
                  selected
                    ? "bg-accent-soft/45 hover:bg-accent-soft/70"
                    : isConflict
                      ? "bg-danger-soft/20 hover:bg-danger-soft/35"
                      : "hover:bg-hover/65",
                )}
              >
                {/* Course Name + Code + Status Badges */}
                <td className="px-2.5 py-2.5 align-top">
                  <div className="min-w-0 space-y-1">
                    <div
                      className="font-medium text-ink group-hover:text-accent-text transition-colors truncate"
                      title={row.course_name || "未命名课程"}
                    >
                      {row.course_name || "未命名课程"}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-mono text-[11px] text-ink-tertiary tabular-nums">
                        {row.course_code || "无代码"}
                      </span>
                      {row.is_completed === 1 && (
                        <Badge variant="success" size="xs" className="px-1.5 py-0 text-[10px]">
                          已修
                        </Badge>
                      )}
                      {row.has_failed === 1 && row.is_completed === 0 && (
                        <Badge
                          variant="danger"
                          size="xs"
                          icon={<AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />}
                          className="px-1.5 py-0 text-[10px]"
                        >
                          曾挂科·待重修
                        </Badge>
                      )}
                      {row.is_committed_active === 1 && (
                        <Tooltip
                          content={
                            row.committed_terms
                              ? `已在 ${row.committed_terms} 正式选定（未结课）`
                              : "已正式选定（未结课）"
                          }
                          side="right"
                          className="w-max max-w-[260px]"
                        >
                          <Badge
                            variant="info"
                            size="xs"
                            icon={<Pin className="h-2.5 w-2.5" aria-hidden="true" />}
                            className="px-1.5 py-0 text-[10px] cursor-help"
                          >
                            已选定·在修
                          </Badge>
                        </Tooltip>
                      )}
                      {row.is_required === 1 && (
                        <Badge variant="warning" size="xs" className="px-1.5 py-0 text-[10px]">
                          必修
                        </Badge>
                      )}
                      {row.is_online === 1 && (
                        <Badge variant="info" size="xs" className="px-1.5 py-0 text-[10px]">
                          网课
                        </Badge>
                      )}
                      {row.is_offered_this_term === 0 && (
                        <Badge variant="outline" size="xs" className="px-1.5 py-0 text-[10px]">
                          非本学期
                        </Badge>
                      )}
                    </div>
                    {row.admin_class && (
                      <div
                        className="text-[11px] text-ink-muted truncate"
                        title={row.admin_class}
                      >
                        {row.admin_class}
                      </div>
                    )}
                  </div>
                </td>

                {/* Credits */}
                <td className="px-2.5 py-2.5 align-middle font-mono font-semibold text-accent-text tabular-nums whitespace-nowrap">
                  {formatCredits(row.credits)}
                </td>

                {/* Graduation Category */}
                <td className="px-2 py-2.5 align-middle">
                  <div className="flex flex-col items-start gap-1 min-w-0 max-w-full">
                    <Badge
                      variant="neutral"
                      size="xs"
                      className="max-w-full"
                      title={category}
                    >
                      {category}
                    </Badge>
                    {hasDualCategory && (
                      <Tooltip
                        content={dualTooltip}
                        side="right"
                        wrapperClassName="block max-w-full"
                        className="w-60 whitespace-normal text-left leading-relaxed"
                      >
                        <Badge
                          variant="accent"
                          size="xs"
                          className="max-w-full px-1.5 py-0 text-[10px] cursor-help"
                          title={dualTooltip}
                        >
                          方案: {curriculumCategory}
                        </Badge>
                      </Tooltip>
                    )}
                  </div>
                </td>

                {/* Teacher */}
                <td
                  className="px-2.5 py-2.5 align-middle text-xs text-ink-secondary truncate"
                  title={row.teacher}
                >
                  {row.teacher || "—"}
                </td>

                {/* Time & Location Stacked */}
                <td className="px-2.5 py-2.5 align-middle">
                  <div className="min-w-0 space-y-0.5">
                    <div
                      className="text-xs text-ink-secondary truncate tabular-nums"
                      title={row.time_raw || "暂无固定排课时间"}
                    >
                      {row.time_raw || (row.is_online === 1 ? "线上自主学习" : "—")}
                    </div>
                    <div
                      className="text-[11px] text-ink-tertiary truncate"
                      title={row.location || "未安排地点"}
                    >
                      {row.location || "—"}
                    </div>
                  </div>
                </td>

                {/* Conflict Badge */}
                <td className="px-1.5 py-2.5 align-middle">
                  <ConflictBadge
                    conflict={row.conflict}
                    hasSelectionContext={hasSelectionContext}
                    compact
                  />
                </td>

                {/* Sticky Action Button */}
                <td
                  className={cn(
                    "sticky right-0 z-10 px-2 py-2.5 align-middle text-right whitespace-nowrap transition-colors",
                    "shadow-[-6px_0_10px_-6px_rgba(15,23,42,0.1)]",
                    stickyCellBg,
                  )}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Button
                    variant={selected ? "subtle" : "primary"}
                    size="xs"
                    onClick={() => onToggleSelect(row)}
                    leftIcon={
                      selected ? (
                        <Check className="h-3 w-3 text-success-text" aria-hidden="true" />
                      ) : (
                        <Plus className="h-3 w-3" aria-hidden="true" />
                      )
                    }
                    className={cn("px-2", selected && "border-accent-border text-accent-text")}
                  >
                    {selected ? "已选" : "备选"}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
