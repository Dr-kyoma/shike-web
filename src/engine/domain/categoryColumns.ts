import { cleanText, compactText } from "./normalize";

export const COARSE_CATEGORY_TOKENS: ReadonlySet<string> = new Set([
  "选修课",
  "必修课",
  "任选课",
  "限选课",
  "选修",
  "必修",
  "任选",
  "限选",
]);

export const GENERIC_OFFERING_CATEGORIES: ReadonlySet<string> = new Set([
  "",
  "选修课",
  "必修课",
  "任选课",
  "限选课",
  "公共课",
  "公共课/任选课",
]);

const CAT_COL_EXACT_PRIORITY: readonly string[] = [
  "课程类别二",
  "课程类别2",
  "课程类别",
  "课程类别一",
  "课程类别1",
  "类别",
  "课程地位",
];

/**
 * Detect all category-related columns ordered with detailed (课程类别二)
 * before coarse (课程类别一).
 */
export function findCategoryColumns(
  columns: readonly string[],
  includeStatusOrOptions: boolean | { includeStatus?: boolean } = true,
): string[] {
  const includeStatus =
    typeof includeStatusOrOptions === "boolean"
      ? includeStatusOrOptions
      : (includeStatusOrOptions.includeStatus ?? true);
  const found: string[] = [];
  const exactTargets = includeStatus
    ? CAT_COL_EXACT_PRIORITY
    : CAT_COL_EXACT_PRIORITY.filter((x) => x !== "课程地位");

  for (const target of exactTargets) {
    for (const col of columns) {
      if (compactText(col) === target && !found.includes(col)) {
        found.push(col);
      }
    }
  }
  for (const col of columns) {
    if (found.includes(col)) continue;
    const cname = compactText(col);
    if (
      cname.includes("课程类别") ||
      cname.endsWith("类别") ||
      (includeStatus && cname.includes("课程地位"))
    ) {
      found.push(col);
    }
  }
  return found;
}

/**
 * Combine detailed (e.g. "2024专业教育课/学科开放课") + coarse ("选修课")
 * without duplicating suffixes.
 */
export function combineCategoryParts(values: readonly unknown[]): string {
  const cleaned: string[] = [];
  for (const raw of values) {
    const val = cleanText(raw);
    if (val && !cleaned.includes(val)) {
      cleaned.push(val);
    }
  }
  if (!cleaned.length) return "";
  if (cleaned.length === 1) return cleaned[0];

  const detailed: string[] = [];
  const coarse: string[] = [];
  for (const val of cleaned) {
    if (!val.includes("/") && COARSE_CATEGORY_TOKENS.has(val)) {
      coarse.push(val);
    } else {
      detailed.push(val);
    }
  }

  const parts: string[] = [];
  for (const val of detailed) {
    if (parts.some((existing) => val === existing || `/${existing}/`.includes(`/${val}`))) {
      continue;
    }
    parts.push(val);
  }

  let base = parts.join("/");
  const existingSegs = new Set(
    base
      ? base
          .split("/")
          .map((seg) => seg.trim())
          .filter(Boolean)
      : [],
  );
  for (const val of coarse) {
    if (existingSegs.has(val) || (base && base.endsWith(`/${val}`))) {
      continue;
    }
    parts.push(val);
    existingSegs.add(val);
    base = parts.join("/");
  }
  return base;
}

/**
 * Extract and combine all non-empty category column values from a spreadsheet record.
 */
export function extractCombinedCategory(
  rec: Record<string, unknown>,
  catCols: readonly string[],
): string {
  if (!catCols.length) return "";
  return combineCategoryParts(catCols.map((col) => rec[col] ?? ""));
}
