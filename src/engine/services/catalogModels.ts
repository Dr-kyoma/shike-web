import type {
  CommittedCourseItem,
  CommittedTermSummary,
  CompactTimeSlot,
  CourseSearchRow,
  FilterOptionsData,
  PublicCatalogCourse,
  PublicCatalogOffering,
  RowConflictInfo,
  SearchResultStats,
  SnapshotCurriculumPlanItem,
  SnapshotGraduationAdjustment,
  SnapshotGraduationRequirement,
} from "@/api/types";
import type {
  CategoryMappingRule,
  CourseMetaMap,
  ResolvedCompletedEntry,
  SlotMask,
} from "../domain";

export interface CatalogRow {
  readonly row_id: number;
  readonly key: string;
  readonly course_key: string;
  readonly course_code: string;
  readonly course_name: string;
  readonly credits: number | null;
  readonly category_norm: string;
  readonly category_raw: string;
  readonly curriculum_category_norm: string;
  readonly category_norms_all: string;
  readonly all_categories: readonly string[];
  readonly exam_type: string;
  readonly term: string;
  readonly curriculum_term: string;
  readonly offering_term: string;
  readonly completed_term: string;
  readonly source: string;
  readonly is_completed: 0 | 1;
  readonly has_failed: 0 | 1;
  readonly is_in_curriculum: 0 | 1;
  readonly is_required: 0 | 1;
  readonly is_offered_this_term: 0 | 1;
  readonly is_online: 0 | 1;
  readonly has_time_info: 0 | 1;
  readonly teacher: string;
  readonly class_name: string;
  readonly admin_class: string;
  readonly time_raw: string;
  readonly location: string;
  readonly offering_id: number | null;
  readonly time_parse_status: string;
  readonly primary_weekday: number;
  readonly primary_start_period: number;
  readonly slots: readonly SlotMask[];
  readonly compact_slots: CompactTimeSlot[];
  readonly search_text: string;
  readonly code_l: string;
  readonly name_l: string;
  readonly cat_norm_l: string;
  readonly cat_norms_all_l: readonly string[];
  readonly cat_raw_l: string;
  readonly source_l: string;
  readonly term_l: string;
  readonly cur_term_l: string;
  readonly off_term_l: string;
  readonly comp_term_l: string;
  readonly teacher_l: string;
  readonly class_name_l: string;
  readonly admin_class_l: string;
  readonly location_l: string;
  readonly distinct_key: string;
  readonly title: string;
}

export interface CatalogSnapshot {
  readonly db_path: string;
  readonly catalog_hash: string;
  readonly current_term: string;
  readonly built_at: string;
  readonly rebuild_ms: number;
  readonly catalog_ready: boolean;
  readonly rows: readonly CatalogRow[];
  readonly distinct_courses: number;
  readonly offerings_indexed: number;
  readonly by_offering_id: ReadonlyMap<number, CatalogRow>;
  readonly by_selection_key: ReadonlyMap<string, CatalogRow>;
  readonly by_course_code: ReadonlyMap<string, CatalogRow[]>;
  readonly filter_options: FilterOptionsData;
  readonly unfiltered_stats: SearchResultStats;
  readonly category_rules: readonly CategoryMappingRule[];
  readonly course_meta: CourseMetaMap;
  readonly courses: readonly PublicCatalogCourse[];
  readonly offerings: readonly PublicCatalogOffering[];
  readonly curriculum_plan: readonly SnapshotCurriculumPlanItem[];
  readonly graduation_requirements: readonly SnapshotGraduationRequirement[];
  readonly graduation_adjustments: readonly SnapshotGraduationAdjustment[];
  readonly completed_courses: readonly ResolvedCompletedEntry[];
  readonly committed_courses: readonly CommittedCourseItem[];
  readonly committed_terms_by_code: ReadonlyMap<string, string[]>;
  readonly committed_terms_by_name: ReadonlyMap<string, string[]>;
  readonly committed_terms_summary: readonly CommittedTermSummary[];
  readonly missing_tables: readonly string[];
  readonly missing_fields: Readonly<Record<string, string[]>>;
  readonly schema_warnings: readonly string[];
}

export function catalogRowToResponseDict(
  row: CatalogRow,
  conflict: RowConflictInfo | null = null,
  isCommittedActive: 0 | 1 = 0,
  committedTerms = "",
): CourseSearchRow {
  return {
    course_code: row.course_code,
    course_name: row.course_name,
    credits: row.credits,
    category_norm: row.category_norm,
    category_raw: row.category_raw,
    curriculum_category_norm: row.curriculum_category_norm,
    all_categories: [...row.all_categories],
    exam_type: row.exam_type,
    term: row.term,
    curriculum_term: row.curriculum_term,
    offering_term: row.offering_term,
    completed_term: row.completed_term,
    source: row.source,
    is_completed: row.is_completed,
    has_failed: row.has_failed,
    is_in_curriculum: row.is_in_curriculum,
    is_required: row.is_required,
    is_offered_this_term: row.is_offered_this_term,
    is_online: row.is_online,
    has_time_info: row.has_time_info,
    teacher: row.teacher,
    class_name: row.class_name,
    admin_class: row.admin_class,
    time_raw: row.time_raw,
    location: row.location,
    offering_id: row.offering_id,
    key: row.key,
    slots: row.compact_slots,
    conflict,
    is_committed_active: isCommittedActive,
    committed_terms: committedTerms,
  };
}

export function computeDistinctStats(
  rows: readonly CatalogRow[],
  options?: {
    conflict_rows?: number;
    conflict_free_rows?: number;
    hidden_conflict_rows?: number;
  },
): SearchResultStats {
  const flagsByCourse = new Map<string, number>();

  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    const dk = r.distinct_key;
    const bit =
      (r.is_completed ? 1 : 0) |
      (r.has_failed ? 2 : 0) |
      (r.is_in_curriculum ? 4 : 0) |
      (r.is_offered_this_term ? 8 : 0) |
      (r.is_required ? 16 : 0) |
      (r.is_online ? 32 : 0) |
      (r.has_time_info ? 64 : 128);
    const prev = flagsByCourse.get(dk);
    if (prev === undefined) {
      flagsByCourse.set(dk, bit);
    } else if ((prev & bit) !== bit) {
      flagsByCourse.set(dk, prev | bit);
    }
  }

  let comp = 0;
  let fail = 0;
  let cur = 0;
  let off = 0;
  let req = 0;
  let onl = 0;
  let wt = 0;
  let wot = 0;
  for (const mask of flagsByCourse.values()) {
    if (mask & 1) comp += 1;
    if (mask & 2) fail += 1;
    if (mask & 4) cur += 1;
    if (mask & 8) off += 1;
    if (mask & 16) req += 1;
    if (mask & 32) onl += 1;
    if (mask & 64) wt += 1;
    if (mask & 128) wot += 1;
  }

  return {
    result_courses: flagsByCourse.size,
    completed_courses: comp,
    failed_courses: fail,
    curriculum_courses: cur,
    offered_courses: off,
    required_courses: req,
    online_courses: onl,
    with_time_courses: wt,
    without_time_courses: wot,
    total_rows: rows.length,
    conflict_rows: options?.conflict_rows ?? 0,
    conflict_free_rows: options?.conflict_free_rows ?? 0,
    hidden_conflict_rows: options?.hidden_conflict_rows ?? 0,
  };
}

function addNonEmpty(target: Set<string>, value: string | null | undefined): void {
  if (!value) return;
  const trimmed = value.trim();
  if (trimmed) target.add(trimmed);
}

function sortedStrings(values: Set<string>): string[] {
  return Array.from(values).sort();
}

export interface BuildFilterOptionsInput {
  courses: readonly PublicCatalogCourse[];
  completedCourses: readonly { term: string; credits: number | null; category_raw: string }[];
  curriculumPlan: readonly SnapshotCurriculumPlanItem[];
  offerings: readonly PublicCatalogOffering[];
  rows: readonly CatalogRow[];
  categoryRules: readonly CategoryMappingRule[];
  dbPath: string;
  currentTerm: string;
  schemaWarnings: readonly string[];
}

export function buildFilterOptions(input: BuildFilterOptionsInput): FilterOptionsData {
  const {
    courses,
    completedCourses,
    curriculumPlan,
    offerings,
    rows,
    categoryRules,
    dbPath,
    currentTerm,
    schemaWarnings,
  } = input;

  const catNormSet = new Set<string>();
  const mappedBuckets = new Set<string>(["必修"]);
  for (const rule of categoryRules) {
    if (rule.category_norm) mappedBuckets.add(rule.category_norm);
  }
  const catRawSet = new Set<string>();
  const sourceSet = new Set<string>();
  const termSet = new Set<string>();
  const curTermSet = new Set<string>();
  const offTermSet = new Set<string>();
  const compTermSet = new Set<string>();
  const teacherSet = new Set<string>();
  const classNameSet = new Set<string>();
  const adminClassSet = new Set<string>();

  let minCredit = Number.POSITIVE_INFINITY;
  let maxCredit = Number.NEGATIVE_INFINITY;
  const trackCredit = (cr: number | null | undefined): void => {
    if (cr !== null && cr !== undefined && Number.isFinite(cr)) {
      if (cr < minCredit) minCredit = cr;
      if (cr > maxCredit) maxCredit = cr;
    }
  };

  for (const c of courses) {
    addNonEmpty(catNormSet, c.category_norm);
    addNonEmpty(catRawSet, c.category_raw);
    addNonEmpty(sourceSet, c.source);
    trackCredit(c.credits);
  }
  catNormSet.add("必修");

  for (const c of completedCourses) {
    addNonEmpty(catRawSet, c.category_raw);
    addNonEmpty(termSet, c.term);
    addNonEmpty(compTermSet, c.term);
    trackCredit(c.credits);
  }

  for (const c of curriculumPlan) {
    addNonEmpty(catRawSet, c.category_raw);
    addNonEmpty(termSet, c.term);
    addNonEmpty(curTermSet, c.term);
    trackCredit(c.credits);
  }

  for (const o of offerings) {
    addNonEmpty(catRawSet, o.category_raw);
    addNonEmpty(sourceSet, o.source);
    addNonEmpty(termSet, o.term);
    addNonEmpty(offTermSet, o.term);
    addNonEmpty(teacherSet, o.teacher);
    addNonEmpty(classNameSet, o.class_name);
    trackCredit(o.credits);
  }

  for (const r of rows) {
    addNonEmpty(adminClassSet, r.admin_class);
    for (let j = 0; j < r.all_categories.length; j += 1) {
      const tok = r.all_categories[j];
      if (mappedBuckets.has(tok)) {
        catNormSet.add(tok);
      }
    }
  }

  const creditMin = Number.isFinite(minCredit) ? minCredit : 0.0;
  const creditMax = Number.isFinite(maxCredit) ? maxCredit : 10.0;

  return {
    db_path: dbPath,
    current_term: currentTerm,
    category_norm: sortedStrings(catNormSet),
    category_raw: sortedStrings(catRawSet),
    source: sortedStrings(sourceSet),
    term: sortedStrings(termSet),
    curriculum_term: sortedStrings(curTermSet),
    offering_term: sortedStrings(offTermSet),
    completed_term: sortedStrings(compTermSet),
    teacher: sortedStrings(teacherSet),
    class_name: sortedStrings(classNameSet),
    admin_class: sortedStrings(adminClassSet),
    credit_min: creditMin,
    credit_max: creditMax,
    warnings: [...schemaWarnings],
  };
}

export function emptySnapshot(
  dbPath: string,
  currentTerm: string,
  warning = "",
): CatalogSnapshot {
  const warnings = warning ? [warning] : [];
  return {
    db_path: dbPath,
    catalog_hash: "",
    current_term: currentTerm,
    built_at: "",
    rebuild_ms: 0,
    catalog_ready: false,
    rows: [],
    distinct_courses: 0,
    offerings_indexed: 0,
    by_offering_id: new Map(),
    by_selection_key: new Map(),
    by_course_code: new Map(),
    filter_options: {
      db_path: dbPath,
      current_term: currentTerm,
      category_norm: ["必修"],
      category_raw: [],
      source: [],
      term: [],
      curriculum_term: [],
      offering_term: [],
      completed_term: [],
      teacher: [],
      class_name: [],
      admin_class: [],
      credit_min: 0.0,
      credit_max: 10.0,
      warnings,
    },
    unfiltered_stats: computeDistinctStats([]),
    category_rules: [],
    course_meta: new Map(),
    courses: [],
    offerings: [],
    curriculum_plan: [],
    graduation_requirements: [],
    graduation_adjustments: [],
    completed_courses: [],
    committed_courses: [],
    committed_terms_by_code: new Map(),
    committed_terms_by_name: new Map(),
    committed_terms_summary: [],
    missing_tables: [],
    missing_fields: {},
    schema_warnings: warnings,
  };
}
