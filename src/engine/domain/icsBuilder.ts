import { PERIOD_START_END } from "./constants";

const TZID = "Asia/Shanghai";
const ICS_PERIOD_START_END: Readonly<Record<number, readonly [string, string]>> = {
  ...PERIOD_START_END,
  13: ["21:10", "21:55"],
};

const VTIMEZONE_SHANGHAI = [
  "BEGIN:VTIMEZONE",
  `TZID:${TZID}`,
  "X-LIC-LOCATION:Asia/Shanghai",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:+0800",
  "TZOFFSETTO:+0800",
  "TZNAME:CST",
  "DTSTART:19700101T000000",
  "END:STANDARD",
  "END:VTIMEZONE",
] as const;

const TERM_YEAR_RE = /(20\d{2})\s*-\s*(20\d{2})/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const UTF8_ENCODER = new TextEncoder();

interface CalendarYmd {
  year: number;
  month: number;
  day: number;
}

export interface IcsTimetableCellInput {
  course_code?: string;
  course_name?: string;
  teacher?: string;
  credits?: number | string | null;
  location?: string;
  time_raw?: string;
  weekday?: number;
  periods?: readonly number[];
  raw_end_period?: number;
  weeks?: readonly number[];
  week_label?: string;
  period_label?: string;
}

export interface BuildIcsOptions {
  termStartDate: string | Date;
  calendarName?: string;
  now?: Date;
}

const pad2 = (n: number): string => String(n).padStart(2, "0");

function addDays(d: CalendarYmd, days: number): CalendarYmd {
  const dt = new Date(Date.UTC(d.year, d.month - 1, d.day + days));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

function pyWeekday(d: CalendarYmd): number {
  return (new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay() + 6) % 7;
}

function parseStartDate(input: string | Date): CalendarYmd {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) throw new Error("开学日期无效");
    return { year: input.getFullYear(), month: input.getMonth() + 1, day: input.getDate() };
  }
  const match = ISO_DATE_RE.exec(String(input ?? "").trim());
  if (!match) throw new Error(`开学日期格式无效，应为 YYYY-MM-DD：${input}`);
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() + 1 !== month || dt.getUTCDate() !== day) {
    throw new Error(`开学日期格式无效，应为 YYYY-MM-DD：${input}`);
  }
  return { year, month, day };
}

export function inferSemesterStartDate(term: string): string {
  const match = TERM_YEAR_RE.exec(term || "");
  if (!match) return "2026-09-07";
  const anchor: CalendarYmd = term.includes("二")
    ? { year: Number.parseInt(match[2], 10), month: 3, day: 1 }
    : { year: Number.parseInt(match[1], 10), month: 9, day: 1 };
  const target = addDays(anchor, (7 - pyWeekday(anchor)) % 7);
  return `${String(target.year).padStart(4, "0")}-${pad2(target.month)}-${pad2(target.day)}`;
}

export function escapeIcsText(value: string): string {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n?/g, "\n")
    .replace(/\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export function foldIcsLine(line: string, limit = 75): string {
  if (UTF8_ENCODER.encode(line).length <= limit) return line;
  const chunks: string[] = [];
  let chars: string[] = [];
  let bytes = 0;
  let maxBytes = limit;
  for (const ch of line) {
    const chLen = UTF8_ENCODER.encode(ch).length;
    if (bytes + chLen > maxBytes && chars.length > 0) {
      chunks.push(chars.join(""));
      chars = [ch];
      bytes = chLen;
      maxBytes = limit - 1;
    } else {
      chars.push(ch);
      bytes += chLen;
    }
  }
  if (chars.length > 0) chunks.push(chars.join(""));
  return chunks.join("\r\n ");
}

function splitContiguousPeriods(periods: readonly number[]): Array<[number, number]> {
  const nums = Array.from(
    new Set(periods.filter((p) => Object.prototype.hasOwnProperty.call(ICS_PERIOD_START_END, p))),
  ).sort((a, b) => a - b);
  if (!nums.length) return [];
  const runs: Array<[number, number]> = [];
  let start = nums[0];
  let prev = nums[0];
  for (let i = 1; i < nums.length; i += 1) {
    if (nums[i] === prev + 1) {
      prev = nums[i];
    } else {
      runs.push([start, prev]);
      start = prev = nums[i];
    }
  }
  runs.push([start, prev]);
  return runs;
}

function groupWeeksForRrule(weeks: readonly number[]): Array<[number, number, number]> {
  const nums = Array.from(new Set(weeks.filter((w) => w >= 1))).sort((a, b) => a - b);
  if (!nums.length) return [];
  if (nums.length === 1) return [[nums[0], 1, 1]];
  const diffs = new Set<number>();
  for (let i = 0; i < nums.length - 1; i += 1) diffs.add(nums[i + 1] - nums[i]);
  if (diffs.size === 1) {
    const step = Array.from(diffs)[0];
    if (step === 1 || step === 2) return [[nums[0], step, nums.length]];
  }
  const runs: Array<[number, number, number]> = [];
  let start = nums[0];
  let prev = nums[0];
  let count = 1;
  for (let i = 1; i < nums.length; i += 1) {
    if (nums[i] === prev + 1) {
      prev = nums[i];
      count += 1;
    } else {
      runs.push([start, 1, count]);
      start = prev = nums[i];
      count = 1;
    }
  }
  runs.push([start, 1, count]);
  return runs;
}

function formatUtcStamp(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}` +
    `T${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}${pad2(date.getUTCSeconds())}Z`
  );
}

function formatLocalDateTime(d: CalendarYmd, hhmm: string): string {
  const [h, m] = hhmm.split(":", 2);
  return (
    `${String(d.year).padStart(4, "0")}${pad2(d.month)}${pad2(d.day)}` +
    `T${pad2(Number.parseInt(h, 10))}${pad2(Number.parseInt(m, 10))}00`
  );
}

function deterministicUidHash(seed: string): string {
  const bytes = UTF8_ENCODER.encode(seed);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 = Math.imul(h1 ^ bytes[i], 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (bytes[i] + ((i * 31) & 0xff)), 0x85ebca6b) >>> 0;
  }
  h1 = (h1 ^ (h2 >>> 16)) >>> 0;
  h2 = (h2 ^ (h1 >>> 16)) >>> 0;
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

export function buildIcsCalendar(
  timetableCells: readonly IcsTimetableCellInput[],
  options: BuildIcsOptions,
): [string, number] {
  const parsedStart = parseStartDate(options.termStartDate);
  const week1Monday = addDays(parsedStart, -pyWeekday(parsedStart));
  const dtstamp = formatUtcStamp(options.now ?? new Date());
  const calendarName = options.calendarName ?? "拾课课表";

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//CoursePlanner//Shike v2//ZH",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
    `X-WR-TIMEZONE:${TZID}`,
    ...VTIMEZONE_SHANGHAI,
  ];
  let eventsCount = 0;

  for (let idx = 0; idx < timetableCells.length; idx += 1) {
    const cell = timetableCells[idx];
    const weekday = Math.trunc(Number(cell.weekday ?? 0));
    if (weekday < 1 || weekday > 7) continue;

    const periods = (cell.periods ?? [])
      .map((p) => Math.trunc(Number(p)))
      .filter((p) => Object.prototype.hasOwnProperty.call(ICS_PERIOD_START_END, p));
    if (cell.raw_end_period === 13 && periods.includes(12) && !periods.includes(13)) {
      periods.push(13);
    }
    const weeks = (cell.weeks ?? []).map((w) => Math.trunc(Number(w))).filter((w) => w >= 1);
    if (!periods.length || !weeks.length) continue;

    const courseName = String(cell.course_name || "未命名课程").trim();
    const courseCode = String(cell.course_code || "").trim();
    const teacher = String(cell.teacher || "").trim();
    const location = String(cell.location || "").trim();
    const timeRaw = String(cell.time_raw || "").trim();
    const wl = String(cell.week_label || "").trim();
    const pl = String(cell.period_label || "").trim();
    const cr = cell.credits;

    const descParts: string[] = [];
    if (courseCode) descParts.push(`课程代码: ${courseCode}`);
    if (teacher) descParts.push(`教师: ${teacher}`);
    if (cr !== null && cr !== undefined && cr !== "" && cr !== 0) {
      descParts.push(`学分: ${typeof cr === "number" ? Number(cr.toPrecision(6)) : cr}`);
    }
    if (wl || pl) descParts.push(`时间: ${`${wl} ${pl}`.trim()}`);
    if (timeRaw) descParts.push(`原始时间: ${timeRaw}`);
    const description = descParts.join("\n");

    const periodRuns = splitContiguousPeriods(periods);
    const weekRuns = groupWeeksForRrule(weeks);

    for (let pIdx = 0; pIdx < periodRuns.length; pIdx += 1) {
      const [pStart, pEnd] = periodRuns[pIdx];
      const [startHhmm] = ICS_PERIOD_START_END[pStart];
      const [, endHhmm] = ICS_PERIOD_START_END[pEnd];
      for (let wIdx = 0; wIdx < weekRuns.length; wIdx += 1) {
        const [firstWeek, interval, count] = weekRuns[wIdx];
        const eventDay = addDays(week1Monday, (firstWeek - 1) * 7 + (weekday - 1));
        const uidSeed = `${courseCode}|${courseName}|${teacher}|${weekday}|${pStart}-${pEnd}|${firstWeek}|${interval}|${count}|${idx}|${pIdx}|${wIdx}`;
        lines.push("BEGIN:VEVENT");
        lines.push(`UID:shike-${deterministicUidHash(uidSeed)}@course-planner.local`);
        lines.push(`DTSTAMP:${dtstamp}`);
        lines.push(`DTSTART;TZID=${TZID}:${formatLocalDateTime(eventDay, startHhmm)}`);
        lines.push(`DTEND;TZID=${TZID}:${formatLocalDateTime(eventDay, endHhmm)}`);
        if (count > 1) {
          lines.push(
            interval > 1
              ? `RRULE:FREQ=WEEKLY;INTERVAL=${interval};COUNT=${count}`
              : `RRULE:FREQ=WEEKLY;COUNT=${count}`,
          );
        }
        lines.push(`SUMMARY:${escapeIcsText(courseName)}`);
        if (location) lines.push(`LOCATION:${escapeIcsText(location)}`);
        if (description) lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
        lines.push("END:VEVENT");
        eventsCount += 1;
      }
    }
  }

  lines.push("END:VCALENDAR");
  return [`${lines.map((line) => foldIcsLine(line)).join("\r\n")}\r\n`, eventsCount];
}
