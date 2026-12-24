import { useMemo } from "react";
import { AlertTriangle, CalendarPlus, MapPin, User, X } from "lucide-react";
import type { TimetableCell } from "@/api/types";
import { Badge, Tooltip } from "@/components/common";
import { cn } from "@/utils/cn";
import { PERIOD_TIMES, WEEKDAYS } from "@/utils/constants";
import { getCourseColorIndex } from "./timetableExport";

export interface TimetableGridProps {
  cells: TimetableCell[];
  previewCells: TimetableCell[];
  allWeeksMode: boolean;
  selectedWeek: number;
  onOpenDetail: (cell: TimetableCell) => void;
  onRemoveFromTimetable: (cell: TimetableCell) => void;
  onPromotePreview: (cell: TimetableCell) => void;
}

interface PositionedCell {
  cell: TimetableCell;
  lane: number;
  totalLanes: number;
}

const SLOT_STYLES = [
  "bg-indigo-50/90 dark:bg-indigo-950/55 border-indigo-300/80 dark:border-indigo-700/70 text-indigo-950 dark:text-indigo-100 before:bg-indigo-500",
  "bg-emerald-50/90 dark:bg-emerald-950/55 border-emerald-300/80 dark:border-emerald-700/70 text-emerald-950 dark:text-emerald-100 before:bg-emerald-500",
  "bg-sky-50/90 dark:bg-sky-950/55 border-sky-300/80 dark:border-sky-700/70 text-sky-950 dark:text-sky-100 before:bg-sky-500",
  "bg-amber-50/90 dark:bg-amber-950/55 border-amber-300/80 dark:border-amber-700/70 text-amber-950 dark:text-amber-100 before:bg-amber-500",
  "bg-pink-50/90 dark:bg-pink-950/55 border-pink-300/80 dark:border-pink-700/70 text-pink-950 dark:text-pink-100 before:bg-pink-500",
  "bg-violet-50/90 dark:bg-violet-950/55 border-violet-300/80 dark:border-violet-700/70 text-violet-950 dark:text-violet-100 before:bg-violet-500",
  "bg-cyan-50/90 dark:bg-cyan-950/55 border-cyan-300/80 dark:border-cyan-700/70 text-cyan-950 dark:text-cyan-100 before:bg-cyan-500",
];

function layoutDayLanes(dayCells: TimetableCell[]): PositionedCell[] {
  const sorted = [...dayCells].sort(
    (a, b) =>
      a.start_period - b.start_period ||
      b.end_period - a.end_period ||
      Number(Boolean(a.is_preview)) - Number(Boolean(b.is_preview)),
  );

  // Assign greedy non-overlapping columns within connected conflict clusters
  const positioned: PositionedCell[] = [];
  let idx = 0;

  while (idx < sorted.length) {
    const cluster: TimetableCell[] = [sorted[idx]];
    let clusterEnd = sorted[idx].end_period;
    idx += 1;

    while (idx < sorted.length && sorted[idx].start_period <= clusterEnd) {
      cluster.push(sorted[idx]);
      clusterEnd = Math.max(clusterEnd, sorted[idx].end_period);
      idx += 1;
    }

    const laneEnds: number[] = [];
    const assignments: Array<{ cell: TimetableCell; lane: number }> = [];

    for (const item of cluster) {
      let placedLane = laneEnds.findIndex((endP) => endP < item.start_period);
      if (placedLane === -1) {
        placedLane = laneEnds.length;
        laneEnds.push(item.end_period);
      } else {
        laneEnds[placedLane] = item.end_period;
      }
      assignments.push({ cell: item, lane: placedLane });
    }

    const totalLanes = Math.max(1, laneEnds.length);
    for (const a of assignments) {
      positioned.push({ cell: a.cell, lane: a.lane, totalLanes });
    }
  }

  return positioned;
}

const ROW_HEIGHT_PX = 62;

export function TimetableGrid({
  cells,
  previewCells,
  allWeeksMode,
  selectedWeek,
  onOpenDetail,
  onRemoveFromTimetable,
  onPromotePreview,
}: TimetableGridProps) {
  const combinedByDay = useMemo(() => {
    const map = new Map<number, PositionedCell[]>();
    const all = [
      ...cells.map((c) => ({ ...c, is_preview: false })),
      ...previewCells.map((c) => ({ ...c, is_preview: true })),
    ];

    for (let day = 1; day <= 7; day += 1) {
      const dayItems = all.filter((c) => c.weekday === day);
      map.set(day, layoutDayLanes(dayItems));
    }
    return map;
  }, [cells, previewCells]);

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={allWeeksMode ? "全学期周课表网格" : `第 ${selectedWeek} 周课表网格`}
      className="overflow-x-auto rounded-xl border border-line bg-surface shadow-[var(--shadow-xs)] custom-scroll"
    >
      <div className="min-w-[680px]">
        {/* Header Row: Corner + 7 Weekdays */}
        <div className="grid grid-cols-[66px_repeat(7,minmax(0,1fr))] border-b border-line bg-subtle/80">
          <div className="px-1.5 py-2.5 text-center text-[11px] font-semibold text-ink-tertiary border-r border-line">
            节次
          </div>
          {WEEKDAYS.map(([day, fullLabel, shortLabel]) => (
            <div
              key={day}
              className="min-w-0 px-1.5 py-2.5 text-center text-xs font-semibold text-ink border-r last:border-r-0 border-line"
              title={fullLabel}
            >
              <span className="hidden xl:inline">{fullLabel}</span>
              <span className="xl:hidden">{shortLabel}</span>
            </div>
          ))}
        </div>

        {/* Body: Time Axis + 7 Day Columns */}
        <div className="grid grid-cols-[66px_repeat(7,minmax(0,1fr))]">
          {/* Time Period Column */}
          <div className="border-r border-line bg-subtle/35">
            {PERIOD_TIMES.map(([period, timeRange, startTime]) => (
              <div
                key={period}
                style={{ height: `${ROW_HEIGHT_PX}px` }}
                className={cn(
                  "flex flex-col items-center justify-center px-1 text-center border-b border-line/70 last:border-b-0",
                  (period === 5 || period === 9) && "border-b-line-default",
                )}
                title={`第 ${period} 节 (${timeRange})`}
              >
                <span className="text-xs font-semibold text-ink tabular-nums">第{period}节</span>
                <span className="text-[10px] font-mono text-ink-tertiary tabular-nums mt-0.5">
                  {startTime}
                </span>
              </div>
            ))}
          </div>

          {/* 7 Weekday Columns */}
          {WEEKDAYS.map(([day]) => {
            const items = combinedByDay.get(day) || [];
            return (
              <div
                key={day}
                style={{ height: `${ROW_HEIGHT_PX * 12}px` }}
                className="relative min-w-0 border-r last:border-r-0 border-line"
              >
                {/* Background horizontal grid cells */}
                {PERIOD_TIMES.map(([period]) => (
                  <div
                    key={period}
                    style={{ height: `${ROW_HEIGHT_PX}px` }}
                    className={cn(
                      "border-b border-line/55 last:border-b-0",
                      (period === 5 || period === 9) && "border-b-line-default",
                    )}
                  />
                ))}

                {/* Positioned Course Blocks */}
                {items.map(({ cell, lane, totalLanes }, idx) => {
                  const startP = Math.max(1, Math.min(12, cell.start_period));
                  const endP = Math.max(startP, Math.min(12, cell.end_period));
                  const topPx = (startP - 1) * ROW_HEIGHT_PX + 2;
                  const heightPx = (endP - startP + 1) * ROW_HEIGHT_PX - 4;
                  const widthPct = 100 / totalLanes;
                  const leftPct = lane * widthPct;

                  const isPreview = Boolean(cell.is_preview);
                  const isConflict = Boolean(cell.is_conflict);
                  const colorStyle = SLOT_STYLES[getCourseColorIndex(cell)];

                  const tooltipLines = [
                    `${cell.course_name}${cell.course_code ? ` (${cell.course_code})` : ""}`,
                    `时间：${cell.weekday_name} ${cell.period_label} · ${cell.week_label}`,
                    cell.teacher ? `教师：${cell.teacher}` : null,
                    cell.location ? `地点：${cell.location}` : null,
                    isPreview ? "状态：备选方案预览（尚未正式排入课表）" : null,
                    isConflict
                      ? `⚠ 冲突：${cell.conflict_with?.join("、") || "与其他课程重叠"}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join("\n");

                  return (
                    <div
                      key={`${cell.key}-${cell.start_period}-${cell.end_period}-${idx}`}
                      style={{
                        top: `${topPx}px`,
                        height: `${heightPx}px`,
                        left: `calc(${leftPct}% + 2px)`,
                        width: `calc(${widthPct}% - 4px)`,
                      }}
                      className="absolute z-10 hover:z-30 focus-within:z-30"
                    >
                      <Tooltip
                        content={tooltipLines}
                        side="top"
                        wrapperClassName="block w-full h-full"
                        className="max-w-[260px]"
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => onOpenDetail(cell)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onOpenDetail(cell);
                            }
                          }}
                          className={cn(
                            "group relative box-border h-full w-full min-w-0 overflow-hidden rounded-lg border px-1.5 py-1 text-left transition-all cursor-pointer",
                            "before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r-full",
                            isConflict
                              ? "border-danger bg-danger-soft text-danger-text before:bg-danger ring-1 ring-danger/40"
                              : isPreview
                                ? "border-dashed border-accent-border bg-accent-soft/55 text-accent-text before:bg-accent/70 hover:bg-accent-soft"
                                : cn(colorStyle, "hover:brightness-97 dark:hover:brightness-110"),
                          )}
                        >
                          {/* Hover quick action button */}
                          <div
                            className="no-print absolute right-1 top-1 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isPreview ? (
                              <button
                                type="button"
                                onClick={() => onPromotePreview(cell)}
                                aria-label={`将 ${cell.course_name} 正式排入课表`}
                                title="正式排入课表"
                                className="rounded bg-accent text-ink-inverse p-0.5 hover:bg-accent-hover shadow-xs"
                              >
                                <CalendarPlus className="h-3 w-3" aria-hidden="true" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onRemoveFromTimetable(cell)}
                                aria-label={`从课表移出 ${cell.course_name}`}
                                title="从课表移出"
                                className="rounded bg-surface/90 text-ink-secondary hover:bg-danger hover:text-ink-inverse p-0.5 shadow-xs"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>

                          <div className="pl-1 flex flex-col h-full justify-between overflow-hidden">
                            <div className="space-y-0.5">
                              <div className="text-[11.5px] font-semibold leading-tight line-clamp-2 pr-4">
                                {cell.course_name || "未命名课程"}
                              </div>

                              {heightPx >= 72 && (
                                <div className="space-y-0.5 text-[10px] opacity-85">
                                  {cell.location && (
                                    <div className="flex items-center gap-0.5 truncate">
                                      <MapPin className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                      <span className="truncate">{cell.location}</span>
                                    </div>
                                  )}
                                  {cell.teacher && (
                                    <div className="flex items-center gap-0.5 truncate">
                                      <User className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                      <span className="truncate">{cell.teacher}</span>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              <span className="text-[9.5px] font-mono tabular-nums opacity-80 truncate">
                                {cell.week_label}
                              </span>
                              {isPreview && (
                                <Badge variant="accent" size="xs" className="px-1 py-0 text-[9px]">
                                  备选预览
                                </Badge>
                              )}
                              {isConflict && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-danger px-1 py-0 text-[9px] font-bold text-ink-inverse">
                                  <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                                  冲突
                                </span>
                              )}
                              {cell.raw_end_period && cell.raw_end_period > 12 && (
                                <span className="rounded bg-warning-soft px-1 text-[9px] font-medium text-warning-text">
                                  延至{cell.raw_end_period}节
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </Tooltip>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
