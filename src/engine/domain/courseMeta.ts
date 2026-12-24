import { type CategoryMappingRule, courseNameKey, mapCategory } from "./categories";
import {
  type CompletedEntryInput,
  type CompletedOverrideInput,
  completedOverrideKey,
  resolveCompletedEntry,
} from "./completedRules";
import { cleanText, toNum } from "./normalize";

const DIGIT_CODE_FULL_RE = /^\d{6,}$/;
const DIGIT_CODE_GLOBAL_RE = /\d{6,}/g;

export interface CourseMetaEntry {
  has_curriculum: boolean;
  has_completed: boolean;
  has_failed: boolean;
  curriculum_norm: string;
  curriculum_raw: string;
  course_norm: string;
  course_raw: string;
  completed_norm: string;
  completed_raw: string;
  completed_terms: string;
  gen_ed_norm: string;
  gen_ed_raw: string;
  offering_norm: string;
  offering_raw: string;
  course_name: string;
  credits: number;
  is_required: boolean;
}

export type CourseMetaMap = Map<string, CourseMetaEntry>;

export interface CurriculumPlanMetaInput {
  course_code?: unknown;
  course_name?: unknown;
  credits?: unknown;
  category_raw?: unknown;
  is_required?: unknown;
}

export interface CourseTableMetaInput {
  course_code?: unknown;
  course_name?: unknown;
  credits?: unknown;
  category_norm?: unknown;
  category_raw?: unknown;
}

export interface OfferingMetaInput {
  course_code?: unknown;
  course_name?: unknown;
  credits?: unknown;
  category_raw?: unknown;
  source?: unknown;
  alias_codes?: readonly string[];
  raw_json?: string | null;
}

export interface BuildCourseMetaInput {
  curriculumPlan?: readonly CurriculumPlanMetaInput[];
  completedCourses?: readonly CompletedEntryInput[];
  completedOverrides?: readonly CompletedOverrideInput[];
  courses?: readonly CourseTableMetaInput[];
  offerings?: readonly OfferingMetaInput[];
  rules: readonly CategoryMappingRule[];
}

function emptyCourseMeta(): CourseMetaEntry {
  return {
    has_curriculum: false,
    has_completed: false,
    has_failed: false,
    curriculum_norm: "",
    curriculum_raw: "",
    course_norm: "",
    course_raw: "",
    completed_norm: "",
    completed_raw: "",
    completed_terms: "",
    gen_ed_norm: "",
    gen_ed_raw: "",
    offering_norm: "",
    offering_raw: "",
    course_name: "",
    credits: 0.0,
    is_required: false,
  };
}

export function buildCourseMeta(input: BuildCourseMetaInput): CourseMetaMap {
  const {
    curriculumPlan = [],
    completedCourses = [],
    completedOverrides = [],
    courses = [],
    offerings = [],
    rules,
  } = input;

  const meta: CourseMetaMap = new Map();
  const catCache = new Map<string, string>();

  const fastMap = (raw: string): string => {
    if (!raw) return "";
    const hit = catCache.get(raw);
    if (hit !== undefined) return hit;
    const mapped = mapCategory(raw, rules);
    catCache.set(raw, mapped);
    return mapped;
  };

  const ensureCourse = (code: unknown, name: unknown = ""): CourseMetaEntry => {
    const codeText = cleanText(code);
    const nKey = courseNameKey(name);
    let item = codeText ? meta.get(codeText) : undefined;
    if (item === undefined && nKey) item = meta.get(`name:${nKey}`);
    if (item === undefined) item = emptyCourseMeta();
    if (codeText) meta.set(codeText, item);
    if (nKey && !meta.has(`name:${nKey}`)) meta.set(`name:${nKey}`, item);
    return item;
  };

  // 1. Curriculum plan (highest precedence)
  for (const row of curriculumPlan) {
    const code = cleanText(row.course_code);
    if (!code) continue;
    const item = ensureCourse(code, row.course_name);
    item.has_curriculum = true;
    if (!item.course_name) item.course_name = cleanText(row.course_name);
    if (!item.credits) item.credits = toNum(row.credits);
    const raw = cleanText(row.category_raw);
    if (raw && !item.curriculum_raw) item.curriculum_raw = raw;
    const mapped = fastMap(raw);
    if (mapped && !item.curriculum_norm) item.curriculum_norm = mapped;
    item.is_required = item.is_required || toNum(row.is_required) === 1;
  }

  // 2. Completed courses + persistent overrides
  const overridesMap = new Map<string, CompletedOverrideInput>();
  for (const ov of completedOverrides) {
    overridesMap.set(completedOverrideKey(ov.term, ov.course_code, ov.course_name), ov);
  }
  for (const row of completedCourses) {
    if (!cleanText(row.course_code) && !cleanText(row.course_name)) continue;
    const ov = overridesMap.get(completedOverrideKey(row.term, row.course_code, row.course_name));
    const res = resolveCompletedEntry(row, ov);
    const item = ensureCourse(res.course_code, res.course_name);
    if (!item.course_name) item.course_name = res.course_name;
    if (!item.credits && res.credits) item.credits = res.credits;
    const raw = res.category_raw;
    if (raw && (res.has_category_override || !item.completed_raw)) item.completed_raw = raw;
    const mapped = fastMap(raw);
    if (mapped && (res.has_category_override || !item.completed_norm)) item.completed_norm = mapped;
    if (res.is_failed) {
      item.has_failed = true;
    } else {
      item.has_completed = true;
      const term = res.term;
      if (term) {
        const terms = cleanText(item.completed_terms).split("|").filter(Boolean);
        if (!terms.includes(term)) {
          terms.push(term);
          item.completed_terms = terms.join("|");
        }
      }
    }
  }

  // 3. Courses table
  for (const row of courses) {
    const code = cleanText(row.course_code);
    if (!code) continue;
    const item = ensureCourse(code, row.course_name);
    if (!item.course_name) item.course_name = cleanText(row.course_name);
    if (!item.credits) item.credits = toNum(row.credits);
    const raw = cleanText(row.category_raw);
    const norm = cleanText(row.category_norm) || fastMap(raw);
    if (norm && !item.course_norm) item.course_norm = norm;
    if (raw && !item.course_raw) item.course_raw = raw;
  }

  // Build O(1) old-to-new code alias rank index
  const digitRanks = new Map<string, [number, CourseMetaEntry]>();
  const otherItems: Array<[number, string, CourseMetaEntry]> = [];
  let rank = 0;
  for (const [code, item] of meta.entries()) {
    if (code.startsWith("name:")) continue;
    const hasData =
      item.has_curriculum ||
      item.has_completed ||
      Boolean(item.curriculum_norm || item.curriculum_raw) ||
      Boolean(item.course_norm || item.course_raw) ||
      Boolean(item.completed_norm || item.completed_raw);
    if (!hasData) continue;
    if (DIGIT_CODE_FULL_RE.test(code)) {
      digitRanks.set(code, [rank, item]);
    } else {
      otherItems.push([rank, code, item]);
    }
    rank += 1;
  }

  // 4. Offerings + O(1) alias_codes linking + general_education tracking
  const aliasChecked = new Set<string>();
  for (const row of offerings) {
    const code = cleanText(row.course_code);
    if (!code) continue;
    const current = meta.get(code);
    let item: CourseMetaEntry | null = current && current.has_curriculum ? current : null;

    const aliasCodes = row.alias_codes;
    const rawJsonStr = row.raw_json ?? "";
    const hasAliasSource =
      (Array.isArray(aliasCodes) && aliasCodes.length > 0) || Boolean(rawJsonStr);

    if (item === null && hasAliasSource && !aliasChecked.has(code)) {
      aliasChecked.add(code);
      let bestRank = rank + 1;
      let bestItem: CourseMetaEntry | null = null;

      if (Array.isArray(aliasCodes)) {
        for (const token of aliasCodes) {
          if (token && token !== code) {
            const found = digitRanks.get(token);
            if (found && found[0] < bestRank) {
              bestRank = found[0];
              bestItem = found[1];
            }
          }
        }
      }
      if (rawJsonStr) {
        for (const match of rawJsonStr.matchAll(DIGIT_CODE_GLOBAL_RE)) {
          const token = match[0];
          if (token !== code) {
            const found = digitRanks.get(token);
            if (found && found[0] < bestRank) {
              bestRank = found[0];
              bestItem = found[1];
            }
          }
        }
        for (const [oRank, oldCode, oItem] of otherItems) {
          if (oRank >= bestRank) break;
          if (oldCode !== code && rawJsonStr.includes(oldCode)) {
            bestRank = oRank;
            bestItem = oItem;
            break;
          }
        }
      }

      if (bestItem !== null) {
        meta.set(code, bestItem);
        const nKey = courseNameKey(row.course_name);
        if (nKey && !meta.has(`name:${nKey}`)) meta.set(`name:${nKey}`, bestItem);
        item = bestItem;
      }
    }

    if (item === null) item = ensureCourse(code, row.course_name);
    if (!item.course_name) item.course_name = cleanText(row.course_name);
    if (!item.credits) item.credits = toNum(row.credits);
    const raw = cleanText(row.category_raw);
    const mapped = fastMap(raw);
    if (cleanText(row.source) === "general_education") {
      if (mapped && !item.gen_ed_norm) item.gen_ed_norm = mapped;
      if (raw && !item.gen_ed_raw) item.gen_ed_raw = raw;
    }
    if (mapped && !item.offering_norm) item.offering_norm = mapped;
    if (raw && !item.offering_raw) item.offering_raw = raw;
  }

  return meta;
}
