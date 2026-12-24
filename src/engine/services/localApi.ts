import type {
  ArchiveCommittedRequest,
  ArchiveCommittedResponse,
  CatalogUpdateCheckResult,
  CheckConflictsRequest,
  CheckConflictsResponse,
  CommittedCoursesResponse,
  CompletedListResponse,
  CompletedMutationResponse,
  CompletedQueryParams,
  CourseDetailResponse,
  CourseSelectionInput,
  CreateCompletedCourseRequest,
  CreateGraduationRequirementRequest,
  CurrentTermResponse,
  DatabaseStatsData,
  DeleteCompletedCourseResponse,
  DeletePublicTermRequest,
  FilterOptionsResponse,
  GraduationProgressResponse,
  HealthResponse,
  IcsExportRequest,
  ImportReportResponse,
  ImportStatusData,
  ImportStatusResponse,
  NoticeData,
  PatchGraduationRequirementRequest,
  PersonalSnapshotImportSummary,
  RebuildIndexResponse,
  ResetGraduationRequirementsRequest,
  SearchRequestBody,
  SearchResponse,
  ShikePersonalSnapshot,
  ShikeSnapshotClientState,
  StatsResponse,
  TermSourceSummary,
  TermsResponse,
  TimetableImportResponse,
  TimetableRequest,
  TimetableResponse,
  UpdateCompletedCourseRequest,
  UpsertCommittedRequest,
  WebStorageSummary,
} from "@/api/types";
import { cleanText } from "../domain";
import {
  buildPersonalSnapshot,
  parsePersonalSnapshotOrLegacyBackup,
} from "../storage";
import { ApiError, type RequestOptions, checkAborted } from "./apiError";
import { type CatalogStore, catalogStore } from "./catalogStore";
import {
  archiveCommittedCourses,
  deleteCommittedCourses,
  listCommittedCourses,
  upsertCommittedCourses,
} from "./committedService";
import {
  createCompletedCourse,
  deleteCompletedCourse,
  listCompletedCourses,
  updateCompletedCourse,
} from "./completedService";
import { checkCourseConflicts } from "./conflictService";
import { getCourseDetail } from "./detailService";
import {
  deletePublicTermData,
  importInitFiles,
  importPersonalFiles,
  importPublicTermFiles,
} from "./excelImporter";
import type { SpreadsheetFileLike } from "./excelReader";
import {
  createGraduationRequirement,
  deleteGraduationRequirement,
  patchGraduationRequirement,
  resetGraduationRequirements,
} from "./graduationEditService";
import { getGraduationProgress } from "./graduationService";
import { searchCourses } from "./searchService";
import { importTimetableFromFile } from "./timetableImport";
import { buildTimetable, exportTimetableIcs } from "./timetableService";

const DEFAULT_NOTICE: NoticeData = {
  title: "使用须知与隐私说明",
  subtitle: "拾课 Web 为纯前端浏览器本地应用，无需账号、零云端上传。",
  sections: [
    {
      title: "使用说明",
      paragraphs: [
        "本程序仅用于个人选课信息查询与学分规划辅助，所有课程及毕业审核结果均以学校教务系统为准。",
        "您的成绩单、培养方案、毕业校准与选课方案均保存在当前设备浏览器本地（IndexedDB / LocalStorage），不会上传至任何服务器。",
      ],
    },
  ],
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function buildTermsSummary(store: CatalogStore): TermsResponse {
  const snap = store.getSnapshot();
  const byTerm = new Map<
    string,
    { pre: number; ge: number; total: number; online: number; maxId: number }
  >();

  for (const off of snap.offerings) {
    const t = cleanText(off.term);
    if (!t) continue;
    let bucket = byTerm.get(t);
    if (!bucket) {
      bucket = { pre: 0, ge: 0, total: 0, online: 0, maxId: off.id };
      byTerm.set(t, bucket);
    }
    bucket.total += 1;
    if (off.source === "pre_schedule") bucket.pre += 1;
    else if (off.source === "general_education") bucket.ge += 1;
    if (off.is_online === 1) bucket.online += 1;
    if (off.id > bucket.maxId) bucket.maxId = off.id;
  }

  const orderedEntries = Array.from(byTerm.entries()).sort((a, b) => b[1].maxId - a[1].maxId);
  const terms = orderedEntries.map(([term]) => term);
  const termDetails: TermSourceSummary[] = orderedEntries.map(([term, agg]) => {
    const sources: ("pre_schedule" | "general_education")[] = [];
    if (agg.pre > 0) sources.push("pre_schedule");
    if (agg.ge > 0) sources.push("general_education");
    return {
      term,
      pre_schedule_count: agg.pre,
      general_education_count: agg.ge,
      total_offerings: agg.total,
      online_offerings: agg.online,
      sources,
    };
  });

  return {
    ok: true,
    terms,
    current_term: snap.current_term,
    term_details: termDetails,
  };
}

export interface LocalIcsExportResult {
  eventsCount: number;
  filename: string;
  icsText: string;
  blob: Blob;
}

export function createLocalApi(store: CatalogStore = catalogStore) {
  return {
    store,

    // --- System, Health, Terms & Notice ---

    async getHealth(
      opts?: RequestOptions,
    ): Promise<{ health: HealthResponse; latencyMs: number }> {
      checkAborted(opts);
      const t0 = performance.now();
      const snap = await store.ensureInitialized();
      const latencyMs = Math.max(0.1, Math.round((performance.now() - t0) * 10) / 10);
      const health: HealthResponse = {
        ok: snap.catalog_ready && snap.missing_tables.length === 0,
        db_exists: snap.catalog_ready,
        db_path: snap.db_path,
        current_term: snap.current_term,
        missing_tables: [...snap.missing_tables],
        missing_fields: Object.fromEntries(
          Object.entries(snap.missing_fields).map(([k, v]) => [k, [...v]]),
        ),
        warnings: [...snap.schema_warnings],
        catalog_ready: snap.catalog_ready,
        catalog_rows: snap.rows.length,
        catalog_built_at: snap.built_at,
        version: "2.2.0-web",
      };
      return { health, latencyMs };
    },

    async getStats(opts?: RequestOptions): Promise<StatsResponse> {
      checkAborted(opts);
      const snap = await store.ensureInitialized();
      const personal = store.getPersonalState();
      const storageStats = await store.getStorageSummary();

      let offeringTimes = 0;
      let curOfferings = 0;
      let curOnline = 0;
      let curOffline = 0;
      for (const off of snap.offerings) {
        offeringTimes += off.times?.length ?? 0;
        if (off.term === snap.current_term) {
          curOfferings += 1;
          if (off.is_online === 1) curOnline += 1;
          else curOffline += 1;
        }
      }
      const reqNotOffered = personal.import_issues.filter(
        (i) => i.issue_type === "required_but_not_offered_this_term",
      ).length;

      const data: DatabaseStatsData = {
        db_path: snap.db_path,
        db_size_bytes: storageStats.estimated_bytes,
        current_term: snap.current_term,
        tables: {
          courses: snap.courses.length,
          completed_courses: personal.completed_courses.length,
          curriculum_plan: personal.curriculum_plan.length,
          offerings: snap.offerings.length,
          offering_times: offeringTimes,
          graduation_requirements: personal.graduation_requirements.length,
          import_issues: personal.import_issues.length,
        },
        current_term_offerings: curOfferings,
        current_term_online_offerings: curOnline,
        current_term_offline_offerings: curOffline,
        required_but_not_offered: reqNotOffered,
        catalog_rows: snap.rows.length,
      };
      return { ok: true, data };
    },

    async getTerms(opts?: RequestOptions): Promise<TermsResponse> {
      checkAborted(opts);
      await store.ensureInitialized();
      return buildTermsSummary(store);
    },

    async getCurrentTerm(opts?: RequestOptions): Promise<CurrentTermResponse> {
      checkAborted(opts);
      await store.ensureInitialized();
      return buildTermsSummary(store);
    },

    async setCurrentTerm(
      term: string,
      opts?: RequestOptions,
    ): Promise<CurrentTermResponse> {
      checkAborted(opts);
      const clean = cleanText(term);
      if (!clean) {
        throw new ApiError("当前学期不能为空", 400, "VALIDATION_ERROR");
      }
      const { rebuild_ms } = await store.setCurrentTerm(clean);
      const summary = buildTermsSummary(store);
      return rebuild_ms !== undefined ? { ...summary, rebuild_ms } : summary;
    },

    async getNotice(opts?: RequestOptions): Promise<NoticeData | null> {
      checkAborted(opts);
      if (typeof globalThis.fetch === "function") {
        try {
          const res = await fetch("./notice.json", {
            cache: "no-store",
            signal: opts?.signal,
          });
          if (res.ok) {
            return (await res.json()) as NoticeData;
          }
        } catch {
          // Fallback below when offline or in unit tests
        }
      }
      return DEFAULT_NOTICE;
    },

    // --- Search & Detail ---

    async getFilterOptions(opts?: RequestOptions): Promise<FilterOptionsResponse> {
      checkAborted(opts);
      const t0 = performance.now();
      const snap = await store.ensureInitialized();
      return {
        ok: true,
        data: snap.filter_options,
        query_ms: round2(performance.now() - t0),
      };
    },

    async searchCourses(
      body: SearchRequestBody,
      opts?: RequestOptions,
    ): Promise<SearchResponse> {
      checkAborted(opts);
      const snap = await store.ensureInitialized();
      return searchCourses(snap, body);
    },

    async getCourseDetail(
      courseCode: string,
      opts?: RequestOptions,
    ): Promise<CourseDetailResponse> {
      checkAborted(opts);
      await store.ensureInitialized();
      const [data, queryMs] = getCourseDetail(store, courseCode);
      return { ok: true, data, query_ms: queryMs };
    },

    // --- Graduation, Timetable & Conflicts ---

    async getGraduationProgress(
      selectedCourses: CourseSelectionInput[],
      opts?: RequestOptions,
    ): Promise<GraduationProgressResponse> {
      checkAborted(opts);
      const snap = await store.ensureInitialized();
      const [data, queryMs] = getGraduationProgress(snap, selectedCourses);
      return { ok: true, data, query_ms: queryMs };
    },

    async getTimetable(
      payload: TimetableRequest,
      opts?: RequestOptions,
    ): Promise<TimetableResponse> {
      checkAborted(opts);
      const t0 = performance.now();
      const snap = await store.ensureInitialized();
      const data = buildTimetable(
        snap,
        payload.selected_courses ?? [],
        payload.preview_courses,
      );
      return {
        ok: true,
        data,
        query_ms: round2(performance.now() - t0),
      };
    },

    async importTimetableFile(
      file: SpreadsheetFileLike,
      opts?: RequestOptions,
    ): Promise<TimetableImportResponse> {
      checkAborted(opts);
      const snap = await store.ensureInitialized();
      const data = await importTimetableFromFile(snap, file);
      return { ok: true, data };
    },

    async exportTimetableIcs(
      payload: IcsExportRequest,
      opts?: RequestOptions,
    ): Promise<LocalIcsExportResult> {
      checkAborted(opts);
      const snap = await store.ensureInitialized();
      const { icsText, eventsCount, filename } = exportTimetableIcs(snap, payload);
      const blob = new Blob([icsText], { type: "text/calendar;charset=utf-8" });
      return { eventsCount, filename, icsText, blob };
    },

    async checkCourseConflicts(
      payload: CheckConflictsRequest,
      opts?: RequestOptions,
    ): Promise<CheckConflictsResponse> {
      checkAborted(opts);
      const t0 = performance.now();
      const snap = await store.ensureInitialized();
      const data = checkCourseConflicts(
        snap,
        payload.selected_courses ?? [],
        payload.candidate_courses ?? [],
        payload.candidate_offering_ids,
      );
      return {
        ok: true,
        data,
        query_ms: round2(performance.now() - t0),
      };
    },

    // --- Data Management & Import Endpoints ---

    async importInit(
      params: {
        term: string;
        completed_courses: SpreadsheetFileLike;
        curriculum_plan: SpreadsheetFileLike;
        graduation_requirements: SpreadsheetFileLike;
        pre_schedule: SpreadsheetFileLike;
        general_education: SpreadsheetFileLike;
      },
      opts?: RequestOptions,
    ): Promise<ImportStatusResponse> {
      checkAborted(opts);
      const data = await importInitFiles(store, params);
      return { ok: true, data };
    },

    async importPublicTerm(
      params: {
        term: string;
        overwrite?: boolean;
        pre_schedule?: SpreadsheetFileLike | null;
        general_education?: SpreadsheetFileLike | null;
      },
      opts?: RequestOptions,
    ): Promise<ImportStatusResponse> {
      checkAborted(opts);
      const data = await importPublicTermFiles(store, params);
      return { ok: true, data };
    },

    async importPersonal(
      params: {
        completed_courses?: SpreadsheetFileLike | null;
        curriculum_plan?: SpreadsheetFileLike | null;
        graduation_requirements?: SpreadsheetFileLike | null;
      },
      opts?: RequestOptions,
    ): Promise<ImportStatusResponse> {
      checkAborted(opts);
      const data = await importPersonalFiles(store, params);
      return { ok: true, data };
    },

    async deletePublicTerm(
      payload: DeletePublicTermRequest,
      opts?: RequestOptions,
    ): Promise<ImportStatusResponse> {
      checkAborted(opts);
      const data = await deletePublicTermData(store, payload);
      return { ok: true, data };
    },

    async getImportStatus(opts?: RequestOptions): Promise<ImportStatusResponse> {
      checkAborted(opts);
      await store.ensureInitialized();
      const st = store.getPersonalState().import_status ?? {
        ok: true,
        message: "尚未执行手动 Excel 导入（当前已自动加载预置公共课表目录）",
      };
      return { ok: true, data: st };
    },

    async getImportReport(opts?: RequestOptions): Promise<ImportReportResponse> {
      checkAborted(opts);
      await store.ensureInitialized();
      const report = store.getPersonalState().import_report;
      return {
        ok: true,
        path: report ? "indexeddb://shike_web_v1/import_report" : "",
        report,
      };
    },

    async rebuildIndex(opts?: RequestOptions): Promise<RebuildIndexResponse> {
      checkAborted(opts);
      const res = await store.forceRebuild();
      return {
        ok: true,
        data: {
          rows_indexed: res.rows_indexed,
          distinct_courses: res.distinct_courses,
          offerings_indexed: res.offerings_indexed,
          rebuild_ms: res.rebuild_ms,
          built_at: res.built_at,
          current_term: res.current_term,
        },
      };
    },

    // --- Committed Courses & Semester Archive ---

    async getCommitted(
      term?: string,
      opts?: RequestOptions & { allTerms?: boolean },
    ): Promise<CommittedCoursesResponse> {
      checkAborted(opts);
      return listCommittedCourses(store, term, Boolean(opts?.allTerms));
    },

    async upsertCommitted(
      payload: UpsertCommittedRequest,
      opts?: RequestOptions,
    ): Promise<CommittedCoursesResponse> {
      checkAborted(opts);
      return upsertCommittedCourses(store, payload);
    },

    async deleteCommitted(
      params: {
        term?: string;
        course_key?: string;
        course_keys?: string[];
        clear_term?: boolean;
      },
      opts?: RequestOptions,
    ): Promise<CommittedCoursesResponse> {
      checkAborted(opts);
      return deleteCommittedCourses(store, params);
    },

    async archiveCommitted(
      payload: ArchiveCommittedRequest,
      opts?: RequestOptions,
    ): Promise<ArchiveCommittedResponse> {
      checkAborted(opts);
      return archiveCommittedCourses(store, payload);
    },

    // --- Completed Courses Workspace CRUD ---

    async getCompleted(
      params?: CompletedQueryParams,
      opts?: RequestOptions,
    ): Promise<CompletedListResponse> {
      checkAborted(opts);
      const snap = await store.ensureInitialized();
      return listCompletedCourses(snap, params);
    },

    async createCompleted(
      payload: CreateCompletedCourseRequest,
      opts?: RequestOptions,
    ): Promise<CompletedMutationResponse> {
      checkAborted(opts);
      return createCompletedCourse(store, payload);
    },

    async updateCompleted(
      recordId: number,
      payload: UpdateCompletedCourseRequest,
      opts?: RequestOptions,
    ): Promise<CompletedMutationResponse> {
      checkAborted(opts);
      return updateCompletedCourse(store, recordId, payload);
    },

    async deleteCompleted(
      recordId: number,
      opts?: RequestOptions,
    ): Promise<DeleteCompletedCourseResponse> {
      checkAborted(opts);
      return deleteCompletedCourse(store, recordId);
    },

    // --- Graduation Manual Editing & Custom Buckets ---

    async updateGraduationRequirement(
      payload: PatchGraduationRequirementRequest,
      opts?: RequestOptions,
    ): Promise<GraduationProgressResponse> {
      checkAborted(opts);
      const [data, queryMs] = await patchGraduationRequirement(store, payload);
      return { ok: true, data, query_ms: queryMs };
    },

    async createGraduationRequirement(
      payload: CreateGraduationRequirementRequest,
      opts?: RequestOptions,
    ): Promise<GraduationProgressResponse> {
      checkAborted(opts);
      const [data, queryMs] = await createGraduationRequirement(store, payload);
      return { ok: true, data, query_ms: queryMs };
    },

    async deleteGraduationRequirement(
      requirementName: string,
      selectedCourses?: CourseSelectionInput[],
      opts?: RequestOptions,
    ): Promise<GraduationProgressResponse> {
      checkAborted(opts);
      const [data, queryMs] = await deleteGraduationRequirement(
        store,
        requirementName,
        selectedCourses,
      );
      return { ok: true, data, query_ms: queryMs };
    },

    async resetGraduationRequirements(
      payload?: ResetGraduationRequirementsRequest,
      opts?: RequestOptions,
    ): Promise<GraduationProgressResponse> {
      checkAborted(opts);
      const [data, queryMs] = await resetGraduationRequirements(
        store,
        payload?.requirement_name,
        payload?.selected_courses,
      );
      return { ok: true, data, query_ms: queryMs };
    },

    // --- Web-Local Personal Snapshot & Storage Management ---

    async exportPersonalSnapshot(
      clientState?: ShikeSnapshotClientState,
      opts?: RequestOptions,
    ): Promise<ShikePersonalSnapshot> {
      checkAborted(opts);
      const snap = await store.ensureInitialized();
      return buildPersonalSnapshot(store.getPersonalState(), {
        clientState,
        sourceApp: "shike-web",
        currentTerm: snap.current_term,
      });
    },

    async importPersonalSnapshot(
      payload: unknown,
      opts?: RequestOptions,
    ): Promise<PersonalSnapshotImportSummary> {
      checkAborted(opts);
      await store.ensureInitialized();
      let parsed: ReturnType<typeof parsePersonalSnapshotOrLegacyBackup>;
      try {
        parsed = parsePersonalSnapshotOrLegacyBackup(payload);
      } catch (err) {
        throw new ApiError(
          err instanceof Error ? err.message : "快照文件格式无效",
          400,
          "VALIDATION_ERROR",
        );
      }

      if (parsed.mode === "personal_snapshot") {
        const currentPersonal = store.getPersonalState();
        const nextPersonal = {
          ...parsed.personal_state,
          import_status: currentPersonal.import_status,
          import_report: currentPersonal.import_report,
        };
        const rebuildRes = await store.savePersonalAndRebuild(nextPersonal);
        return {
          mode: "personal_snapshot",
          current_term: parsed.current_term,
          imported_tables: true,
          counts: parsed.counts,
          client_state: parsed.client_state,
          rebuild_ms: rebuildRes.rebuild_ms,
        };
      }

      if (parsed.mode === "legacy_v2_plans") {
        const clientState: ShikeSnapshotClientState = {
          version: 2,
          active_plan_id: parsed.activePlanId,
          plans: parsed.plans,
          ...(parsed.selectedWeek !== null ? { selected_week: parsed.selectedWeek } : {}),
          ...(parsed.theme ? { theme: parsed.theme } : {}),
          ...(parsed.activeTerm ? { active_term: parsed.activeTerm } : {}),
          ...(parsed.termPlans ? { term_plans: parsed.termPlans } : {}),
        };
        return {
          mode: "legacy_v2_plans",
          current_term: parsed.activeTerm ?? null,
          imported_tables: false,
          counts: {
            completed_courses: 0,
            completed_course_overrides: 0,
            curriculum_plan: 0,
            graduation_requirements: 0,
            graduation_adjustments: 0,
            committed_courses: 0,
            plans: parsed.plans.length,
          },
          client_state: clientState,
        };
      }

      return {
        mode: "legacy_v1_plans",
        current_term: null,
        imported_tables: false,
        counts: {
          completed_courses: 0,
          completed_course_overrides: 0,
          curriculum_plan: 0,
          graduation_requirements: 0,
          graduation_adjustments: 0,
          committed_courses: 0,
          plans: 1,
        },
        client_state: null,
      };
    },

    async resetPublicOverlay(opts?: RequestOptions): Promise<ImportStatusResponse> {
      checkAborted(opts);
      const res = await store.resetPublicOverlay();
      const status: ImportStatusData = {
        ok: true,
        import_type: "恢复预置公共课表",
        term: res.current_term,
        imported_at: new Date().toISOString(),
        rebuild_ms: res.rebuild_ms,
        message: "已恢复站点预置公共课表目录",
      };
      return { ok: true, data: status };
    },

    async clearPersonalDatabase(
      opts?: RequestOptions,
    ): Promise<{ ok: true; rebuild_ms: number }> {
      checkAborted(opts);
      const res = await store.clearPersonalDatabase();
      return { ok: true, rebuild_ms: res.rebuild_ms };
    },

    async getStorageSummary(opts?: RequestOptions): Promise<WebStorageSummary> {
      checkAborted(opts);
      return store.getStorageSummary();
    },

    async checkCatalogUpdate(opts?: RequestOptions): Promise<CatalogUpdateCheckResult> {
      checkAborted(opts);
      return store.checkCatalogUpdate();
    },

    async applyCatalogUpdate(
      opts?: RequestOptions,
    ): Promise<{ updated: boolean; catalog_hash: string; rebuild_ms: number }> {
      checkAborted(opts);
      return store.applyCatalogUpdate();
    },
  };
}

export type LocalApiFacade = ReturnType<typeof createLocalApi>;
export const localApi: LocalApiFacade = createLocalApi(catalogStore);
export { ApiError };
export type { RequestOptions };
