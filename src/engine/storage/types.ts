import type {
  ImportStatusData,
  PublicCatalogBundle,
  PublicCatalogCourse,
  PublicCatalogOffering,
} from "@/api/types";
import { DEFAULT_TERM } from "@/engine/domain/constants";

export const STORAGE_SCHEMA_VERSION = 1;
export const USER_OFFERING_ID_BASE = 1_000_000;

export interface CompletedCourseStoreRow {
  id: number;
  term: string;
  course_code: string;
  course_name: string;
  credits: number | null;
  earned_credits: number | null;
  score: string;
  category_raw: string;
  is_manual: boolean;
}

export interface CompletedOverrideStoreRow {
  id: number;
  term: string;
  course_code: string;
  course_name: string;
  is_failed: boolean | null;
  score_override: string | null;
  credits_override: number | null;
  earned_credits_override: number | null;
  category_raw_override: string | null;
  updated_at: string;
}

export interface CurriculumPlanStoreRow {
  id: number;
  term: string;
  course_code: string;
  course_name: string;
  credits: number | null;
  category_raw: string;
  course_status: string;
  is_required: 0 | 1;
  exam_type: string;
  hours_total: string;
  hours_weekly: string;
}

export interface GraduationRequirementStoreRow {
  id: number;
  requirement_name: string;
  required_credits: number;
}

export interface GraduationAdjustmentStoreRow {
  id: number;
  requirement_name: string;
  category_norm: string | null;
  required_credits_override: number | null;
  completed_credits_delta: number;
  is_custom: 0 | 1;
  is_deleted: 0 | 1;
  updated_at: string;
}

export interface CommittedCourseStoreRow {
  id: number;
  term: string;
  course_key: string;
  offering_id: number | null;
  course_code: string;
  course_name: string;
  credits: number | null;
  category_raw: string;
  category_norm: string;
  teacher: string;
  class_name: string;
  time_raw: string;
  location: string;
  source: string;
  is_online: 0 | 1;
  is_required: 0 | 1;
  created_at: string;
  updated_at: string;
}

export interface ImportIssueStoreRow {
  id: number;
  file_key: string;
  sheet_name: string;
  row_index: number | null;
  issue_type: string;
  message: string;
  row_json: string;
}

export interface UserOfferingStoreRow extends PublicCatalogOffering {
  raw_json?: string;
}

export interface DeletedTermSourceKey {
  term: string;
  source: string;
}

export interface PersonalNextIds {
  completed_courses: number;
  completed_course_overrides: number;
  curriculum_plan: number;
  graduation_requirements: number;
  graduation_adjustments: number;
  committed_courses: number;
  import_issues: number;
}

export interface PersonalStoreState {
  schema_version: number;
  current_term: string;
  completed_courses: CompletedCourseStoreRow[];
  completed_course_overrides: CompletedOverrideStoreRow[];
  curriculum_plan: CurriculumPlanStoreRow[];
  graduation_requirements: GraduationRequirementStoreRow[];
  graduation_adjustments: GraduationAdjustmentStoreRow[];
  committed_courses: CommittedCourseStoreRow[];
  import_issues: ImportIssueStoreRow[];
  import_status: ImportStatusData | null;
  import_report: string;
  next_ids: PersonalNextIds;
  updated_at: string;
}

export interface PublicOverlayState {
  schema_version: number;
  next_offering_id: number;
  user_offerings: UserOfferingStoreRow[];
  deleted_term_sources: DeletedTermSourceKey[];
  user_courses: PublicCatalogCourse[];
  replace_base_catalog: boolean;
  updated_at: string;
}

export interface WebDbState {
  personal: PersonalStoreState;
  publicOverlay: PublicOverlayState;
  cachedCatalog: PublicCatalogBundle | null;
  updated_at: string;
}

function maxIdPlusOne(rows: ReadonlyArray<{ id?: number }>): number {
  let max = 0;
  for (const r of rows) {
    if (typeof r.id === "number" && Number.isFinite(r.id) && r.id > max) {
      max = Math.trunc(r.id);
    }
  }
  return max + 1;
}

export function createEmptyPersonalState(defaultTerm = DEFAULT_TERM): PersonalStoreState {
  const now = new Date().toISOString();
  return {
    schema_version: STORAGE_SCHEMA_VERSION,
    current_term: defaultTerm,
    completed_courses: [],
    completed_course_overrides: [],
    curriculum_plan: [],
    graduation_requirements: [],
    graduation_adjustments: [],
    committed_courses: [],
    import_issues: [],
    import_status: null,
    import_report: "",
    next_ids: {
      completed_courses: 1,
      completed_course_overrides: 1,
      curriculum_plan: 1,
      graduation_requirements: 1,
      graduation_adjustments: 1,
      committed_courses: 1,
      import_issues: 1,
    },
    updated_at: now,
  };
}

export function createEmptyPublicOverlay(): PublicOverlayState {
  return {
    schema_version: STORAGE_SCHEMA_VERSION,
    next_offering_id: USER_OFFERING_ID_BASE,
    user_offerings: [],
    deleted_term_sources: [],
    user_courses: [],
    replace_base_catalog: false,
    updated_at: new Date().toISOString(),
  };
}

export function createEmptyWebDbState(defaultTerm = DEFAULT_TERM): WebDbState {
  const now = new Date().toISOString();
  return {
    personal: createEmptyPersonalState(defaultTerm),
    publicOverlay: createEmptyPublicOverlay(),
    cachedCatalog: null,
    updated_at: now,
  };
}

export function ensurePersonalStateShape(
  raw: unknown,
  defaultTerm = DEFAULT_TERM,
): PersonalStoreState {
  const base = createEmptyPersonalState(defaultTerm);
  if (!raw || typeof raw !== "object") {
    return base;
  }
  const obj = raw as Partial<PersonalStoreState>;
  const completed = Array.isArray(obj.completed_courses) ? obj.completed_courses : [];
  const overrides = Array.isArray(obj.completed_course_overrides)
    ? obj.completed_course_overrides
    : [];
  const curriculum = Array.isArray(obj.curriculum_plan) ? obj.curriculum_plan : [];
  const gradReqs = Array.isArray(obj.graduation_requirements)
    ? obj.graduation_requirements
    : [];
  const gradAdjs = Array.isArray(obj.graduation_adjustments)
    ? obj.graduation_adjustments
    : [];
  const committed = Array.isArray(obj.committed_courses) ? obj.committed_courses : [];
  const issues = Array.isArray(obj.import_issues) ? obj.import_issues : [];
  const rawNext = obj.next_ids ?? base.next_ids;

  return {
    schema_version:
      typeof obj.schema_version === "number" ? obj.schema_version : STORAGE_SCHEMA_VERSION,
    current_term:
      typeof obj.current_term === "string" && obj.current_term.trim()
        ? obj.current_term.trim()
        : defaultTerm,
    completed_courses: completed,
    completed_course_overrides: overrides,
    curriculum_plan: curriculum,
    graduation_requirements: gradReqs,
    graduation_adjustments: gradAdjs,
    committed_courses: committed,
    import_issues: issues,
    import_status:
      obj.import_status && typeof obj.import_status === "object" ? obj.import_status : null,
    import_report: typeof obj.import_report === "string" ? obj.import_report : "",
    next_ids: {
      completed_courses: Math.max(
        rawNext.completed_courses ?? 1,
        maxIdPlusOne(completed),
      ),
      completed_course_overrides: Math.max(
        rawNext.completed_course_overrides ?? 1,
        maxIdPlusOne(overrides),
      ),
      curriculum_plan: Math.max(rawNext.curriculum_plan ?? 1, maxIdPlusOne(curriculum)),
      graduation_requirements: Math.max(
        rawNext.graduation_requirements ?? 1,
        maxIdPlusOne(gradReqs),
      ),
      graduation_adjustments: Math.max(
        rawNext.graduation_adjustments ?? 1,
        maxIdPlusOne(gradAdjs),
      ),
      committed_courses: Math.max(rawNext.committed_courses ?? 1, maxIdPlusOne(committed)),
      import_issues: Math.max(rawNext.import_issues ?? 1, maxIdPlusOne(issues)),
    },
    updated_at: typeof obj.updated_at === "string" ? obj.updated_at : base.updated_at,
  };
}

export function ensurePublicOverlayShape(raw: unknown): PublicOverlayState {
  const base = createEmptyPublicOverlay();
  if (!raw || typeof raw !== "object") {
    return base;
  }
  const obj = raw as Partial<PublicOverlayState>;
  const userOfferings = Array.isArray(obj.user_offerings) ? obj.user_offerings : [];
  const nextId = Math.max(
    typeof obj.next_offering_id === "number" ? obj.next_offering_id : USER_OFFERING_ID_BASE,
    USER_OFFERING_ID_BASE,
    maxIdPlusOne(userOfferings),
  );
  return {
    schema_version:
      typeof obj.schema_version === "number" ? obj.schema_version : STORAGE_SCHEMA_VERSION,
    next_offering_id: nextId,
    user_offerings: userOfferings,
    deleted_term_sources: Array.isArray(obj.deleted_term_sources)
      ? obj.deleted_term_sources
      : [],
    user_courses: Array.isArray(obj.user_courses) ? obj.user_courses : [],
    replace_base_catalog: Boolean(obj.replace_base_catalog),
    updated_at: typeof obj.updated_at === "string" ? obj.updated_at : base.updated_at,
  };
}
