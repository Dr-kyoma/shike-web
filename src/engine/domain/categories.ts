import {
  COARSE_CATEGORY_TOKENS,
  GENERIC_OFFERING_CATEGORIES,
  combineCategoryParts,
  extractCombinedCategory,
  findCategoryColumns,
} from "./categoryColumns";
import type { CourseMetaEntry, CourseMetaMap } from "./courseMeta";
import { cleanText, intOrNone, toNum } from "./normalize";

export {
  COARSE_CATEGORY_TOKENS,
  GENERIC_OFFERING_CATEGORIES,
  combineCategoryParts,
  extractCombinedCategory,
  findCategoryColumns,
};

const NAME_PREFIX_RE = /^\s*\[[^\]]+\]\s*/;
const PARENS_RE = /（[^）]*）|\([^)]*\)/g;
const NAME_PUNCT_RE = /[\s,，、。；;:：!！?？《》<>“”"'‘’·\-_/\\]+/g;
const CAT_PUNCT_RE = /[\s,，、。；;:：!！?？《》<>“”"'‘’·\-_/\\（）()]+/g;

export interface CategoryMappingRule {
  readonly keyword: string;
  readonly category_norm: string;
  readonly keyword_key: string;
  readonly norm_key: string;
}

const catKeyCache = new Map<string, string>();
const nameKeyCache = new Map<string, string>();
const MAX_CAT_CACHE = 4096;
const MAX_NAME_CACHE = 8192;

export function categoryMatchKey(text: unknown): string {
  const cleaned = cleanText(text);
  if (!cleaned) return "";
  const hit = catKeyCache.get(cleaned);
  if (hit !== undefined) return hit;
  const computed = cleaned.replace(CAT_PUNCT_RE, "").toLowerCase();
  if (catKeyCache.size >= MAX_CAT_CACHE) catKeyCache.clear();
  catKeyCache.set(cleaned, computed);
  return computed;
}

export function courseNameKey(name: unknown): string {
  const text = cleanText(name);
  if (!text) return "";
  const hit = nameKeyCache.get(text);
  if (hit !== undefined) return hit;
  const computed = text
    .replace(NAME_PREFIX_RE, "")
    .replace(PARENS_RE, "")
    .replace(NAME_PUNCT_RE, "")
    .toLowerCase();
  if (nameKeyCache.size >= MAX_NAME_CACHE) nameKeyCache.clear();
  nameKeyCache.set(text, computed);
  return computed;
}

export const COURSE_NAME_ALIASES: Readonly<Record<string, readonly string[]>> = {
  [courseNameKey("大学生安全教育")]: [courseNameKey("当代大学生国家安全教育")],
  [courseNameKey("军事训练")]: [courseNameKey("军事理论")],
};

export function candidateNameKeys(name: unknown): string[] {
  const key = courseNameKey(name);
  if (!key) return [];
  const aliases = COURSE_NAME_ALIASES[key];
  if (!aliases) return [key];
  const values = [key];
  for (const alias of aliases) {
    if (alias && !values.includes(alias)) values.push(alias);
  }
  return values;
}

export type CategoryRuleInput =
  | { keyword: string; category_norm: string }
  | readonly [string, string, ...unknown[]];

export function buildCategoryRules(rows: Iterable<CategoryRuleInput>): CategoryMappingRule[] {
  const rules: CategoryMappingRule[] = [];
  for (const row of rows) {
    const rawKw = Array.isArray(row) ? row[0] : (row as { keyword: string }).keyword;
    const rawNorm = Array.isArray(row)
      ? row[1]
      : (row as { category_norm: string }).category_norm;
    const kw = cleanText(rawKw);
    const norm = cleanText(rawNorm);
    if (kw && norm) {
      rules.push({
        keyword: kw,
        category_norm: norm,
        keyword_key: categoryMatchKey(kw),
        norm_key: categoryMatchKey(norm),
      });
    }
  }
  return rules;
}

export function mapCategory(text: unknown, rules: readonly CategoryMappingRule[]): string {
  const source = cleanText(text);
  if (!source) return "";
  const sourceKey = categoryMatchKey(source);
  for (const rule of rules) {
    if (source.includes(rule.category_norm)) return rule.category_norm;
    if (source.includes(rule.keyword)) return rule.category_norm;
    if (rule.keyword_key && sourceKey.includes(rule.keyword_key)) return rule.category_norm;
    if (rule.norm_key && sourceKey.includes(rule.norm_key)) return rule.category_norm;
  }
  return "";
}

export function requirementCategory(
  requirementName: string,
  rules: readonly CategoryMappingRule[],
): string {
  return mapCategory(requirementName, rules) || cleanText(requirementName);
}

export interface CourseLookupLike {
  course_code?: unknown;
  course_name?: unknown;
  category_norm?: unknown;
  category_raw?: unknown;
  category?: unknown;
  is_required?: unknown;
  manual_id?: unknown;
  offering_id?: unknown;
  teacher?: unknown;
  time_raw?: unknown;
}

export interface ResolveGraduationCategoryOptions {
  offeringCategoryRaw?: string;
  offeringCategoryNorm?: string;
}

export function metaForCourse(
  meta: CourseMetaMap,
  row: CourseLookupLike,
): CourseMetaEntry | null {
  const code = cleanText(row.course_code);
  const codeItem = code ? meta.get(code) ?? null : null;
  if (codeItem && codeItem.has_curriculum) return codeItem;
  let fallback = codeItem;
  for (const nKey of candidateNameKeys(row.course_name)) {
    const item = meta.get(`name:${nKey}`);
    if (item !== undefined) {
      if (item.has_curriculum) return item;
      if (fallback === null) fallback = item;
    }
  }
  return fallback;
}

export function resolveCategory(
  row: CourseLookupLike,
  meta: CourseMetaMap,
  rules: readonly CategoryMappingRule[],
): [string, string] {
  const item = metaForCourse(meta, row);
  if (item && item.has_curriculum) {
    const raw = cleanText(item.curriculum_raw);
    return [cleanText(item.curriculum_norm) || mapCategory(raw, rules) || raw, raw];
  }
  if (item) {
    if (item.course_norm) return [cleanText(item.course_norm), cleanText(item.course_raw)];
    if (item.completed_norm) return [cleanText(item.completed_norm), cleanText(item.completed_raw)];
    if (item.gen_ed_norm) return [cleanText(item.gen_ed_norm), cleanText(item.gen_ed_raw)];
    if (item.offering_norm) return [cleanText(item.offering_norm), cleanText(item.offering_raw)];
    const raw = cleanText(item.course_raw || item.completed_raw || item.offering_raw);
    if (raw) return [mapCategory(raw, rules) || raw, raw];
  }

  const norm = cleanText(row.category_norm);
  const raw = cleanText(row.category_raw) || cleanText(row.category);
  if (norm) return [norm, raw];
  return [mapCategory(raw, rules), raw];
}

/**
 * Strict curriculum_plan priority; outside curriculum, prefer the offering/row's own category.
 */
export function resolveGraduationCategory(
  row: CourseLookupLike,
  meta: CourseMetaMap,
  rules: readonly CategoryMappingRule[],
  options: ResolveGraduationCategoryOptions = {},
): [string, string] {
  const item = metaForCourse(meta, row);
  if (item && item.has_curriculum) {
    const raw = cleanText(item.curriculum_raw);
    return [cleanText(item.curriculum_norm) || mapCategory(raw, rules) || raw, raw];
  }

  const ownRaw =
    cleanText(row.category_raw) ||
    cleanText(row.category) ||
    cleanText(options.offeringCategoryRaw);
  const ownNorm = cleanText(row.category_norm) || cleanText(options.offeringCategoryNorm);
  const mappedRaw = mapCategory(ownRaw, rules);
  if (mappedRaw) return [mappedRaw, ownRaw];
  if (ownNorm && !GENERIC_OFFERING_CATEGORIES.has(ownNorm)) {
    const mappedNorm = mapCategory(ownNorm, rules);
    return [mappedNorm || ownNorm, ownRaw || ownNorm];
  }
  if (ownRaw && ownRaw.includes("必修")) return ["必修", ownRaw];

  if (item) {
    if (item.completed_norm) return [cleanText(item.completed_norm), cleanText(item.completed_raw)];
    if (item.gen_ed_norm) return [cleanText(item.gen_ed_norm), cleanText(item.gen_ed_raw)];
    if (item.course_norm) return [cleanText(item.course_norm), cleanText(item.course_raw)];
    if (item.offering_norm) return [cleanText(item.offering_norm), cleanText(item.offering_raw)];
    const raw = cleanText(item.course_raw || item.completed_raw || item.offering_raw);
    if (raw) return [mapCategory(raw, rules) || raw, raw];
  }

  return [mapCategory(ownRaw, rules) || ownRaw, ownRaw];
}

export function isRequiredInCurriculum(
  row: CourseLookupLike,
  meta: CourseMetaMap,
): boolean {
  const item = metaForCourse(meta, row);
  return item !== null ? Boolean(item.is_required) : toNum(row.is_required) === 1;
}

export function courseIdentity(row: CourseLookupLike): string {
  const code = cleanText(row.course_code);
  return code ? `code:${code}` : `name:${cleanText(row.course_name)}`;
}

export function resolvedCourseIdentity(
  row: CourseLookupLike,
  meta: CourseMetaMap,
): string {
  const item = metaForCourse(meta, row);
  if (item) {
    const nKey = courseNameKey(item.course_name || row.course_name);
    if (nKey) return `name:${nKey}`;
  }
  const nKey = courseNameKey(row.course_name);
  return nKey ? `name:${nKey}` : courseIdentity(row);
}

export function selectionKey(row: CourseLookupLike): string {
  const manualId = cleanText(row.manual_id);
  if (manualId) return `manual:${manualId}`;
  const offeringId = intOrNone(row.offering_id);
  if (offeringId !== null) return `offering:${offeringId}`;
  const code = cleanText(row.course_code);
  if (code) return `course:${code}`;
  return `name:${cleanText(row.course_name)}|${cleanText(row.teacher)}|${cleanText(row.time_raw)}`;
}

export function courseTitle(row: CourseLookupLike): string {
  const code = cleanText(row.course_code);
  const name = cleanText(row.course_name) || "未命名课程";
  return `${code} ${name}`.trim();
}
