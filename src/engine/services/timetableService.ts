import type {
  ConflictRecord,
  CourseSelectionInput,
  IcsExportRequest,
  TimetableCell,
  TimetableCourseInfo,
  TimetableData,
} from "@/api/types";
import {
  PERIOD_TIMES,
  type SlotMask,
  TOTAL_WEEKS,
  WEEKDAY_NAMES,
  buildIcsCalendar,
  clampDisplayPeriods,
  cleanText,
  courseTitle,
  inferSemesterStartDate,
  maskToPeriods,
  maskToWeeks,
  overlapMasks,
  periodLabel,
  weekLabel,
  weekdayLabel,
} from "../domain";
import { ApiError } from "./apiError";
import type { CatalogSnapshot } from "./catalogModels";
import { buildConflictContext, makeConflictRecord } from "./conflictService";
import {
  type ResolvedCourseBase,
  type ResolvedCourseSlots,
  resolveCourseTimeInfo,
} from "./slotResolver";

const WEEKDAY_NAMES_STR: Record<string, string> = Object.fromEntries(
  Object.entries(WEEKDAY_NAMES).map(([k, v]) => [String(k), v]),
);

function slotToCell(
  base: ResolvedCourseBase,
  sm: SlotMask,
  isPreview = false,
): TimetableCell {
  const rawPeriods = maskToPeriods(sm.periods_mask);
  const [displayPeriods, rawEnd] = clampDisplayPeriods(rawPeriods);
  const weeks = maskToWeeks(sm.weeks_mask);

  const cell: TimetableCell = {
    ...base,
    weekday: sm.weekday,
    weekday_name: weekdayLabel(sm.weekday),
    periods: displayPeriods,
    start_period: displayPeriods.length > 0 ? Math.min(...displayPeriods) : sm.start_period,
    end_period: displayPeriods.length > 0 ? Math.max(...displayPeriods) : sm.end_period,
    period_label: periodLabel(rawPeriods),
    weeks,
    week_start: weeks.length > 0 ? Math.min(...weeks) : null,
    week_end: weeks.length > 0 ? Math.max(...weeks) : null,
    week_label: weekLabel(weeks),
    time_raw: sm.time_raw || base.time_raw,
    week_unknown: sm.week_unknown,
    parse_status: "parsed",
    is_conflict: false,
    conflict_with: [],
  };
  if (rawEnd !== null) {
    cell.raw_end_period = rawEnd;
  }
  if (isPreview) {
    cell.is_preview = true;
  }
  return cell;
}

function findPairwiseConflicts(
  entries: readonly [ResolvedCourseBase, SlotMask][],
): ConflictRecord[] {
  const conflicts: ConflictRecord[] = [];
  const seen = new Set<string>();
  const n = entries.length;

  for (let i = 0; i < n; i += 1) {
    const [b1, s1] = entries[i];
    const k1 = b1.key;
    for (let j = i + 1; j < n; j += 1) {
      const [b2, s2] = entries[j];
      const k2 = b2.key;
      if (k1 === k2) continue;
      const ov = overlapMasks(s1, s2);
      if (ov === null) continue;
      const pairA = k1 < k2 ? k1 : k2;
      const pairB = k1 < k2 ? k2 : k1;
      const dedupe = `${pairA}\u0000${pairB}\u0000${s1.weekday}\u0000${ov[0]}\u0000${ov[1]}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      conflicts.push(
        makeConflictRecord(
          k1,
          courseTitle(b1),
          k2,
          courseTitle(b2),
          s1.weekday,
          ov[0],
          ov[1],
        ),
      );
    }
  }
  return conflicts;
}

function infoToDict(info: ResolvedCourseSlots): TimetableCourseInfo {
  return {
    ...info.base,
    slots: info.slots.map((sm) => slotToCell(info.base, sm)),
    status: info.status,
    note: info.note,
  };
}

export function buildTimetable(
  snapshot: CatalogSnapshot,
  selectedCourses: readonly CourseSelectionInput[],
  previewCourses?: readonly CourseSelectionInput[],
): TimetableData {
  const cleanSelected = selectedCourses.filter(
    (c): c is CourseSelectionInput => Boolean(c && typeof c === "object"),
  );
  const infos = cleanSelected.map((c) => resolveCourseTimeInfo(c, snapshot));

  const scheduledEntries: Array<[ResolvedCourseBase, SlotMask]> = [];
  for (const info of infos) {
    for (const sm of info.slots) {
      scheduledEntries.push([info.base, sm]);
    }
  }

  const conflicts = findPairwiseConflicts(scheduledEntries);
  const conflictByKey = new Map<string, Set<string>>();
  const addConflict = (k: string, otherTitle: string): void => {
    let set = conflictByKey.get(k);
    if (!set) {
      set = new Set<string>();
      conflictByKey.set(k, set);
    }
    set.add(otherTitle);
  };
  for (const c of conflicts) {
    addConflict(c.course_a_key, c.course_b);
    addConflict(c.course_b_key, c.course_a);
  }

  const timetableCells: TimetableCell[] = [];
  const weekCourseSets = new Map<number, Set<string>>();
  for (let w = 1; w <= TOTAL_WEEKS; w += 1) {
    weekCourseSets.set(w, new Set<string>());
  }

  const scheduledKeys = new Set<string>();
  for (const [base, sm] of scheduledEntries) {
    scheduledKeys.add(base.key);
    const cell = slotToCell(base, sm);
    const cw = Array.from(conflictByKey.get(base.key) ?? []).sort();
    cell.is_conflict = cw.length > 0;
    cell.conflict_with = cw;
    timetableCells.push(cell);
    for (const w of cell.weeks) {
      if (w >= 1 && w <= TOTAL_WEEKS) {
        weekCourseSets.get(w)!.add(base.key);
      }
    }
  }

  const previewCells: TimetableCell[] = [];
  const previewConflicts: ConflictRecord[] = [];
  if (previewCourses && previewCourses.length > 0) {
    const ctx = buildConflictContext(cleanSelected, [], snapshot);
    for (const raw of previewCourses) {
      if (!raw || typeof raw !== "object") continue;
      const pInfo = resolveCourseTimeInfo(raw, snapshot);
      if (ctx.selectedKeys.has(pInfo.base.key) || pInfo.status !== "scheduled") continue;
      const pTitle = courseTitle(pInfo.base);
      for (const sm of pInfo.slots) {
        const cell = slotToCell(pInfo.base, sm, true);
        const clashNames = new Set<string>();
        const entries = ctx.byWeekday.get(sm.weekday) ?? [];
        for (const sel of entries) {
          const ov = overlapMasks(sm, sel.slot);
          if (ov !== null) {
            previewConflicts.push(
              makeConflictRecord(
                pInfo.base.key,
                pTitle,
                sel.course_key,
                sel.title,
                sm.weekday,
                ov[0],
                ov[1],
              ),
            );
            clashNames.add(sel.title);
          }
        }
        cell.is_conflict = clashNames.size > 0;
        cell.conflict_with = Array.from(clashNames).sort();
        previewCells.push(cell);
      }
    }
  }

  const onlineCourses = infos.filter((i) => i.status === "online").map(infoToDict);
  const noFixed = infos.filter((i) => i.status === "unknown_time").map(infoToDict);
  const missing = infos.filter((i) => i.status === "missing_time").map(infoToDict);
  const parseFailed = infos.filter((i) => i.status === "parse_failed").map(infoToDict);
  const unknown = [...noFixed, ...missing, ...parseFailed];

  const weekCounts: Record<string, number> = {};
  for (let w = 1; w <= TOTAL_WEEKS; w += 1) {
    weekCounts[String(w)] = weekCourseSets.get(w)!.size;
  }

  return {
    total_weeks: TOTAL_WEEKS,
    period_times: [...PERIOD_TIMES],
    weekday_names: { ...WEEKDAY_NAMES_STR },
    timetable_cells: timetableCells,
    preview_cells: previewCells,
    conflicts,
    preview_conflicts: previewConflicts,
    week_counts: weekCounts,
    online_courses: onlineCourses,
    no_fixed_time_courses: noFixed,
    missing_time_courses: missing,
    parse_failed_courses: parseFailed,
    unknown_time_courses: unknown,
    summary: {
      selected_courses: cleanSelected.length,
      scheduled_courses: scheduledKeys.size,
      scheduled_cells: timetableCells.length,
      conflicts: conflicts.length,
      online_courses: onlineCourses.length,
      unknown_time_courses: unknown.length,
    },
  };
}

export interface ExportTimetableIcsResult {
  icsText: string;
  eventsCount: number;
  filename: string;
}

export function exportTimetableIcs(
  snapshot: CatalogSnapshot,
  payload: IcsExportRequest,
): ExportTimetableIcsResult {
  const resolvedTerm = cleanText(payload.term) || snapshot.current_term;
  const startDate = payload.semester_start_date
    ? payload.semester_start_date.trim()
    : inferSemesterStartDate(resolvedTerm);

  const tt = buildTimetable(snapshot, payload.selected_courses);
  const calTitle = cleanText(payload.calendar_name) || `拾课课表 - ${resolvedTerm}`;

  let icsText: string;
  let eventsCount: number;
  try {
    [icsText, eventsCount] = buildIcsCalendar(tt.timetable_cells, {
      termStartDate: startDate,
      calendarName: calTitle,
    });
  } catch (err) {
    throw new ApiError(
      err instanceof Error ? err.message : "导出 ICS 失败",
      400,
      "VALIDATION_ERROR",
    );
  }

  const filename = payload.calendar_name
    ? `${payload.calendar_name.replace(/[\\/:*?"<>|]/g, "_")}.ics`
    : "拾课课表.ics";

  return { icsText, eventsCount, filename };
}
