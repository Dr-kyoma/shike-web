import { TOTAL_WEEKS } from "./constants";
import { cleanText } from "./normalize";

const RANGE_RE = /(\d+)\s*-\s*(\d+)/g;
const DIGITS_RE = /\d+/g;
const TIME_ENTRY_RE = /([一二三四五六日天])\s*\[([^\]]+)\]/g;
const STRIP_BRACKETS_RE = /\[[^\]]*\]/g;
const STRIP_PERIODS_RE = /第?\s*\d+(?:\s*[-,，、]\s*\d+)*\s*节/g;
const STRIP_WEEKDAY_RE = /(?:星期|周)[一二三四五六日天]|星期[1-7]/g;

const MANUAL_PATTERNS = [
  /(?:星期|周)?([一二三四五六日天1-7])\s*\[([^\]]+)\]/g,
  /(?:星期|周)([一二三四五六日天1-7])\s*第?([\d,\-、，\s]+)节/g,
] as const;

export const DAY_MAP: Readonly<Record<string, number>> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  日: 7,
  天: 7,
  "1": 1,
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
};

export interface ParsedTimeEntry {
  weekday: number;
  start_period: number;
  end_period: number;
  periods: number[];
  periods_json: string;
  week_start: number | null;
  week_end: number | null;
  weeks: number[];
  weeks_json: string;
  week_type: string;
  time_raw: string;
  parse_status: "parsed";
  note: string;
}

export function combineTime(
  row: Record<string, unknown>,
  columns: Iterable<string>,
): string {
  const colset = new Set(columns);
  for (const name of ["上课时间", "时间", "周次节次", "星期节次"]) {
    if (colset.has(name)) {
      const direct = cleanText(row[name]);
      if (direct) return direct;
    }
  }
  const weeks = cleanText(row["周次"]);
  const sections = cleanText(row["节次"]);
  return [weeks, sections].filter(Boolean).join(" ");
}

function numbersOutsideRanges(text: string): number[] {
  const withoutRanges = text.replace(RANGE_RE, " ");
  const out: number[] = [];
  for (const match of withoutRanges.matchAll(DIGITS_RE)) {
    out.push(Number.parseInt(match[0], 10));
  }
  return out;
}

export function parseWeeks(
  weeksText: unknown,
): [number | null, number | null, number[], string, string] {
  const raw = cleanText(weeksText);
  if (!raw) {
    return [null, null, [], "unknown", "缺少周次"];
  }
  const weekType = raw.includes("单") ? "odd" : raw.includes("双") ? "even" : "all";

  const weeks = new Set<number>();
  for (const match of raw.matchAll(RANGE_RE)) {
    const s = Number.parseInt(match[1], 10);
    const e = Number.parseInt(match[2], 10);
    if (s <= e) {
      for (let w = s; w <= e; w += 1) weeks.add(w);
    }
  }
  for (const num of numbersOutsideRanges(raw)) {
    weeks.add(num);
  }

  if (weeks.size === 0) {
    return [null, null, [], "unknown", "无法解析周次"];
  }

  let weekList = Array.from(weeks);
  if (weekType === "odd") {
    weekList = weekList.filter((w) => w % 2 === 1);
  } else if (weekType === "even") {
    weekList = weekList.filter((w) => w % 2 === 0);
  }
  weekList.sort((a, b) => a - b);

  if (weekList.length === 0) {
    return [null, null, [], weekType, "无法解析周次"];
  }
  return [weekList[0], weekList[weekList.length - 1], weekList, weekType, ""];
}

export function parsePeriods(periodText: unknown): number[] {
  const raw = cleanText(periodText);
  const periods = new Set<number>();
  for (const match of raw.matchAll(RANGE_RE)) {
    const s = Number.parseInt(match[1], 10);
    const e = Number.parseInt(match[2], 10);
    if (s <= e) {
      for (let p = s; p <= e; p += 1) periods.add(p);
    }
  }
  for (const num of numbersOutsideRanges(raw)) {
    periods.add(num);
  }
  return Array.from(periods).sort((a, b) => a - b);
}

export function parseTimeEntries(
  timeRaw: unknown,
  weeksText: unknown = "",
  sectionsText: unknown = "",
): ParsedTimeEntry[] {
  const raw = cleanText(timeRaw);
  if (!raw) {
    return [];
  }
  const weeksSource = cleanText(weeksText) || raw;
  const sectionsSource = cleanText(sectionsText) || raw;
  const [weekStart, weekEnd, weeks, weekType, weekNote] = parseWeeks(weeksSource);
  const weeksJson = JSON.stringify(weeks);
  const entries: ParsedTimeEntry[] = [];

  for (const match of sectionsSource.matchAll(TIME_ENTRY_RE)) {
    const weekday = DAY_MAP[match[1]];
    const periods = parsePeriods(match[2]);
    if (!weekday || periods.length === 0) {
      continue;
    }
    entries.push({
      weekday,
      start_period: periods[0],
      end_period: periods[periods.length - 1],
      periods,
      periods_json: JSON.stringify(periods),
      week_start: weekStart,
      week_end: weekEnd,
      weeks,
      weeks_json: weeksJson,
      week_type: weekType,
      time_raw: raw,
      parse_status: "parsed",
      note: weekNote,
    });
  }
  return entries;
}

export function parseManualWeeks(raw: string, maxWeeks: number = TOTAL_WEEKS): number[] {
  const text = cleanText(raw);
  const weekType = text.includes("单") ? "odd" : text.includes("双") ? "even" : "all";
  let weekText = text.replace(STRIP_BRACKETS_RE, " ");
  weekText = weekText.replace(STRIP_PERIODS_RE, " ");
  weekText = weekText.replace(STRIP_WEEKDAY_RE, " ");

  const weeksSet = new Set<number>();
  for (const match of weekText.matchAll(RANGE_RE)) {
    const s = Number.parseInt(match[1], 10);
    const e = Number.parseInt(match[2], 10);
    if (s <= e) {
      const low = Math.max(1, s);
      const high = Math.min(maxWeeks, e);
      for (let w = low; w <= high; w += 1) weeksSet.add(w);
    }
  }
  for (const num of numbersOutsideRanges(weekText)) {
    if (num >= 1 && num <= maxWeeks) {
      weeksSet.add(num);
    }
  }

  let weeks =
    weeksSet.size > 0
      ? Array.from(weeksSet).sort((a, b) => a - b)
      : Array.from({ length: maxWeeks }, (_, i) => i + 1);
  if (weekType === "odd") {
    weeks = weeks.filter((w) => w % 2 === 1);
  } else if (weekType === "even") {
    weeks = weeks.filter((w) => w % 2 === 0);
  }
  return weeks;
}

export function parseManualSlotTuples(timeRaw: string): Array<[number, number[], number[]]> {
  const raw = cleanText(timeRaw);
  if (!raw) {
    return [];
  }
  const weeks = parseManualWeeks(raw);
  const results: Array<[number, number[], number[]]> = [];
  const seen = new Set<string>();

  for (const pattern of MANUAL_PATTERNS) {
    for (const match of raw.matchAll(pattern)) {
      const weekday = DAY_MAP[match[1]];
      const periods = parsePeriods(match[2]).filter((p) => p >= 1 && p <= 16);
      if (!weekday || periods.length === 0) {
        continue;
      }
      const dedupe = `${weekday}:${periods.join(",")}`;
      if (seen.has(dedupe)) {
        continue;
      }
      seen.add(dedupe);
      results.push([weekday, periods, weeks]);
    }
  }
  return results;
}
