import type {
  ConflictRecord,
  ConflictStatusItem,
  ConflictStatusKind,
  CourseSelectionInput,
  RowConflictInfo,
} from "@/api/types";
import {
  OccupiedScheduleMask,
  type SlotMask,
  courseTitle,
  maskToPeriods,
  maskToWeeks,
  overlapMasks,
  periodLabel,
  selectionKey,
  weekLabel,
  weekdayLabel,
} from "../domain";
import type { CatalogRow, CatalogSnapshot } from "./catalogModels";
import { type ResolvedCourseSlots, resolveCourseTimeInfo } from "./slotResolver";

export { resolveCourseTimeInfo };
export type { ResolvedCourseSlots };

export interface SelectedSlotEntry {
  readonly course_key: string;
  readonly title: string;
  readonly slot: SlotMask;
}

export class ConflictContext {
  readonly selectedKeys: Set<string>;
  readonly occupied: OccupiedScheduleMask;
  readonly byWeekday: Map<number, SelectedSlotEntry[]>;

  constructor(
    selectedKeys: Set<string>,
    occupied: OccupiedScheduleMask,
    byWeekday: Map<number, SelectedSlotEntry[]>,
  ) {
    this.selectedKeys = selectedKeys;
    this.occupied = occupied;
    this.byWeekday = byWeekday;
  }

  isEmpty(): boolean {
    return this.selectedKeys.size === 0 && this.occupied.isEmpty();
  }
}

type OverlapParts = readonly [string, number[], number[], string, string, string];
const overlapCache = new Map<string, OverlapParts>();
const MAX_OVERLAP_CACHE = 2048;

function cachedOverlapParts(weekday: number, pMask: number, wMask: number): OverlapParts {
  const key = `${weekday}:${pMask}:${wMask}`;
  const hit = overlapCache.get(key);
  if (hit !== undefined) return hit;

  const periods = maskToPeriods(pMask);
  const weeks = maskToWeeks(wMask);
  const pLbl = periodLabel(periods);
  const wLbl = weekLabel(weeks);
  const wdName = weekdayLabel(weekday);
  const res: OverlapParts = [wdName, periods, weeks, pLbl, wLbl, `${wdName} ${pLbl} ${wLbl}`];
  if (overlapCache.size >= MAX_OVERLAP_CACHE) {
    overlapCache.clear();
  }
  overlapCache.set(key, res);
  return res;
}

export function buildConflictContext(
  selectedCourses: readonly CourseSelectionInput[],
  conflictOfferingIds: readonly number[],
  snapshot: CatalogSnapshot,
): ConflictContext {
  const selectedKeys = new Set<string>();
  const occupied = new OccupiedScheduleMask();
  const byWeekday = new Map<number, SelectedSlotEntry[]>();
  for (let wd = 1; wd <= 7; wd += 1) {
    byWeekday.set(wd, []);
  }
  const byOid = snapshot.by_offering_id;

  for (const raw of selectedCourses) {
    if (!raw || typeof raw !== "object") continue;
    const rawOid = raw.offering_id;
    if (typeof rawOid === "number" && Number.isInteger(rawOid) && !raw.manual_id) {
      const crow = byOid.get(rawOid);
      if (crow !== undefined && (!raw.course_code || raw.course_code === crow.course_code)) {
        selectedKeys.add(crow.key);
        if (crow.is_online === 0 && crow.slots.length > 0) {
          for (const sm of crow.slots) {
            occupied.add(sm);
            byWeekday.get(sm.weekday)!.push({
              course_key: crow.key,
              title: crow.title,
              slot: sm,
            });
          }
        }
        continue;
      }
    }

    selectedKeys.add(selectionKey(raw));
    const info = resolveCourseTimeInfo(raw, snapshot);
    selectedKeys.add(info.base.key);
    if (info.status !== "scheduled") continue;
    const title = courseTitle(info.base);
    for (const sm of info.slots) {
      occupied.add(sm);
      byWeekday.get(sm.weekday)!.push({
        course_key: info.base.key,
        title,
        slot: sm,
      });
    }
  }

  for (const oid of conflictOfferingIds) {
    const crow = byOid.get(Math.trunc(Number(oid)));
    if (crow === undefined || selectedKeys.has(crow.key)) continue;
    selectedKeys.add(crow.key);
    if (crow.is_online === 1 || crow.slots.length === 0) continue;
    for (const sm of crow.slots) {
      occupied.add(sm);
      byWeekday.get(sm.weekday)!.push({
        course_key: crow.key,
        title: crow.title,
        slot: sm,
      });
    }
  }

  return new ConflictContext(selectedKeys, occupied, byWeekday);
}

export function makeConflictRecord(
  aKey: string,
  aTitle: string,
  bKey: string,
  bTitle: string,
  weekday: number,
  pMask: number,
  wMask: number,
): ConflictRecord {
  const [wdName, periods, weeks, pLbl, wLbl, conflictTime] = cachedOverlapParts(
    weekday,
    pMask,
    wMask,
  );
  return {
    course_a: aTitle,
    course_b: bTitle,
    course_a_key: aKey,
    course_b_key: bKey,
    weekday,
    weekday_name: wdName,
    periods,
    weeks,
    period_label: pLbl,
    week_label: wLbl,
    conflict_time: conflictTime,
  };
}

export function rowHasFastConflict(row: CatalogRow, ctx: ConflictContext): boolean {
  if (row.is_online === 1 || row.slots.length === 0 || ctx.selectedKeys.has(row.key)) {
    return false;
  }
  return ctx.occupied.conflictsWithAny(row.slots);
}

export function evaluateSlotsConflict(params: {
  key: string;
  title: string;
  is_online: 0 | 1;
  slots: readonly SlotMask[];
  note: string;
  ctx: ConflictContext;
}): RowConflictInfo {
  const { key, title, is_online, slots, note, ctx } = params;
  if (ctx.selectedKeys.has(key)) {
    return {
      has_conflict: false,
      status: "already_selected",
      conflict_with: [],
      conflict_time: "",
      message: "已加入备选",
      conflicts: [],
    };
  }
  if (is_online === 1) {
    return {
      has_conflict: false,
      status: "online",
      conflict_with: [],
      conflict_time: "",
      message: "网课不参与冲突检测",
      conflicts: [],
    };
  }
  if (slots.length === 0) {
    return {
      has_conflict: false,
      status: "unknown_time",
      conflict_with: [],
      conflict_time: "",
      message: note || "无法判断时间",
      conflicts: [],
    };
  }
  if (!ctx.occupied.conflictsWithAny(slots)) {
    return {
      has_conflict: false,
      status: "ok",
      conflict_with: [],
      conflict_time: "",
      message: "无冲突",
      conflicts: [],
    };
  }

  const conflicts: ConflictRecord[] = [];
  const clashNames = new Set<string>();
  const clashTimes: string[] = [];

  for (const cSlot of slots) {
    const entries = ctx.byWeekday.get(cSlot.weekday) ?? [];
    for (const sel of entries) {
      if (sel.course_key === key) continue;
      const ov = overlapMasks(cSlot, sel.slot);
      if (ov !== null) {
        const rec = makeConflictRecord(
          key,
          title,
          sel.course_key,
          sel.title,
          cSlot.weekday,
          ov[0],
          ov[1],
        );
        conflicts.push(rec);
        clashNames.add(sel.title);
        if (clashTimes.length < 3) {
          clashTimes.push(rec.conflict_time);
        }
      }
    }
  }

  if (conflicts.length === 0) {
    return {
      has_conflict: false,
      status: "ok",
      conflict_with: [],
      conflict_time: "",
      message: "无冲突",
      conflicts: [],
    };
  }

  return {
    has_conflict: true,
    status: "conflict",
    conflict_with: Array.from(clashNames).sort(),
    conflict_time: clashTimes.join("；"),
    message: "与已选冲突",
    conflicts,
  };
}

type CachedSlotEval = readonly [boolean, ConflictStatusKind, string[], string, string];

function slotTupleKey(slots: readonly SlotMask[]): string {
  return slots.map((s) => `${s.weekday}:${s.periods_mask}:${s.weeks_mask}`).join("|");
}

function evalSlotTupleCached(
  slots: readonly SlotMask[],
  ctx: ConflictContext,
  cache: Map<string, CachedSlotEval>,
): CachedSlotEval {
  const key = slotTupleKey(slots);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;

  if (!ctx.occupied.conflictsWithAny(slots)) {
    const res: CachedSlotEval = [false, "ok", [], "", "无冲突"];
    cache.set(key, res);
    return res;
  }

  const clashNames = new Set<string>();
  const clashTimes: string[] = [];
  for (const cSlot of slots) {
    const wd = cSlot.weekday;
    const cPm = cSlot.periods_mask >>> 0;
    const cWm = cSlot.weeks_mask >>> 0;
    const entries = ctx.byWeekday.get(wd) ?? [];
    for (const sel of entries) {
      const wOv = (cWm & sel.slot.weeks_mask) >>> 0;
      if (!wOv) continue;
      const pOv = (cPm & sel.slot.periods_mask) >>> 0;
      if (!pOv) continue;
      clashNames.add(sel.title);
      if (clashTimes.length < 3) {
        clashTimes.push(cachedOverlapParts(wd, pOv, wOv)[5]);
      }
    }
  }

  const res: CachedSlotEval =
    clashNames.size === 0
      ? [false, "ok", [], "", "无冲突"]
      : [true, "conflict", Array.from(clashNames).sort(), clashTimes.join("；"), "与已选冲突"];
  cache.set(key, res);
  return res;
}

function buildCatalogStatus(
  crow: CatalogRow,
  ctx: ConflictContext,
  slotCache: Map<string, CachedSlotEval>,
): ConflictStatusItem {
  const key = crow.key;
  if (ctx.selectedKeys.has(key)) {
    return {
      key,
      offering_id: crow.offering_id,
      course_code: crow.course_code,
      course_name: crow.course_name,
      has_conflict: false,
      status: "already_selected",
      conflict_with: [],
      conflict_time: "",
      message: "已加入备选",
    };
  }
  if (crow.is_online) {
    return {
      key,
      offering_id: crow.offering_id,
      course_code: crow.course_code,
      course_name: crow.course_name,
      has_conflict: false,
      status: "online",
      conflict_with: [],
      conflict_time: "",
      message: "网课不参与冲突检测",
    };
  }
  if (crow.slots.length === 0) {
    return {
      key,
      offering_id: crow.offering_id,
      course_code: crow.course_code,
      course_name: crow.course_name,
      has_conflict: false,
      status: "unknown_time",
      conflict_with: [],
      conflict_time: "",
      message: !crow.time_raw ? "缺少时间信息" : "无法判断时间",
    };
  }

  const [hasC, st, cWith, cTime, msg] = evalSlotTupleCached(crow.slots, ctx, slotCache);
  return {
    key,
    offering_id: crow.offering_id,
    course_code: crow.course_code,
    course_name: crow.course_name,
    has_conflict: hasC,
    status: st,
    conflict_with: cWith,
    conflict_time: cTime,
    message: msg,
  };
}

export function checkCourseConflicts(
  snapshot: CatalogSnapshot,
  selectedCourses: readonly CourseSelectionInput[],
  candidateCourses: readonly CourseSelectionInput[],
  candidateOfferingIds?: readonly number[],
): { statuses: ConflictStatusItem[] } {
  const ctx = buildConflictContext(selectedCourses, [], snapshot);
  const byOid = snapshot.by_offering_id;
  const byKey = snapshot.by_selection_key;
  const slotCache = new Map<string, CachedSlotEval>();
  const statuses: ConflictStatusItem[] = [];

  for (const raw of candidateCourses) {
    if (!raw || typeof raw !== "object") continue;
    if (!raw.manual_id) {
      const rawOid = raw.offering_id;
      if (typeof rawOid === "number" && Number.isInteger(rawOid)) {
        const crow = byOid.get(rawOid);
        if (crow !== undefined && (!raw.course_code || raw.course_code === crow.course_code)) {
          statuses.push(buildCatalogStatus(crow, ctx, slotCache));
          continue;
        }
      }
      if (typeof raw.key === "string" && raw.key) {
        const crow = byKey.get(raw.key);
        if (crow !== undefined) {
          statuses.push(buildCatalogStatus(crow, ctx, slotCache));
          continue;
        }
      }
    }

    const info = resolveCourseTimeInfo(raw, snapshot);
    const res = evaluateSlotsConflict({
      key: info.base.key,
      title: courseTitle(info.base),
      is_online: info.base.is_online,
      slots: info.slots,
      note: info.note,
      ctx,
    });
    statuses.push({
      key: info.base.key,
      offering_id: info.base.offering_id,
      course_code: info.base.course_code,
      course_name: info.base.course_name,
      ...res,
    });
  }

  for (const oid of candidateOfferingIds ?? []) {
    const crow = byOid.get(Math.trunc(Number(oid)));
    if (crow !== undefined) {
      statuses.push(buildCatalogStatus(crow, ctx, slotCache));
    }
  }

  return { statuses };
}
