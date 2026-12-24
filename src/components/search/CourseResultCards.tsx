import { AlertTriangle, Check, Clock, MapPin, Pin, Plus, User } from "lucide-react";
import type { CourseSearchRow } from "@/api/types";
import { Badge, Button, Card, Tooltip } from "@/components/common";
import { cn } from "@/utils/cn";
import { courseCategory, formatCredits } from "@/utils/course";
import { ConflictBadge } from "./ConflictBadge";

export interface CourseResultCardsProps {
  rows: CourseSearchRow[];
  selectedKeys: Set<string>;
  hasSelectionContext: boolean;
  onToggleSelect: (row: CourseSearchRow) => void;
  onOpenDetail: (row: CourseSearchRow) => void;
  onHoverRow: (row: CourseSearchRow | null) => void;
}

export function CourseResultCards({
  rows,
  selectedKeys,
  hasSelectionContext,
  onToggleSelect,
  onOpenDetail,
  onHoverRow,
}: CourseResultCardsProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3">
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

        return (
          <Card
            key={row.key}
            interactive
            onClick={() => onOpenDetail(row)}
            onMouseEnter={() => onHoverRow(row)}
            onMouseLeave={() => onHoverRow(null)}
            className={cn(
              "flex flex-col justify-between p-3.5 sm:p-4 cursor-pointer gap-3 min-w-0",
              selected && "border-accent-border bg-accent-soft/25",
              !selected && isConflict && "border-danger-border/70",
            )}
          >
            <div className="space-y-2.5 min-w-0">
              {/* Top Row: Code + Credits */}
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="font-mono text-xs text-ink-tertiary tabular-nums truncate">
                  {row.course_code || "无代码"}
                </span>
                <Badge variant="accent" size="xs" className="font-mono shrink-0">
                  {formatCredits(row.credits)} 学分
                </Badge>
              </div>

              {/* Title & Class */}
              <div className="min-w-0">
                <h3 className="text-[15px] sm:text-sm font-semibold text-ink leading-snug line-clamp-2">
                  {row.course_name || "未命名课程"}
                </h3>
                {row.admin_class && (
                  <p className="text-[11px] text-ink-tertiary mt-0.5 truncate">
                    {row.admin_class}
                  </p>
                )}
              </div>

              {/* Badges */}
              <div className="flex flex-wrap gap-1.5">
                <Badge variant="neutral" size="xs">{category}</Badge>
                {hasDualCategory && (
                  <Tooltip
                    content={dualTooltip}
                    side="top"
                    className="w-60 whitespace-normal text-left leading-relaxed"
                  >
                    <Badge
                      variant="accent"
                      size="xs"
                      className="cursor-help"
                      title={dualTooltip}
                    >
                      方案: {curriculumCategory}
                    </Badge>
                  </Tooltip>
                )}
                {row.is_completed === 1 && <Badge variant="success" size="xs">已修</Badge>}
                {row.has_failed === 1 && row.is_completed === 0 && (
                  <Badge
                    variant="danger"
                    size="xs"
                    icon={<AlertTriangle className="h-3 w-3" aria-hidden="true" />}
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
                    side="top"
                    className="w-max max-w-[240px]"
                  >
                    <Badge
                      variant="info"
                      size="xs"
                      icon={<Pin className="h-3 w-3" aria-hidden="true" />}
                      className="cursor-help"
                    >
                      已选定·在修
                    </Badge>
                  </Tooltip>
                )}
                {row.is_required === 1 && <Badge variant="warning" size="xs">必修</Badge>}
                {row.is_online === 1 && <Badge variant="info" size="xs">网课</Badge>}
                {row.is_offered_this_term === 0 && (
                  <Badge variant="outline" size="xs">非本学期</Badge>
                )}
              </div>

              {/* Metadata */}
              <dl className="grid grid-cols-1 gap-1.5 rounded-lg bg-subtle/60 px-3 py-2 text-xs text-ink-secondary">
                <div className="flex items-center gap-2 min-w-0">
                  <User className="h-3.5 w-3.5 shrink-0 text-ink-tertiary" aria-hidden="true" />
                  <span className="truncate">{row.teacher || "教师未注明"}</span>
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-ink-tertiary" aria-hidden="true" />
                  <span className="truncate tabular-nums" title={row.time_raw}>
                    {row.time_raw || (row.is_online === 1 ? "线上自主学习" : "无明确排课时间")}
                  </span>
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-ink-tertiary" aria-hidden="true" />
                  <span className="truncate" title={row.location}>
                    {row.location || "未安排教室"}
                  </span>
                </div>
              </dl>
            </div>

            {/* Footer with touch-friendly >=44px mobile action targets */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line"
              onClick={(e) => e.stopPropagation()}
            >
              <ConflictBadge
                conflict={row.conflict}
                hasSelectionContext={hasSelectionContext}
                compact
              />
              <div className="flex items-center gap-1.5 ml-auto">
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-[40px] sm:min-h-7 sm:px-2 sm:text-xs mobile-touch-btn"
                  onClick={() => onOpenDetail(row)}
                >
                  详情
                </Button>
                <Button
                  variant={selected ? "subtle" : "primary"}
                  size="sm"
                  onClick={() => onToggleSelect(row)}
                  leftIcon={
                    selected ? (
                      <Check className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    )
                  }
                  className={cn(
                    "min-h-[40px] sm:min-h-7 sm:px-2.5 sm:text-xs mobile-touch-btn",
                    selected && "border-accent-border text-accent-text",
                  )}
                >
                  {selected ? "已在备选" : "加入备选"}
                </Button>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
