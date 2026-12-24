import { Calendar, CalendarCheck, CalendarPlus, Check, Clock, Globe, MapPin, Plus, User } from "lucide-react";
import type { CompactTimeSlot, CourseDetailOffering, RowConflictInfo } from "@/api/types";
import { Badge, Button, Tooltip } from "@/components/common";
import { ConflictBadge } from "@/components/search/ConflictBadge";
import { cn } from "@/utils/cn";
import { WEEKDAYS } from "@/utils/constants";

export interface OfferingCardProps {
  offering: CourseDetailOffering;
  curriculumCategoryNorm?: string;
  isSelected: boolean;
  isInTimetable: boolean;
  conflict: RowConflictInfo | null;
  hasSelectionContext: boolean;
  onToggleSelected: (offering: CourseDetailOffering) => void;
  onToggleTimetable: (offering: CourseDetailOffering) => void;
}

const WEEKDAY_SHORT: Record<number, string> = Object.fromEntries(
  WEEKDAYS.map(([d, , short]) => [d, short]),
);

function formatSlotBadge(slot: CompactTimeSlot): string {
  const day = WEEKDAY_SHORT[slot.weekday] || `周${slot.weekday}`;
  const periodText =
    slot.start_period === slot.end_period
      ? `第${slot.start_period}节`
      : `第${slot.start_period}-${slot.end_period}节`;
  const weekText = slot.week_unknown
    ? "周次待定"
    : slot.week_start === slot.week_end
      ? `第${slot.week_start}周`
      : `${slot.week_start}-${slot.week_end}周`;
  return `${day} ${periodText} (${weekText})`;
}

export function OfferingCard({
  offering,
  curriculumCategoryNorm,
  isSelected,
  isInTimetable,
  conflict,
  hasSelectionContext,
  onToggleSelected,
  onToggleTimetable,
}: OfferingCardProps) {
  const hasConflict = Boolean(conflict?.has_conflict);
  const currCat = (offering.curriculum_category_norm || curriculumCategoryNorm || "").trim();
  const hasDualCategory = Boolean(
    currCat && offering.category_norm && currCat !== offering.category_norm,
  );
  const dualTooltip = hasDualCategory
    ? `本班次按「${offering.category_norm}」开课，在你的培养方案中归属「${currCat}」，筛选任一板块均可命中`
    : "";

  return (
    <article
      className={cn(
        "rounded-xl border p-3.5 transition-colors space-y-2.5",
        isSelected
          ? "border-accent-border bg-accent-soft/30"
          : hasConflict
            ? "border-danger-border/70 bg-danger-soft/15"
            : "border-line bg-surface",
      )}
    >
      {/* Top header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-ink">
            <User className="h-3.5 w-3.5 text-ink-tertiary shrink-0" aria-hidden="true" />
            {offering.teacher || "教师未注明"}
          </span>
          {offering.is_current_term === 1 && (
            <Badge variant="accent" size="xs">本学期</Badge>
          )}
          {offering.category_norm && (
            <Badge variant="neutral" size="xs">{offering.category_norm}</Badge>
          )}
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
                方案: {currCat}
              </Badge>
            </Tooltip>
          )}
          {offering.is_online === 1 && (
            <Badge
              variant="info"
              size="xs"
              icon={<Globe className="h-2.5 w-2.5" aria-hidden="true" />}
            >
              线上网课
            </Badge>
          )}
          {offering.source && (
            <Badge variant="outline" size="xs">
              {offering.source === "pre_schedule"
                ? "预排课表"
                : offering.source === "general_education"
                  ? "通识课库"
                  : offering.source}
            </Badge>
          )}
        </div>

        <ConflictBadge
          conflict={conflict}
          hasSelectionContext={hasSelectionContext}
          compact
        />
      </div>

      {/* Parsed Time Slot Pills */}
      {offering.slots && offering.slots.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {offering.slots.map((slot, idx) => (
            <span
              key={`${slot.weekday}-${slot.periods_mask}-${slot.weeks_mask}-${idx}`}
              className="inline-flex items-center gap-1 rounded-md border border-line bg-subtle/70 px-2 py-0.5 text-[11px] font-medium text-ink-secondary tabular-nums"
            >
              <Clock className="h-3 w-3 text-accent shrink-0" aria-hidden="true" />
              {formatSlotBadge(slot)}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-xs text-ink-tertiary flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {offering.time_raw || (offering.is_online === 1 ? "线上自主学习（无固定节次）" : "暂无固定排课时间")}
        </p>
      )}

      {/* Location, Admin class & Term */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-tertiary">
        <span className="inline-flex items-center gap-1">
          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {offering.location || "未安排教室"}
        </span>
        {offering.admin_class && (
          <span className="truncate max-w-[240px]" title={offering.admin_class}>
            班级：{offering.admin_class}
          </span>
        )}
        {offering.term && (
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
            {offering.term}
          </span>
        )}
      </div>

      {/* Conflict Warning Callout */}
      {hasConflict && conflict && (
        <div className="rounded-lg border border-danger-border bg-danger-soft px-2.5 py-1.5 text-xs text-danger-text">
          与 <strong>{conflict.conflict_with.join("、") || "已选课程"}</strong> 冲突
          {conflict.conflict_time ? `（${conflict.conflict_time}）` : ""}
        </div>
      )}

      {/* Per-offering Actions */}
      <div className="flex flex-wrap items-center justify-end gap-2 pt-1.5 border-t border-line/70">
        <Button
          variant={isInTimetable ? "subtle" : "outline"}
          size="xs"
          onClick={() => onToggleTimetable(offering)}
          leftIcon={
            isInTimetable ? (
              <CalendarCheck className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
            ) : (
              <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
            )
          }
        >
          {isInTimetable ? "已在周课表" : "排入周课表"}
        </Button>

        <Button
          variant={isSelected ? "subtle" : "primary"}
          size="xs"
          onClick={() => onToggleSelected(offering)}
          leftIcon={
            isSelected ? (
              <Check className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )
          }
          className={cn(isSelected && "border-accent-border text-accent-text")}
        >
          {isSelected ? "已在备选" : "加入备选"}
        </Button>
      </div>
    </article>
  );
}
