export function valueText(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

export function toNumber(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

export function formatCredits(value: unknown): string {
  const num = toNumber(value);
  const rounded = Math.round(num * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

export function safeLinkHref(value: unknown): string {
  const href = valueText(value).trim();
  if (/^(https?:|mailto:)/i.test(href)) return href;
  return "#";
}

export interface CourseLike {
  key?: string | null;
  manual_id?: string | null;
  offering_id?: number | string | null;
  course_code?: string | null;
  course_name?: string | null;
  credits?: number | string | null;
  category_norm?: string | null;
  category_raw?: string | null;
  category?: string | null;
  is_required?: number | boolean | null;
  has_time_info?: number | boolean | null;
  teacher?: string | null;
  time_raw?: string | null;
  location?: string | null;
}

export function courseKey(row: CourseLike | null | undefined): string {
  if (!row) return "";
  if (row.manual_id) return `manual:${valueText(row.manual_id)}`;
  if (row.offering_id !== null && row.offering_id !== undefined && valueText(row.offering_id) !== "") {
    return `offering:${valueText(row.offering_id)}`;
  }
  if (row.course_code) return `course:${row.course_code}`;
  return `name:${row.course_name || ""}|${row.teacher || ""}|${row.time_raw || ""}`;
}

export function selectedCreditKey(row: CourseLike | null | undefined): string {
  if (!row) return "";
  if (row.course_code) return `course:${row.course_code}`;
  return row.key || `name:${row.course_name || ""}|${row.teacher || ""}|${row.time_raw || ""}`;
}

export function courseCategory(row: CourseLike | null | undefined): string {
  if (!row) return "未分类";
  if (row.category_norm) return row.category_norm;
  if (Number(row.is_required) === 1) return "必修";
  return row.category_raw || row.category || "未分类";
}

export function hasUsableTime(row: CourseLike | null | undefined): boolean {
  if (!row) return false;
  if (Object.prototype.hasOwnProperty.call(row, "has_time_info") && row.has_time_info !== undefined && row.has_time_info !== null) {
    return Number(row.has_time_info) === 1;
  }
  const time = valueText(row.time_raw).trim();
  return Boolean(time && time.includes("[") && time.includes("]"));
}

export function computeUniqueCredits(rows: CourseLike[]): number {
  const byCourse = new Map<string, number>();
  for (const row of rows) {
    const key = selectedCreditKey(row);
    const credits = toNumber(row.credits);
    const existing = byCourse.get(key);
    if (existing === undefined || credits > existing) {
      byCourse.set(key, credits);
    }
  }
  let total = 0;
  for (const credits of byCourse.values()) {
    total += credits;
  }
  return Math.round(total * 100) / 100;
}

export function csvEscape(value: unknown): string {
  const text = valueText(value).replaceAll('"', '""');
  return `"${text}"`;
}
