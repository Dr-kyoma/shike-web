import { AlertTriangle, Globe, HelpCircle, Trash2 } from "lucide-react";
import type { ConflictRecord, TimetableCourseInfo } from "@/api/types";
import { Badge, Card } from "@/components/common";
import { formatCredits } from "@/utils/course";

export interface TimetableUnscheduledPanelProps {
  conflicts: ConflictRecord[];
  previewConflicts: ConflictRecord[];
  onlineCourses: TimetableCourseInfo[];
  missingCourses: TimetableCourseInfo[];
  weekLabel: string;
  onOpenCourse: (course: TimetableCourseInfo) => void;
  onRemoveFromTimetable: (key: string, name: string) => void;
}

export function TimetableUnscheduledPanel({
  conflicts,
  previewConflicts,
  onlineCourses,
  missingCourses,
  weekLabel,
  onOpenCourse,
  onRemoveFromTimetable,
}: TimetableUnscheduledPanelProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* 1. Conflicts */}
      <Card padding="md" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-ink flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
            {weekLabel}冲突明细
          </h3>
          <Badge variant={conflicts.length > 0 ? "danger" : "success"} size="xs">
            {conflicts.length} 处冲突
          </Badge>
        </div>

        {conflicts.length === 0 && previewConflicts.length === 0 ? (
          <p className="text-xs text-ink-muted py-2">当前无排课时间冲突，方案排布良好。</p>
        ) : (
          <div className="space-y-2 max-h-56 overflow-y-auto custom-scroll pr-1">
            {conflicts.map((cf, idx) => (
              <div
                key={`c-${idx}`}
                className="rounded-lg border border-danger-border bg-danger-soft/55 px-3 py-2 text-xs text-danger-text"
              >
                <div className="font-semibold">
                  {cf.course_a} ↔ {cf.course_b}
                </div>
                <div className="text-[11px] opacity-90 mt-0.5 tabular-nums">
                  {cf.conflict_time || `${cf.weekday_name} ${cf.period_label} ${cf.week_label}`}
                </div>
              </div>
            ))}
            {previewConflicts.map((cf, idx) => (
              <div
                key={`p-${idx}`}
                className="rounded-lg border border-dashed border-warning-border bg-warning-soft/50 px-3 py-2 text-xs text-warning-text"
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <Badge variant="warning" size="xs">备选预览冲突</Badge>
                  <span className="truncate">{cf.course_a} ↔ {cf.course_b}</span>
                </div>
                <div className="text-[11px] opacity-90 mt-0.5 tabular-nums">
                  {cf.conflict_time || `${cf.weekday_name} ${cf.period_label} ${cf.week_label}`}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* 2. Online / No Fixed Time */}
      <Card padding="md" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-ink flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-info" aria-hidden="true" />
            无固定时间 / 网课
          </h3>
          <Badge variant="info" size="xs">
            {onlineCourses.length} 门
          </Badge>
        </div>

        {onlineCourses.length === 0 ? (
          <p className="text-xs text-ink-muted py-2">暂无网课或无固定时间课程。</p>
        ) : (
          <ul className="space-y-1.5 max-h-56 overflow-y-auto custom-scroll pr-1">
            {onlineCourses.map((c) => (
              <li
                key={c.key}
                className="flex items-center justify-between gap-2 rounded-lg border border-line bg-subtle/50 px-2.5 py-2 text-xs"
              >
                <button
                  type="button"
                  onClick={() => onOpenCourse(c)}
                  className="min-w-0 flex-1 text-left hover:text-accent-text transition-colors"
                >
                  <div className="font-medium text-ink truncate">{c.course_name}</div>
                  <div className="text-[11px] text-ink-tertiary truncate">
                    {formatCredits(c.credits)} 学分 · {c.teacher || "在线平台自主修读"}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveFromTimetable(c.key, c.course_name)}
                  aria-label={`从课表移除 ${c.course_name}`}
                  className="no-print shrink-0 rounded p-1 text-ink-tertiary hover:bg-danger-soft hover:text-danger-text transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* 3. Missing / Parse Failed Time */}
      <Card padding="md" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-ink flex items-center gap-1.5">
            <HelpCircle className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
            缺少时间 / 待解析课程
          </h3>
          <Badge variant={missingCourses.length > 0 ? "warning" : "neutral"} size="xs">
            {missingCourses.length} 门
          </Badge>
        </div>

        {missingCourses.length === 0 ? (
          <p className="text-xs text-ink-muted py-2">所有已排线下课程均已成功解析时间。</p>
        ) : (
          <ul className="space-y-1.5 max-h-56 overflow-y-auto custom-scroll pr-1">
            {missingCourses.map((c) => (
              <li
                key={c.key}
                className="flex items-center justify-between gap-2 rounded-lg border border-warning-border/60 bg-warning-soft/30 px-2.5 py-2 text-xs"
              >
                <button
                  type="button"
                  onClick={() => onOpenCourse(c)}
                  className="min-w-0 flex-1 text-left hover:text-accent-text transition-colors"
                >
                  <div className="font-medium text-ink truncate">{c.course_name}</div>
                  <div className="text-[11px] text-warning-text truncate">
                    {c.note || c.time_raw || "缺少具体周次或节次"}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveFromTimetable(c.key, c.course_name)}
                  aria-label={`从课表移除 ${c.course_name}`}
                  className="no-print shrink-0 rounded p-1 text-ink-tertiary hover:bg-danger-soft hover:text-danger-text transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
