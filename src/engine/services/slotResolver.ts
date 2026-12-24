import type { CourseSelectionInput } from "@/api/types";
import {
  type SlotMask,
  buildSlotMask,
  cleanText,
  courseNameKey,
  intOrNone,
  parseManualSlotTuples,
  selectionKey,
  toNum,
} from "../domain";
import type { CatalogRow, CatalogSnapshot } from "./catalogModels";

export type ResolvedSlotStatus =
  | "scheduled"
  | "online"
  | "missing_time"
  | "parse_failed"
  | "unknown_time";

export interface ResolvedCourseBase {
  key: string;
  offering_id: number | null;
  course_code: string;
  course_name: string;
  credits: number;
  teacher: string;
  class_name: string;
  admin_class: string;
  location: string;
  time_raw: string;
  is_online: 0 | 1;
  source: string;
  manual_course: 0 | 1;
  manual_id: string;
}

export interface ResolvedCourseSlots {
  base: ResolvedCourseBase;
  slots: readonly SlotMask[];
  status: ResolvedSlotStatus;
  note: string;
}

function payloadBase(row: CourseSelectionInput): ResolvedCourseBase {
  return {
    key: selectionKey(row),
    offering_id: intOrNone(row.offering_id),
    course_code: cleanText(row.course_code),
    course_name: cleanText(row.course_name),
    credits: toNum(row.credits),
    teacher: cleanText(row.teacher),
    class_name: cleanText(row.class_name),
    admin_class: cleanText(row.admin_class),
    location: cleanText(row.location),
    time_raw: cleanText(row.time_raw),
    is_online: toNum(row.is_online) === 1 ? 1 : 0,
    source: cleanText(row.source),
    manual_course: toNum(row.manual_course) === 1 ? 1 : 0,
    manual_id: cleanText(row.manual_id),
  };
}

function rowMatchesCourse(base: ResolvedCourseBase, crow: CatalogRow): boolean {
  const pairs: readonly [string, string][] = [
    [base.course_code, crow.course_code],
    [base.teacher, crow.teacher],
    [base.time_raw, crow.time_raw],
    [base.location, crow.location],
  ];
  for (const [expected, actual] of pairs) {
    if (expected && actual && expected !== actual) {
      return false;
    }
  }
  const expName = courseNameKey(base.course_name);
  const actName = courseNameKey(crow.course_name);
  if (expName && actName && expName !== actName) {
    return false;
  }
  return true;
}

function bestCatalogMatch(
  base: ResolvedCourseBase,
  candidates: readonly CatalogRow[],
  currentTerm: string,
): CatalogRow | null {
  const termPool = candidates.filter((c) => c.offering_term === currentTerm);
  const pool = termPool.length > 0 ? termPool : candidates;
  if (pool.length === 0) return null;
  if (pool.length === 1) return pool[0];

  let bestScore = 0;
  let bestRow: CatalogRow | null = null;
  for (const cand of pool) {
    let score = 0;
    if (base.time_raw && cand.time_raw && base.time_raw === cand.time_raw) score += 8;
    if (base.teacher && cand.teacher && base.teacher === cand.teacher) score += 3;
    if (base.admin_class && cand.admin_class && base.admin_class === cand.admin_class) score += 4;
    if (base.class_name && cand.class_name && base.class_name === cand.class_name) score += 2;
    if (base.location && cand.location && base.location === cand.location) score += 3;
    if (base.source && cand.source && base.source === cand.source) score += 1;
    if (score > bestScore) {
      bestScore = score;
      bestRow = cand;
    }
  }
  return bestRow;
}

function manualSlotsForRaw(timeRaw: string): SlotMask[] {
  if (!timeRaw) return [];
  const result: SlotMask[] = [];
  for (const [wd, periods, weeks] of parseManualSlotTuples(timeRaw)) {
    const sm = buildSlotMask(wd, periods, weeks, { timeRaw });
    if (sm !== null) {
      result.push(sm);
    }
  }
  return result;
}

export function resolveCourseTimeInfo(
  course: CourseSelectionInput,
  snapshot: CatalogSnapshot,
): ResolvedCourseSlots {
  const base = payloadBase(course);
  const oid = base.offering_id;
  let matched: CatalogRow | null = null;
  let usedFallback = false;

  if (oid !== null) {
    const cand = snapshot.by_offering_id.get(oid);
    if (cand !== undefined && rowMatchesCourse(base, cand)) {
      matched = cand;
    }
  }

  if (matched === null && base.course_code) {
    const cands = snapshot.by_course_code.get(base.course_code) ?? [];
    matched = bestCatalogMatch(base, cands, snapshot.current_term);
    if (matched !== null) {
      usedFallback = true;
    }
  }

  if (matched !== null) {
    if (!base.course_code) base.course_code = matched.course_code;
    if (!base.course_name) base.course_name = matched.course_name;
    if (!base.teacher) base.teacher = matched.teacher;
    if (!base.location) base.location = matched.location;
    if (!base.source) base.source = matched.source;
    if (!base.credits && matched.credits !== null) base.credits = matched.credits;
    if (!base.time_raw) base.time_raw = matched.time_raw;
    if (matched.is_online === 1) base.is_online = 1;
    if (oid === null || usedFallback) {
      base.offering_id = matched.offering_id;
      base.key = selectionKey(base);
    }
  }

  if (base.is_online === 1) {
    return {
      base,
      slots: [],
      status: "online",
      note: "网课不参与时间冲突检测",
    };
  }

  let slots: readonly SlotMask[] = matched !== null ? matched.slots : [];
  if (slots.length === 0 && base.time_raw) {
    slots = manualSlotsForRaw(base.time_raw);
  }

  if (slots.length > 0) {
    return { base, slots, status: "scheduled", note: "" };
  }

  const parseStatus = matched !== null ? matched.time_parse_status : "";
  if (parseStatus.includes("parse_failed")) {
    return { base, slots: [], status: "parse_failed", note: "时间解析失败" };
  }
  if (parseStatus.includes("empty_missing") || !base.time_raw) {
    return { base, slots: [], status: "missing_time", note: "缺少时间信息" };
  }
  return { base, slots: [], status: "unknown_time", note: "无固定时间或无法判断" };
}
