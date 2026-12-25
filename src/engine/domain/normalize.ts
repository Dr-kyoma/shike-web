import { ONLINE_KEYWORDS } from "./constants";

const WS_RE = /\s+/g;
const FLOAT_RE = /-?\d+(?:\.\d+)?/;
const CODE_RE = /\d{6,}/;
const BRACKET_CODE_RE = /\[\s*(\d{6,})\s*\]\s*(.*)/;
const LEADING_CODE_RE = /^\s*\[?\s*\d{6,}\s*\]?\s*/;
const TERM_TITLE_RE = /20\d{2}\s*-\s*20\d{2}学年第[一二三四]学期/;
const TRAILING_DOT_ZERO_RE = /^\d+\.0$/;

const HEADER_KEYWORDS: ReadonlySet<string> = new Set([
  "课程",
  "课程/环节",
  "课程名称",
  "课程名",
  "课程代码",
  "课程编码",
  "学分",
  "获得学分",
  "新学分",
  "类别",
  "课程类别",
  "课程类别一",
  "课程类别二",
  "学年学期",
  "学期",
  "模块",
  "周次",
  "节次",
  "上课时间地点",
  "任课教师",
]);

export function cleanText(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (typeof value === "number" && !Number.isFinite(value)) {
    return "";
  }
  const text = String(value).replace(/\u3000/g, " ").trim();
  const low = text.toLowerCase();
  return low === "nan" || low === "none" ? "" : text;
}

export function compactText(value: unknown): string {
  return cleanText(value).replace(/\n/g, "").replace(WS_RE, "");
}

export function toFloat(value: unknown, defaultValue: number | null = 0.0): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : defaultValue;
  }
  if (typeof value === "boolean") {
    return defaultValue;
  }
  const text = cleanText(value);
  if (!text) {
    return defaultValue;
  }
  const match = FLOAT_RE.exec(text.replace(/,/g, ""));
  if (!match) {
    return defaultValue;
  }
  const parsed = Number.parseFloat(match[0]);
  return Number.isFinite(parsed) ? parsed : defaultValue;
}

export function toNum(value: unknown): number {
  const parsed = toFloat(value, 0.0);
  return parsed === null ? 0.0 : parsed;
}

export function intOrNone(value: unknown): number | null {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") {
    return null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.trunc(value) : null;
  }
  if (typeof value === "string" && value.trim() === "") {
    return null;
  }
  const f = Number(value);
  return Number.isFinite(f) ? Math.trunc(f) : null;
}

export function normalizeCode(value: unknown): string {
  let text = compactText(value);
  if (!text) {
    return "";
  }
  if (TRAILING_DOT_ZERO_RE.test(text)) {
    text = text.slice(0, -2);
  }
  const match = CODE_RE.exec(text);
  return match ? match[0] : "";
}

export function extractCourseCodeName(
  courseText: unknown = "",
  codeValue: unknown = "",
  nameValue: unknown = "",
): [string, string] {
  const text = cleanText(courseText);
  let code = normalizeCode(codeValue);
  let name = cleanText(nameValue);
  const bracket = BRACKET_CODE_RE.exec(text);
  if (bracket) {
    code = code || bracket[1];
    name = name || cleanText(bracket[2]);
  } else if (text) {
    code = code || normalizeCode(text);
    if (!name) {
      name = text.replace(LEADING_CODE_RE, "").trim();
    }
  }
  if (name) {
    name = name.replace(LEADING_CODE_RE, "").trim();
  }
  return [code, name];
}

export function uniqueColumns(values: Iterable<unknown>): string[] {
  const seen = new Map<string, number>();
  const columns: string[] = [];
  let idx = 0;
  for (const value of values) {
    const name = compactText(value) || `列${idx + 1}`;
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    columns.push(count === 0 ? name : `${name}_${count + 1}`);
    idx += 1;
  }
  return columns;
}

export function rowHasContent(row: Iterable<unknown>): boolean {
  for (const v of row) {
    if (cleanText(v)) {
      return true;
    }
  }
  return false;
}

export function rowToJson(row: Iterable<unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  let idx = 0;
  for (const v of row) {
    const cleaned = cleanText(v);
    if (cleaned !== "") {
      out[String(idx)] = cleaned;
    }
    idx += 1;
  }
  return out;
}

export function findHeaderRow(
  rows: readonly (readonly unknown[])[],
  extraKeywords: Iterable<string> = [],
): number | null {
  const keywords = new Set<string>(HEADER_KEYWORDS);
  for (const k of extraKeywords) {
    const ck = compactText(k);
    if (ck) keywords.add(ck);
  }
  const keywordList = Array.from(keywords);
  let bestIdx: number | null = null;
  let bestScore = 0;
  const limit = Math.min(rows.length, 12);
  for (let idx = 0; idx < limit; idx += 1) {
    let score = 0;
    for (const v of rows[idx]) {
      const val = compactText(v);
      if (!val) continue;
      if (keywords.has(val)) {
        score += 2;
      } else if (keywordList.some((kw) => kw && val.includes(kw))) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }
  return bestScore >= 2 ? bestIdx : null;
}

export interface TableRecord {
  _raw_row_index: number;
  [column: string]: string | number;
}

export function tableFromRows(
  rows: readonly (readonly unknown[])[],
  headerRow: number | null = null,
): [string[], TableRecord[], number | null] {
  if (!rows.length) {
    return [[], [], null];
  }
  let maxCols = 0;
  for (const r of rows) {
    if (r.length > maxCols) maxCols = r.length;
  }
  if (maxCols === 0) {
    return [[], [], null];
  }
  const resolvedHeader = headerRow === null ? findHeaderRow(rows) : headerRow;
  if (resolvedHeader === null) {
    const columns = Array.from({ length: maxCols }, (_, i) => `列${i + 1}`);
    const records: TableRecord[] = rows.map((rawRow, idx) => {
      const rec: TableRecord = { _raw_row_index: idx + 1 };
      for (let c = 0; c < maxCols; c += 1) {
        rec[columns[c]] = c < rawRow.length ? cleanText(rawRow[c]) : "";
      }
      return rec;
    });
    return [columns, records, null];
  }

  const rawHeader = rows[resolvedHeader] ?? [];
  const headerValues: unknown[] = Array.from({ length: maxCols }, (_, c) =>
    c < rawHeader.length ? rawHeader[c] : "",
  );
  const columns = uniqueColumns(headerValues);
  const records: TableRecord[] = [];
  for (let idx = resolvedHeader + 1; idx < rows.length; idx += 1) {
    const rawRow = rows[idx];
    const rec: TableRecord = { _raw_row_index: idx + 1 };
    for (let c = 0; c < columns.length; c += 1) {
      rec[columns[c]] = c < rawRow.length ? cleanText(rawRow[c]) : "";
    }
    records.push(rec);
  }
  return [columns, records, resolvedHeader + 1];
}

export function findColumn(
  columns: Iterable<string>,
  exact: Iterable<string> = [],
  contains: Iterable<string> = [],
  excludeContains: Iterable<string> = [],
): string | null {
  const colList = Array.from(columns);
  const exactNorm = new Set(Array.from(exact, (v) => compactText(v)));
  const containsNorm = Array.from(contains, (v) => compactText(v)).filter(Boolean);
  const excludeNorm = Array.from(excludeContains, (v) => compactText(v)).filter(Boolean);
  for (const col of colList) {
    if (exactNorm.has(compactText(col))) {
      return col;
    }
  }
  for (const col of colList) {
    const name = compactText(col);
    if (excludeNorm.length > 0 && excludeNorm.some((ex) => name.includes(ex))) {
      continue;
    }
    if (containsNorm.some((token) => name.includes(token))) {
      return col;
    }
  }
  return null;
}

export function findFirstColumn(
  columns: Iterable<string>,
  aliases: Iterable<string>,
): string | null {
  const list = Array.from(aliases);
  return findColumn(columns, list, list);
}

export function looksLikeTermTitle(value: unknown): boolean {
  return TERM_TITLE_RE.test(cleanText(value));
}

export function containsOnlineKeyword(...values: unknown[]): 0 | 1 {
  const parts: string[] = [];
  for (const v of values) {
    const cleaned = cleanText(v);
    if (cleaned) parts.push(cleaned);
  }
  const text = parts.join(" ").toLowerCase();
  return ONLINE_KEYWORDS.some((kw) => text.includes(kw.toLowerCase())) ? 1 : 0;
}
