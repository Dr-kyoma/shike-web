// ============================================================================
// Course Planner v2 Strict API Contract Types (synced with docs/API_CONTRACT.md)
// ============================================================================

export interface ApiErrorEnvelope {
  ok: false;
  error: string;
  code: string;
  detail?: Record<string, unknown> | null;
  data?: Record<string, unknown> | null;
  status?: ImportStatusData | null;
}

export interface CompactTimeSlot {
  weekday: number; // 1..7 (Monday=1 .. Sunday=7)
  periods_mask: number;
  weeks_mask: number;
  start_period: number;
  end_period: number;
  week_start: number;
  week_end: number;
  week_unknown: boolean;
}

export interface ConflictRecord {
  course_a: string;
  course_b: string;
  course_a_key: string;
  course_b_key: string;
  weekday: number;
  weekday_name: string;
  periods: number[];
  weeks: number[];
  period_label: string;
  week_label: string;
  conflict_time: string;
}

export type ConflictStatusKind =
  | "ok"
  | "conflict"
  | "already_selected"
  | "online"
  | "unknown_time";

export interface RowConflictInfo {
  has_conflict: boolean;
  status: ConflictStatusKind;
  conflict_with: string[];
  conflict_time: string;
  message: string;
  conflicts?: ConflictRecord[];
}

export interface CourseSearchRow {
  course_code: string;
  course_name: string;
  credits: number | null;
  category_norm: string;
  category_raw: string;
  exam_type: string;
  term: string;
  curriculum_term: string;
  offering_term: string;
  completed_term: string;
  source: string;
  is_completed: 0 | 1;
  is_in_curriculum: 0 | 1;
  is_required: 0 | 1;
  is_offered_this_term: 0 | 1;
  is_online: 0 | 1;
  has_time_info: 0 | 1;
  teacher: string;
  class_name: string;
  admin_class: string;
  time_raw: string;
  location: string;
  offering_id: number | null;

  // v2 additive fields
  has_failed: 0 | 1;
  key: string;
  slots: CompactTimeSlot[];
  conflict: RowConflictInfo | null;

  // v2.2 cross-term committed active badge fields
  is_committed_active: 0 | 1;
  committed_terms: string;

  // v2.3 per-offering category preservation & dual-affiliation fields
  curriculum_category_norm?: string;
  all_categories?: string[];
}

export interface CourseSelectionInput {
  key?: string;
  offering_id?: number | null;
  course_code?: string;
  course_name?: string;
  credits?: number | null;
  category_norm?: string;
  category_raw?: string;
  category?: string;
  exam_type?: string;
  term?: string;
  curriculum_term?: string;
  offering_term?: string;
  completed_term?: string;
  teacher?: string;
  class_name?: string;
  admin_class?: string;
  time_raw?: string;
  location?: string;
  is_completed?: number;
  has_failed?: number;
  is_in_curriculum?: number;
  is_required?: number;
  is_offered_this_term?: number;
  is_online?: number;
  has_time_info?: number;
  source?: string;
  actual_selected?: number;
  manual_course?: number;
  manual_id?: string;
  slots?: CompactTimeSlot[];
}

export interface SelectedCourseItem {
  key: string;
  offering_id: number | null;
  course_code: string;
  course_name: string;
  credits: number | null;
  category_norm: string;
  category_raw: string;
  category: string;
  exam_type: string;
  term: string;
  curriculum_term: string;
  offering_term: string;
  completed_term: string;
  source: string;
  is_completed: 0 | 1;
  has_failed?: 0 | 1;
  is_in_curriculum: 0 | 1;
  is_required: 0 | 1;
  is_offered_this_term: 0 | 1;
  is_online: 0 | 1;
  has_time_info: 0 | 1;
  teacher: string;
  class_name: string;
  admin_class: string;
  time_raw: string;
  location: string;
  actual_selected: 0 | 1;
  manual_course: 0 | 1;
  manual_id: string;
  slots?: CompactTimeSlot[];
}

// --- System, Health, Terms & Notice ---

export interface HealthResponse {
  ok: boolean;
  db_exists: boolean;
  db_path: string;
  current_term: string;
  missing_tables: string[];
  missing_fields: Record<string, string[]>;
  warnings: string[];
  catalog_ready: boolean;
  catalog_rows: number;
  catalog_built_at: string;
  version: string;
}

export interface DatabaseStatsData {
  db_path: string;
  db_size_bytes: number;
  current_term: string;
  tables: {
    courses: number;
    completed_courses: number;
    curriculum_plan: number;
    offerings: number;
    offering_times: number;
    graduation_requirements: number;
    import_issues: number;
  };
  current_term_offerings: number;
  current_term_online_offerings: number;
  current_term_offline_offerings: number;
  required_but_not_offered: number;
  catalog_rows: number;
  warning?: string;
}

export interface StatsResponse {
  ok: true;
  data: DatabaseStatsData;
}

export interface TermSourceSummary {
  term: string;
  pre_schedule_count: number;
  general_education_count: number;
  total_offerings: number;
  online_offerings: number;
  sources: ("pre_schedule" | "general_education")[];
}

export interface TermsResponse {
  ok: true;
  terms: string[];
  current_term: string;
  term_details: TermSourceSummary[];
}

export interface CurrentTermResponse {
  ok: true;
  current_term: string;
  terms: string[];
  term_details: TermSourceSummary[];
  rebuild_ms?: number;
}

export interface NoticeLinkParagraph {
  text: string;
  link?: { label: string; href: string };
  suffix?: string;
}

export interface NoticeSection {
  title: string;
  class_name?: string;
  paragraphs?: (string | NoticeLinkParagraph)[];
  items?: string[];
  after_items?: string[];
}

export interface NoticeData {
  title: string;
  subtitle: string;
  sections: NoticeSection[];
}

export interface NoticeResponse {
  ok: true;
  path: string;
  data: NoticeData;
}

// --- Search & Course Detail ---

export interface FilterOptionsData {
  db_path: string;
  current_term: string;
  category_norm: string[];
  category_raw: string[];
  source: string[];
  term: string[];
  curriculum_term: string[];
  offering_term: string[];
  completed_term: string[];
  teacher: string[];
  class_name: string[];
  admin_class: string[];
  credit_min: number;
  credit_max: number;
  warnings: string[];
}

export interface FilterOptionsResponse {
  ok: true;
  data: FilterOptionsData;
  query_ms: number;
}

export type SearchSortBy =
  | "default"
  | "course_code"
  | "course_name"
  | "credits"
  | "teacher"
  | "time"
  | "category_norm";

export interface SearchRequestBody {
  course_code?: string;
  course_name?: string;
  any_keyword?: string;
  category_norm?: string[];
  category_raw?: string[];
  source?: string[];
  term?: string[];
  curriculum_term?: string[];
  offering_term?: string[];
  completed_term?: string[];
  teacher?: string;
  class_name?: string;
  admin_class?: string;
  location?: string;
  credit_min?: number | null;
  credit_max?: number | null;
  is_completed?: boolean | null;
  is_in_curriculum?: boolean | null;
  is_offered_this_term?: boolean | null;
  is_required?: boolean | null;
  is_online?: boolean | null;
  has_time_info?: boolean | null;
  has_failed?: boolean | null;
  page?: number;
  page_size?: number;
  sort_by?: SearchSortBy;
  sort_dir?: "asc" | "desc";
  hide_conflicts?: boolean;
  conflict_offering_ids?: number[];
  selected_courses?: CourseSelectionInput[];
  exclude_keys?: string[];
}

export interface SearchResultStats {
  result_courses: number;
  completed_courses: number;
  curriculum_courses: number;
  offered_courses: number;
  required_courses: number;
  online_courses: number;
  with_time_courses: number;
  without_time_courses: number;
  failed_courses: number;
  total_rows: number;
  conflict_rows: number;
  conflict_free_rows: number;
  hidden_conflict_rows: number;
}

export interface SearchResponse {
  ok: true;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  has_more: boolean;
  rows: CourseSearchRow[];
  stats: SearchResultStats;
  query_ms: number;
}

export interface CourseDetailSummary {
  course_code: string;
  course_name: string;
  credits: number | null;
  category_norm: string;
  category_raw: string;
  exam_type: string;
  is_completed: 0 | 1;
  has_failed: 0 | 1;
  is_in_curriculum: 0 | 1;
  is_required: 0 | 1;
  is_offered_this_term: 0 | 1;
  is_online: 0 | 1;
  // v2.2 cross-term committed active badge fields
  is_committed_active: 0 | 1;
  committed_terms: string;
}

export interface CourseDetailOffering {
  offering_id: number;
  key: string;
  course_code: string;
  course_name: string;
  term: string;
  credits: number | null;
  category_raw: string;
  category_norm: string;
  // v2.3 per-offering category preservation & dual-affiliation fields
  curriculum_category_norm?: string;
  all_categories?: string[];
  teacher: string;
  class_name: string;
  admin_class: string;
  time_raw: string;
  location: string;
  source: string;
  is_online: 0 | 1;
  has_time_info: 0 | 1;
  is_current_term: 0 | 1;
  slots: CompactTimeSlot[];
}

export interface CourseDetailData {
  summary: CourseDetailSummary | null;
  courses: Array<{
    course_code: string;
    course_name: string;
    credits: number | null;
    category_norm: string;
    category_raw: string;
    exam_type: string | null;
    note: string | null;
  }>;
  completed_courses: Array<{
    id: number;
    term: string;
    course_code: string;
    course_name: string;
    credits: number | null;
    earned_credits: number | null;
    effective_credits: number;
    score: string;
    category_raw: string;
    is_failed: boolean;
    status: CompletedCourseStatus;
    has_manual_override: boolean;
  }>;
  curriculum_plan: Array<{
    term: string;
    credits: number | null;
    category_raw: string;
    course_status: string;
    is_required: 0 | 1;
    exam_type: string;
    hours_total: string;
    hours_weekly: string;
  }>;
  offerings: CourseDetailOffering[];
  offering_times: Array<{
    offering_id: number;
    weekday: number | null;
    start_period: number | null;
    end_period: number | null;
    periods_json: string;
    week_start: number | null;
    week_end: number | null;
    weeks_json: string;
    week_type: string;
    time_raw: string;
    parse_status: string;
    note: string;
  }>;
  import_issues: Array<{
    issue_type: string;
    message: string;
    sheet_name: string | null;
    row_index: number | null;
    file_key: string | null;
  }>;
  // v2.2 matching committed_courses rows across ALL terms
  committed_courses: CommittedCourseItem[];
}

export interface CourseDetailResponse {
  ok: true;
  data: CourseDetailData;
  query_ms: number;
}

// --- Graduation Progress ---

export interface GraduationCourseItem {
  course_code: string;
  course_name: string;
  credits: number;
  category_norm: string;
  category_raw: string;
  term: string;
  teacher: string;
  time_raw: string;
  source: string;
  is_required: 0 | 1;
  earned_credits?: number;
  score?: string;
}

export interface GraduationCommittedCourse extends GraduationCourseItem {
  course_key: string;
}

export type GraduationRequirementStatus =
  | "completed"
  | "committed_complete"
  | "will_complete"
  | "missing";

export interface GraduationRequirementItem {
  requirement_name: string;
  category_norm: string;
  base_required_credits: number;
  required_credits: number;
  required_credits_override: number | null;
  auto_completed_credits: number;
  completed_credits_delta: number;
  completed_credits: number;
  committed_credits: number;
  locked_credits: number;
  selected_credits: number;
  projected_credits: number;
  remaining_credits: number;
  status: GraduationRequirementStatus;
  progress_ratio: number;
  is_custom: boolean;
  has_manual_override: boolean;
  completed_courses: GraduationCourseItem[];
  committed_courses: GraduationCommittedCourse[];
  selected_courses: GraduationCourseItem[];
}

export interface GraduationSummary {
  total_requirements: number;
  completed_requirements: number;
  committed_completed_requirements: number;
  will_complete_requirements: number;
  projected_completed_requirements: number;
  missing_requirements: number;
  total_required_credits: number;
  total_completed_credits: number;
  total_committed_credits: number;
  total_locked_credits: number;
  total_selected_credits: number;
  total_projected_credits: number;
  total_remaining_credits: number;
  overall_progress_ratio: number;
  has_any_manual_override: boolean;
}

export interface GraduationUnclassified {
  completed_courses: GraduationCourseItem[];
  committed_courses: GraduationCommittedCourse[];
  selected_courses: GraduationCourseItem[];
}

export interface GraduationProgressData {
  summary: GraduationSummary;
  requirements: GraduationRequirementItem[];
  unclassified: GraduationUnclassified;
  warnings: string[];
}

export interface GraduationProgressResponse {
  ok: true;
  data: GraduationProgressData;
  query_ms: number;
}

// --- Timetable & Conflicts ---

export interface TimetableRequest {
  selected_courses: CourseSelectionInput[];
  preview_courses?: CourseSelectionInput[];
}

export interface PeriodTimeInfo {
  period: number;
  time: string;
}

export interface TimetableCell {
  key: string;
  offering_id: number | null;
  course_code: string;
  course_name: string;
  credits: number;
  teacher: string;
  class_name: string;
  admin_class: string;
  location: string;
  time_raw: string;
  is_online: 0 | 1;
  source: string;
  manual_course: 0 | 1;
  manual_id: string;
  weekday: number;
  weekday_name: string;
  periods: number[];
  start_period: number;
  end_period: number;
  raw_end_period?: number;
  period_label: string;
  weeks: number[];
  week_start: number | null;
  week_end: number | null;
  week_label: string;
  week_unknown: boolean;
  parse_status: "parsed";
  is_conflict: boolean;
  conflict_with: string[];
  is_preview?: boolean;
}

export interface TimetableCourseInfo {
  key: string;
  offering_id: number | null;
  course_code: string;
  course_name: string;
  credits: number;
  teacher: string;
  class_name: string;
  admin_class: string;
  location: string;
  time_raw: string;
  is_online: 0 | 1;
  source: string;
  manual_course: 0 | 1;
  manual_id: string;
  slots: TimetableCell[];
  status: "scheduled" | "online" | "missing_time" | "parse_failed" | "unknown_time";
  note: string;
}

export interface TimetableData {
  total_weeks: number;
  period_times: PeriodTimeInfo[];
  weekday_names: Record<string, string>;
  timetable_cells: TimetableCell[];
  preview_cells: TimetableCell[];
  conflicts: ConflictRecord[];
  preview_conflicts: ConflictRecord[];
  week_counts: Record<string, number>;
  online_courses: TimetableCourseInfo[];
  no_fixed_time_courses: TimetableCourseInfo[];
  missing_time_courses: TimetableCourseInfo[];
  parse_failed_courses: TimetableCourseInfo[];
  unknown_time_courses: TimetableCourseInfo[];
  summary: {
    selected_courses: number;
    scheduled_courses: number;
    scheduled_cells: number;
    conflicts: number;
    online_courses: number;
    unknown_time_courses: number;
  };
}

export interface TimetableResponse {
  ok: true;
  data: TimetableData;
  query_ms: number;
}

export interface ImportedTimetableCourse extends CourseSearchRow {
  import_status: "matched" | "unmatched";
}

export interface TimetableImportResponse {
  ok: true;
  data: {
    rows_read: number;
    courses: ImportedTimetableCourse[];
    unmatched: Array<{
      course_code: string;
      course_name: string;
      teacher: string;
      admin_class: string;
      time_raw: string;
      location: string;
      source: string;
      sheet_name: string;
      row_index: number;
      raw_text: string;
    }>;
    saved_path: string;
  };
}

export interface IcsExportRequest {
  selected_courses: CourseSelectionInput[];
  semester_start_date?: string;
  calendar_name?: string;
  term?: string;
}

export interface CheckConflictsRequest {
  selected_courses: CourseSelectionInput[];
  candidate_courses?: CourseSelectionInput[];
  candidate_offering_ids?: number[];
}

export interface ConflictStatusItem {
  key: string;
  offering_id: number | null;
  course_code: string;
  course_name: string;
  has_conflict: boolean;
  conflict_with: string[];
  conflict_time: string;
  status: ConflictStatusKind;
  message: string;
  conflicts?: ConflictRecord[];
}

export interface CheckConflictsResponse {
  ok: true;
  data: {
    statuses: ConflictStatusItem[];
  };
  query_ms: number;
}

// --- Data Management & Imports ---

export interface ImportTableCounts {
  courses: number;
  completed_courses: number;
  curriculum_plan: number;
  offerings: number;
  offering_times: number;
  graduation_requirements: number;
  import_issues: number;
}

export interface ImportStatusData {
  ok: boolean;
  message?: string;
  error?: string;
  import_type?: string;
  term?: string;
  deleted_sources?: string[];
  imported_at?: string;
  file_count?: number;
  files?: Record<string, string>;
  backup_path?: string;
  restored?: boolean;
  report_path?: string;
  report?: string;
  overwritten_records?: number;
  terms?: string[];
  counts?: ImportTableCounts;
  rebuild_ms?: number;
  needs_overwrite?: boolean;
  existing?: Record<string, number>;
}

export interface ImportStatusResponse {
  ok: true;
  data: ImportStatusData;
}

export interface ImportReportResponse {
  ok: true;
  path: string;
  report: string;
}

export interface DeletePublicTermRequest {
  term: string;
  sources: ("pre_schedule" | "general_education")[];
}

export interface RebuildIndexResponse {
  ok: true;
  data: {
    rows_indexed: number;
    distinct_courses: number;
    offerings_indexed: number;
    rebuild_ms: number;
    built_at: string;
    current_term: string;
  };
}

// --- Committed Courses & Semester Archive (v2.1) ---

export interface CommittedCourseItem {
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

export interface CommittedTermSummary {
  term: string;
  count: number;
  total_credits: number;
}

export interface CommittedCoursesResponse {
  ok: true;
  term: string;
  items: CommittedCourseItem[];
  total_credits: number;
  count: number;
  committed_terms_summary: CommittedTermSummary[];
  query_ms: number;
  removed_count?: number;
}

export type CommittedListResponse = CommittedCoursesResponse;

export interface CommittedCourseUpsertInput {
  course_key?: string;
  key?: string;
  offering_id?: number | null;
  course_code?: string;
  course_name?: string;
  credits?: number | null;
  category_raw?: string;
  category_norm?: string;
  teacher?: string;
  class_name?: string;
  time_raw?: string;
  location?: string;
  source?: string;
  is_online?: number | boolean;
  is_required?: number | boolean;
  manual_id?: string;
}

export interface UpsertCommittedRequest {
  term?: string;
  courses: CommittedCourseUpsertInput[];
}

export interface ArchiveCourseItemInput {
  course_key?: string;
  key?: string;
  course_code?: string;
  course_name: string;
  credits?: number | null;
  category_raw?: string;
  score?: string;
  is_failed?: boolean | null;
}

export interface ArchiveCommittedRequest {
  term?: string;
  items: ArchiveCourseItemInput[];
  remove_from_committed?: boolean;
}

export interface ArchiveCommittedResponse {
  ok: true;
  term: string;
  archived_count: number;
  failed_count: number;
  rebuild_ms: number;
  committed_items: CommittedCourseItem[];
  committed_total_credits: number;
  committed_count: number;
  committed_terms_summary: CommittedTermSummary[];
}

// --- Completed Courses Workspace CRUD (v2.1) ---

export type CompletedCourseStatus = "passed" | "failed" | "pending";

export interface CompletedCourseRecord {
  id: number;
  term: string;
  course_code: string;
  course_name: string;
  credits: number;
  earned_credits: number | null;
  effective_credits: number;
  score: string;
  category_raw: string;
  category_norm: string;
  is_required: 0 | 1;
  is_failed: boolean;
  auto_is_failed: boolean;
  status: CompletedCourseStatus;
  has_manual_override: boolean;
  is_manual: boolean;
}

export interface CompletedSummary {
  total_courses: number;
  passed_count: number;
  failed_count: number;
  pending_count: number;
  total_earned_credits: number;
  total_attempted_credits: number;
  failed_credits: number;
  required_credits: number;
  elective_credits: number;
}

export interface CompletedFilterOptions {
  terms: string[];
  categories: string[];
}

export interface CompletedQueryParams {
  term?: string;
  category_norm?: string;
  status?: "all" | CompletedCourseStatus;
  keyword?: string;
}

export interface CompletedListResponse {
  ok: true;
  rows: CompletedCourseRecord[];
  summary: CompletedSummary;
  filtered_summary: CompletedSummary;
  filter_options: CompletedFilterOptions;
  query_ms: number;
}

export interface CreateCompletedCourseRequest {
  term: string;
  course_code?: string;
  course_name: string;
  credits: number;
  earned_credits?: number | null;
  score?: string;
  category_raw?: string;
  is_failed?: boolean | null;
}

export interface UpdateCompletedCourseRequest {
  term?: string;
  course_code?: string;
  course_name?: string;
  credits?: number;
  earned_credits?: number | null;
  score?: string;
  category_raw?: string;
  is_failed?: boolean | null;
}

export interface CompletedMutationResponse {
  ok: true;
  record: CompletedCourseRecord;
  summary: CompletedSummary;
  rebuild_ms: number;
}

export interface DeleteCompletedCourseResponse {
  ok: true;
  deleted_id: number;
  summary: CompletedSummary;
  rebuild_ms: number;
}

// --- Graduation Manual Editing & Custom Buckets (v2.1) ---

export interface PatchGraduationRequirementRequest {
  requirement_name: string;
  required_credits?: number | null;
  target_completed_credits?: number | null;
  reset_required?: boolean;
  reset_completed?: boolean;
  category_norm?: string | null;
  selected_courses?: CourseSelectionInput[];
}

export interface CreateGraduationRequirementRequest {
  requirement_name: string;
  category_norm?: string;
  required_credits: number;
  target_completed_credits?: number | null;
  selected_courses?: CourseSelectionInput[];
}

export interface ResetGraduationRequirementsRequest {
  requirement_name?: string | null;
  selected_courses?: CourseSelectionInput[];
}

// --- Frontend Application State Types ---

export type WorkspaceId = "search" | "timetable" | "graduation" | "completed" | "data";
export type ResultViewMode = "table" | "card";
export type SelectedSortMode = "default" | "name" | "credits_desc" | "credits_asc" | "time";
export type SelectedStatusFilter =
  | "all"
  | "committed"
  | "candidate"
  | "actual"
  | "not_actual"
  | "timetable"
  | "not_timetable"
  | "conflict"
  | "completed"
  | "required"
  | "online"
  | "no_time";

export interface RecentViewedCourse {
  code: string;
  name: string;
}

export interface CoursePlan {
  id: string;
  name: string;
  creditLimit: number;
  selectedCourses: SelectedCourseItem[];
  timetableCourses: SelectedCourseItem[];
  createdAt: string;
  updatedAt: string;
}

export interface SearchFilterState {
  any_keyword: string;
  course_code: string;
  course_name: string;
  category_norm: string[];
  category_raw: string[];
  source: string[];
  term: string[];
  curriculum_term: string[];
  offering_term: string[];
  completed_term: string[];
  teacher: string;
  class_name: string;
  admin_class: string;
  location: string;
  credit_min: number | null;
  credit_max: number | null;
  is_completed: boolean | null;
  is_in_curriculum: boolean | null;
  is_offered_this_term: boolean | null;
  is_required: boolean | null;
  is_online: boolean | null;
  has_time_info: boolean | null;
  has_failed?: boolean | null;
  hide_conflicts: boolean;
  sort_by: SearchSortBy;
  sort_dir: "asc" | "desc";
  page: number;
  page_size: number;
}


// ============================================================================
// Shike Web Pure-Browser Public Catalog, Personal Snapshot & Storage Types
// ============================================================================

export interface PublicCatalogCategoryMapping {
  keyword: string;
  category_norm: string;
}

export interface PublicCatalogTimeSlot {
  weekday: number | null;
  start_period: number | null;
  end_period: number | null;
  periods: number[];
  week_start: number | null;
  week_end: number | null;
  weeks: number[];
  week_type: string;
  time_raw: string;
  parse_status: string;
  note: string;
}

export interface PublicCatalogCourse {
  course_code: string;
  course_name: string;
  credits: number | null;
  category_norm: string;
  category_raw: string;
  source: string;
  note: string;
  exam_type?: string | null;
}

export interface PublicCatalogOffering {
  id: number;
  term: string;
  course_code: string;
  course_name: string;
  credits: number | null;
  category_raw: string;
  teacher: string;
  class_name: string;
  admin_class: string;
  alias_codes: string[];
  time_raw: string;
  location: string;
  source: string;
  is_online: 0 | 1;
  times: PublicCatalogTimeSlot[];
}

export interface PublicCatalogStats {
  courses_count: number;
  offerings_count: number;
  terms_count: number;
}

export interface PublicCatalogMeta {
  schema_version: number;
  generated_at: string;
  content_hash: string;
  default_term: string;
  terms: string[];
  offerings_count: number;
  courses_count: number;
}

export interface PublicCatalogBundle {
  schema_version: number;
  generated_at: string;
  content_hash: string;
  default_term: string;
  terms: string[];
  category_mapping: PublicCatalogCategoryMapping[];
  courses: PublicCatalogCourse[];
  offerings: PublicCatalogOffering[];
  stats: PublicCatalogStats;
}

export interface SnapshotCompletedCourse {
  id?: number;
  term: string;
  course_code: string;
  course_name: string;
  credits: number | null;
  earned_credits: number | null;
  score: string;
  category_raw: string;
  is_manual?: boolean;
}

export interface SnapshotCompletedOverride {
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

export interface SnapshotCurriculumPlanItem {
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

export interface SnapshotGraduationRequirement {
  requirement_name: string;
  required_credits: number;
}

export interface SnapshotGraduationAdjustment {
  requirement_name: string;
  category_norm: string | null;
  required_credits_override: number | null;
  completed_credits_delta: number;
  is_custom: 0 | 1;
  is_deleted: 0 | 1;
  updated_at: string;
}

export interface SnapshotCommittedCourse {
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

export interface ShikePersonalTables {
  completed_courses: SnapshotCompletedCourse[];
  completed_course_overrides: SnapshotCompletedOverride[];
  curriculum_plan: SnapshotCurriculumPlanItem[];
  graduation_requirements: SnapshotGraduationRequirement[];
  graduation_adjustments: SnapshotGraduationAdjustment[];
  committed_courses: SnapshotCommittedCourse[];
}

export interface ShikeSnapshotTermPlanBucket {
  plans: CoursePlan[];
  activePlanId: string;
}

export interface ShikeSnapshotClientState {
  version: number;
  active_plan_id: string;
  plans: CoursePlan[];
  selected_week?: number;
  theme?: string;
  active_term?: string;
  term_plans?: Record<string, ShikeSnapshotTermPlanBucket>;
}

export interface ShikePersonalSnapshot {
  format: "shike_personal_snapshot";
  schema_version: number;
  exported_at: string;
  source_app: string;
  current_term: string;
  personal_tables: ShikePersonalTables;
  client_state?: ShikeSnapshotClientState;
}

export interface WebStorageSummary {
  backend: "indexeddb" | "localstorage" | "memory";
  db_name: string;
  catalog_hash: string;
  catalog_generated_at: string;
  catalog_cached: boolean;
  has_public_overlay: boolean;
  estimated_bytes: number;
  quota_bytes: number | null;
  usage_bytes: number | null;
  counts: {
    public_offerings: number;
    overlay_offerings: number;
    completed_courses: number;
    completed_overrides: number;
    curriculum_plan: number;
    graduation_requirements: number;
    graduation_adjustments: number;
    committed_courses: number;
    import_issues: number;
  };
  updated_at: string;
}

export interface PersonalSnapshotImportSummary {
  mode: "personal_snapshot" | "legacy_v2_plans" | "legacy_v1_plans";
  current_term: string | null;
  imported_tables: boolean;
  counts: {
    completed_courses: number;
    completed_course_overrides: number;
    curriculum_plan: number;
    graduation_requirements: number;
    graduation_adjustments: number;
    committed_courses: number;
    plans: number;
  };
  client_state?: ShikeSnapshotClientState | null;
  rebuild_ms?: number;
}

export interface CatalogUpdateCheckResult {
  update_available: boolean;
  current_hash: string;
  remote_hash: string;
  remote_generated_at: string;
  remote_terms: string[];
}
