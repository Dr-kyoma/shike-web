import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarOff,
  CalendarPlus,
  Clock,
  Info,
  MapPin,
  Trash2,
  User,
} from "lucide-react";
import type { TimetableCell } from "@/api/types";
import { Badge, Button, Card } from "@/components/common";
import { cn } from "@/utils/cn";
import { PERIOD_TIMES, WEEKDAYS } from "@/utils/constants";
import { formatCredits } from "@/utils/course";
import { getCourseColorIndex } from "./timetableExport";

export interface TimetableDayViewProps {
  cells: TimetableCell[];
  previewCells: TimetableCell[];
  allWeeksMode: boolean;
  selectedWeek: number;
  onOpenDetail: (cell: TimetableCell) => void;
  onRemoveFromTimetable: (cell: TimetableCell) => void;
  onPromotePreview: (cell: TimetableCell) => void;
}

const ACCENT_BAR_COLORS = [
  "bg-indigo-500",
  "bg-emerald-500",
  "bg-sky-500",
  "bg-amber-500",
  "bg-pink-500",
  "bg-violet-500",
  "bg-cyan-500",
];

function getClockRange(startPeriod: number, endPeriod: number): string {
  const startEntry = PERIOD_TIMES.find(([p]) => p === startPeriod);
  const endEntry = PERIOD_TIMES.find(([p]) => p === Math.min(12, endPeriod));
  if (startEntry && endEntry) {
    return `${startEntry[2]}-${endEntry[3]}`;
  }
  return `第${startPeriod}-${endPeriod}节`;
}

function getTodayWeekday(): number {
  const d = new Date().getDay();
  return d === 0 ? 7 : d;
}

export function TimetableDayView({
  cells,
  previewCells,
  allWeeksMode,
  selectedWeek,
  onOpenDetail,
  onRemoveFromTimetable,
  onPromotePreview,
}: TimetableDayViewProps) {
  const byDay = useMemo(() => {
    const map = new Map<number, TimetableCell[]>();
    for (let d = 1; d <= 7; d += 1) map.set(d, []);

    const all = [
      ...cells.map((c) => ({ ...c, is_preview: false })),
      ...previewCells.map((c) => ({ ...c, is_preview: true })),
    ];

    for (const item of all) {
      if (item.weekday < 1 || item.weekday > 7) continue;
      map.get(item.weekday)!.push(item);
    }

    for (const [day, list] of map.entries()) {
      list.sort(
        (a, b) =>
          a.start_period - b.start_period ||
          a.end_period - b.end_period ||
          Number(Boolean(a.is_preview)) - Number(Boolean(b.is_preview)),
      );
      map.set(day, list);
    }

    return map;
  }, [cells, previewCells]);

  const [selectedDay, setSelectedDay] = useState<number>(() => {
    const today = getTodayWeekday();
    if ((byDay.get(today)?.length ?? 0) > 0) return today;
    for (let d = 1; d <= 7; d += 1) {
      if ((byDay.get(d)?.length ?? 0) > 0) return d;
    }
    return today;
  });

  // If user switches weeks and current day is empty while another day has classes, keep current selection
  // unless initial mount had 0 data and just finished loading.
  const [hasInteracted, setHasInteracted] = useState(false);
  useEffect(() => {
    if (hasInteracted) return;
    if ((byDay.get(selectedDay)?.length ?? 0) > 0) return;
    const today = getTodayWeekday();
    if ((byDay.get(today)?.length ?? 0) > 0) {
      setSelectedDay(today);
      return;
    }
    for (let d = 1; d <= 7; d += 1) {
      if ((byDay.get(d)?.length ?? 0) > 0) {
        setSelectedDay(d);
        return;
      }
    }
  }, [byDay, selectedDay, hasInteracted]);

  const activeDayItems = byDay.get(selectedDay) || [];
  const activeDayMeta = WEEKDAYS.find(([d]) => d === selectedDay) || WEEKDAYS[0];

  return (
    <div className="space-y-3">
      {/* Mon–Sun Day Pill Strip (7 equal columns — fits 360px cleanly with zero horizontal overflow) */}
      <div
        role="tablist"
        aria-label="星期切换"
        className="grid grid-cols-7 gap-1 sm:gap-1.5 rounded-xl border border-line bg-surface p-1.5 shadow-[var(--shadow-xs)]"
      >
        {WEEKDAYS.map(([day, fullLabel, shortLabel]) => {
          const dayList = byDay.get(day) || [];
          const count = dayList.length;
          const hasConflict = dayList.some((c) => c.is_conflict);
          const active = selectedDay === day;

          return (
            <button
              key={day}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={`${fullLabel}，${count} 节课程${hasConflict ? "，存在时间冲突" : ""}`}
              onClick={() => {
                setHasInteracted(true);
                setSelectedDay(day);
              }}
              className={cn(
                "relative flex flex-col items-center justify-center rounded-lg py-2 px-0.5 min-h-[54px] transition-all select-none",
                active
                  ? "bg-accent text-ink-inverse shadow-xs"
                  : count > 0
                    ? "bg-subtle/70 text-ink hover:bg-hover"
                    : "text-ink-tertiary hover:bg-hover/60",
              )}
            >
              <span className="text-[12px] font-semibold leading-tight">
                {shortLabel.replace("周", "")}
              </span>
              <span
                className={cn(
                  "mt-1 inline-flex items-center gap-0.5 text-[10px] font-mono tabular-nums",
                  active ? "text-ink-inverse/90" : "text-ink-tertiary",
                )}
              >
                <span>{count > 0 ? `${count}节` : "—"}</span>
              </span>
              {hasConflict && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute right-1 top-1 h-2 w-2 rounded-full",
                    active ? "bg-rose-200 ring-1 ring-white" : "bg-danger",
                  )}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Day Agenda Header */}
      <div className="flex items-center justify-between gap-2 px-1 text-xs text-ink-secondary">
        <span className="font-semibold text-ink">
          {activeDayMeta[1]} · {allWeeksMode ? "全学期" : `第 ${selectedWeek} 周`}
        </span>
        <span className="tabular-nums">
          共 <strong className="text-ink">{activeDayItems.length}</strong> 节排课
        </span>
      </div>

      {/* Chronological Agenda Cards */}
      {activeDayItems.length === 0 ? (
        <Card padding="lg" className="flex flex-col items-center justify-center text-center py-10 gap-2">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-subtle text-ink-muted">
            <CalendarOff className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="text-sm font-semibold text-ink">{activeDayMeta[1]}暂无排课</div>
          <p className="text-xs text-ink-tertiary max-w-xs">
            点击上方其他星期查看课程安排，或切回「全周网格」总览整周课表。
          </p>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {activeDayItems.map((cell, idx) => {
            const isPreview = Boolean(cell.is_preview);
            const isConflict = Boolean(cell.is_conflict);
            const clockRange = getClockRange(cell.start_period, cell.end_period);
            const accentBar = isConflict
              ? "bg-danger"
              : isPreview
                ? "bg-accent/65"
                : ACCENT_BAR_COLORS[getCourseColorIndex(cell)];

            return (
              <Card
                key={`${cell.key}-${cell.start_period}-${cell.end_period}-${idx}`}
                padding="none"
                className={cn(
                  "overflow-hidden transition-colors",
                  isConflict
                    ? "border-danger-border bg-danger-soft/20"
                    : isPreview
                      ? "border-dashed border-accent-border bg-accent-soft/25"
                      : "border-line bg-surface",
                )}
              >
                <div className="flex items-stretch">
                  {/* Left color stripe */}
                  <div className={cn("w-1.5 shrink-0", accentBar)} aria-hidden="true" />

                  <div className="flex-1 min-w-0 p-3.5 space-y-2.5">
                    {/* Time + Badges Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="inline-flex items-center gap-1 rounded-md bg-subtle px-2 py-0.5 text-xs font-mono font-semibold text-ink tabular-nums">
                          <Clock className="h-3 w-3 text-accent shrink-0" aria-hidden="true" />
                          {clockRange}
                        </span>
                        <span className="text-xs font-medium text-ink-secondary tabular-nums">
                          {cell.period_label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant="neutral" size="xs" className="font-mono">
                          {cell.week_label}
                        </Badge>
                        {isPreview && (
                          <Badge variant="accent" size="xs">
                            备选预览
                          </Badge>
                        )}
                        {cell.credits > 0 && (
                          <Badge variant="outline" size="xs" className="font-mono">
                            {formatCredits(cell.credits)}分
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Course Title */}
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold text-ink leading-snug">
                        {cell.course_name || "未命名课程"}
                      </h3>
                      {cell.course_code && (
                        <div className="font-mono text-[11px] text-ink-tertiary tabular-nums mt-0.5">
                          {cell.course_code}
                        </div>
                      )}
                    </div>

                    {/* Conflict Banner */}
                    {isConflict && (
                      <div className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-soft/70 px-2.5 py-2 text-xs text-danger-text">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          时间冲突：与 {cell.conflict_with?.join("、") || "同时间其他课程"} 重叠
                        </span>
                      </div>
                    )}

                    {/* Room & Teacher */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-ink-tertiary" aria-hidden="true" />
                        <span className="truncate">{cell.location || "地点未安排"}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <User className="h-3.5 w-3.5 shrink-0 text-ink-tertiary" aria-hidden="true" />
                        <span className="truncate">{cell.teacher || "教师未注明"}</span>
                      </span>
                    </div>

                    {/* Touch-friendly Action Bar */}
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-line/70">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="min-h-[40px] mobile-touch-btn"
                        onClick={() => onOpenDetail(cell)}
                        leftIcon={<Info className="h-3.5 w-3.5" aria-hidden="true" />}
                      >
                        详情
                      </Button>

                      {isPreview ? (
                        <Button
                          variant="primary"
                          size="sm"
                          className="min-h-[40px] mobile-touch-btn"
                          onClick={() => onPromotePreview(cell)}
                          leftIcon={<CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                          正式排入
                        </Button>
                      ) : (
                        <Button
                          variant="danger-soft"
                          size="sm"
                          className="min-h-[40px] mobile-touch-btn"
                          onClick={() => onRemoveFromTimetable(cell)}
                          leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                          移出课表
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
