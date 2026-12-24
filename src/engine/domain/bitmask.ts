import type { CompactTimeSlot } from "@/api/types";
import { MAX_PERIODS, TOTAL_WEEKS, WEEKDAY_NAMES } from "./constants";
import { intOrNone } from "./normalize";

export const MAX_BITMASK_PERIODS = 16;
export const MAX_BITMASK_WEEKS = 32;

export interface SlotMask {
  readonly weekday: number;
  readonly periods_mask: number;
  readonly weeks_mask: number;
  readonly start_period: number;
  readonly end_period: number;
  readonly week_start: number;
  readonly week_end: number;
  readonly week_unknown: boolean;
  readonly time_raw: string;
}

export interface TimeEntryLike {
  weekday?: unknown;
  start_period?: unknown;
  end_period?: unknown;
  periods?: readonly number[] | null;
  periods_json?: unknown;
  week_start?: unknown;
  week_end?: unknown;
  weeks?: readonly number[] | null;
  weeks_json?: unknown;
  time_raw?: unknown;
  parse_status?: unknown;
}

function bitLength32(n: number): number {
  const u = n >>> 0;
  return u === 0 ? 0 : 32 - Math.clz32(u);
}

export function slotMaskToCompact(slot: SlotMask): CompactTimeSlot {
  return {
    weekday: slot.weekday,
    periods_mask: slot.periods_mask,
    weeks_mask: slot.weeks_mask,
    start_period: slot.start_period,
    end_period: slot.end_period,
    week_start: slot.week_start,
    week_end: slot.week_end,
    week_unknown: slot.week_unknown,
  };
}

export function periodsToMask(
  periods: Iterable<number>,
  maxPeriods: number = MAX_BITMASK_PERIODS,
): number {
  let mask = 0;
  for (const p of periods) {
    if (p >= 1 && p <= maxPeriods) mask = (mask | (1 << (p - 1))) >>> 0;
  }
  return mask;
}

export function weeksToMask(
  weeks: Iterable<number>,
  maxWeeks: number = MAX_BITMASK_WEEKS,
): number {
  let mask = 0;
  for (const w of weeks) {
    if (w >= 1 && w <= maxWeeks) mask = (mask | (1 << (w - 1))) >>> 0;
  }
  return mask;
}

export function maskToBits(mask: number): number[] {
  const result: number[] = [];
  let m = mask >>> 0;
  while (m !== 0) {
    const lsb = (m & -m) >>> 0;
    result.push(bitLength32(lsb));
    m = (m ^ lsb) >>> 0;
  }
  return result;
}

export const maskToPeriods = maskToBits;
export const maskToWeeks = maskToBits;

export function maskMinMax(mask: number): [number, number] {
  const u = mask >>> 0;
  return u === 0 ? [0, 0] : [bitLength32((u & -u) >>> 0), bitLength32(u)];
}

export function parseIntList(value: unknown): number[] {
  if (value === null || value === undefined || value === "" || value === "[]") return [];
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  const set = new Set<number>();
  for (const item of parsed) {
    const n = intOrNone(item);
    if (n !== null) set.add(n);
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function rangeList(start: unknown, end: unknown, low: number, high: number): number[] {
  const s = intOrNone(start);
  const e = intOrNone(end);
  if (s === null || e === null) return [];
  const lo = Math.max(low, s);
  const hi = Math.min(high, e);
  if (lo > hi) return [];
  const out: number[] = [];
  for (let i = lo; i <= hi; i += 1) out.push(i);
  return out;
}

export function buildSlotMask(
  weekday: number,
  periods: Iterable<number>,
  weeks: Iterable<number>,
  options: { weekUnknown?: boolean; timeRaw?: string } = {},
): SlotMask | null {
  if (weekday < 1 || weekday > 7) return null;
  const pMask = periodsToMask(periods, MAX_BITMASK_PERIODS);
  const wMask = weeksToMask(weeks, TOTAL_WEEKS);
  if (!pMask || !wMask) return null;
  const [sp, ep] = maskMinMax(pMask);
  const [ws, we] = maskMinMax(wMask);
  return {
    weekday,
    periods_mask: pMask,
    weeks_mask: wMask,
    start_period: sp,
    end_period: ep,
    week_start: ws,
    week_end: we,
    week_unknown: Boolean(options.weekUnknown),
    time_raw: options.timeRaw ?? "",
  };
}

export function slotMaskFromTimeEntry(entry: TimeEntryLike): SlotMask | null {
  if (String(entry.parse_status ?? "").trim() !== "parsed") return null;
  const wd = intOrNone(entry.weekday);
  if (wd === null || wd < 1 || wd > 7) return null;

  let periods =
    Array.isArray(entry.periods) && entry.periods.length > 0
      ? parseIntList(entry.periods)
      : parseIntList(entry.periods_json);
  if (!periods.length) periods = rangeList(entry.start_period, entry.end_period, 1, MAX_BITMASK_PERIODS);
  const pMask = periodsToMask(periods, MAX_BITMASK_PERIODS);
  if (!pMask) return null;

  let weeks =
    Array.isArray(entry.weeks) && entry.weeks.length > 0
      ? parseIntList(entry.weeks)
      : parseIntList(entry.weeks_json);
  if (!weeks.length) weeks = rangeList(entry.week_start, entry.week_end, 1, TOTAL_WEEKS);
  const weekUnknown = weeks.length === 0;
  const wMask = weekUnknown ? ((1 << TOTAL_WEEKS) - 1) >>> 0 : weeksToMask(weeks, TOTAL_WEEKS);
  if (!wMask) return null;

  const [sp, ep] = maskMinMax(pMask);
  const [ws, we] = maskMinMax(wMask);
  return {
    weekday: wd,
    periods_mask: pMask,
    weeks_mask: wMask,
    start_period: sp,
    end_period: ep,
    week_start: ws,
    week_end: we,
    week_unknown: weekUnknown,
    time_raw: String(entry.time_raw ?? "").trim(),
  };
}

export function slotsOverlap(a: SlotMask, b: SlotMask): boolean {
  return (
    a.weekday === b.weekday &&
    ((a.weeks_mask & b.weeks_mask) >>> 0) !== 0 &&
    ((a.periods_mask & b.periods_mask) >>> 0) !== 0
  );
}

export function overlapMasks(a: SlotMask, b: SlotMask): [number, number] | null {
  if (a.weekday !== b.weekday) return null;
  const wOv = (a.weeks_mask & b.weeks_mask) >>> 0;
  if (!wOv) return null;
  const pOv = (a.periods_mask & b.periods_mask) >>> 0;
  return pOv ? [pOv, wOv] : null;
}

export class OccupiedScheduleMask {
  private readonly dayPeriods = new Uint32Array(8);
  private readonly slotWeeks = Array.from({ length: 8 }, () => new Uint32Array(MAX_BITMASK_PERIODS));

  constructor(slots: Iterable<SlotMask> = []) {
    for (const slot of slots) this.add(slot);
  }

  add(slot: SlotMask): void {
    const wd = slot.weekday;
    if (wd < 1 || wd > 7 || !slot.periods_mask || !slot.weeks_mask) return;
    this.dayPeriods[wd] = (this.dayPeriods[wd] | slot.periods_mask) >>> 0;
    const row = this.slotWeeks[wd];
    let m = slot.periods_mask >>> 0;
    while (m !== 0) {
      const lsb = (m & -m) >>> 0;
      const idx = bitLength32(lsb) - 1;
      if (idx < MAX_BITMASK_PERIODS) row[idx] = (row[idx] | slot.weeks_mask) >>> 0;
      m = (m ^ lsb) >>> 0;
    }
  }

  isEmpty(): boolean {
    for (let d = 1; d <= 7; d += 1) if (this.dayPeriods[d] !== 0) return false;
    return true;
  }

  conflictsWithSlot(slot: SlotMask): boolean {
    const wd = slot.weekday;
    if (wd < 1 || wd > 7) return false;
    let m = (slot.periods_mask & this.dayPeriods[wd]) >>> 0;
    if (!m) return false;
    const row = this.slotWeeks[wd];
    const wMask = slot.weeks_mask >>> 0;
    while (m !== 0) {
      const lsb = (m & -m) >>> 0;
      const idx = bitLength32(lsb) - 1;
      if (idx < MAX_BITMASK_PERIODS && ((row[idx] & wMask) >>> 0) !== 0) return true;
      m = (m ^ lsb) >>> 0;
    }
    return false;
  }

  conflictsWithAny(slots: Iterable<SlotMask>): boolean {
    for (const slot of slots) if (this.conflictsWithSlot(slot)) return true;
    return false;
  }
}

export function clampDisplayPeriods(periods: readonly number[]): [number[], number | null] {
  if (!periods.length) return [[], null];
  const rawMax = Math.max(...periods);
  const inRange = periods.filter((p) => p >= 1 && p <= MAX_PERIODS);
  const clamped = inRange.length > 0 ? inRange : rawMax > MAX_PERIODS ? [MAX_PERIODS] : [];
  return [clamped, rawMax > MAX_PERIODS ? rawMax : null];
}

export function formatRanges(values: readonly number[], suffix = ""): string {
  const nums = Array.from(new Set(values)).sort((a, b) => a - b);
  if (!nums.length) return "未知";
  const ranges: string[] = [];
  let start = nums[0];
  let prev = nums[0];
  for (let i = 1; i < nums.length; i += 1) {
    if (nums[i] === prev + 1) {
      prev = nums[i];
      continue;
    }
    ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = prev = nums[i];
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
  return `${ranges.join(",")}${suffix}`;
}

export function periodLabel(periods: readonly number[]): string {
  return `第${formatRanges(periods)}节`;
}

export function weekLabel(weeks: readonly number[]): string {
  return `第${formatRanges(weeks)}周`;
}

export function weekdayLabel(weekday: number | null | undefined): string {
  return WEEKDAY_NAMES[Math.trunc(weekday ?? 0)] ?? "星期未知";
}
