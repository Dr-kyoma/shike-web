import {
  ApiError,
  type RequestOptions,
  localApi,
} from "@/engine/services/localApi";
import { downloadBlob } from "@/utils/export";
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
  DeleteCompletedCourseResponse,
  DeletePublicTermRequest,
  FilterOptionsResponse,
  GraduationProgressResponse,
  HealthResponse,
  IcsExportRequest,
  ImportReportResponse,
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
  TermsResponse,
  TimetableImportResponse,
  TimetableRequest,
  TimetableResponse,
  UpdateCompletedCourseRequest,
  UpsertCommittedRequest,
  WebStorageSummary,
} from "./types";

export { ApiError };
export type { RequestOptions };

export interface ExportIcsOptions extends RequestOptions {
  /** Skip auto-triggering browser download when caller handles blob/icsText directly. */
  skipDownload?: boolean;
}

export const api = {
  // --- System, Health, Terms & Notice ---

  getHealth(opts?: RequestOptions): Promise<{ health: HealthResponse; latencyMs: number }> {
    return localApi.getHealth(opts);
  },

  getStats(opts?: RequestOptions): Promise<StatsResponse> {
    return localApi.getStats(opts);
  },

  getTerms(opts?: RequestOptions): Promise<TermsResponse> {
    return localApi.getTerms(opts);
  },

  getCurrentTerm(opts?: RequestOptions): Promise<CurrentTermResponse> {
    return localApi.getCurrentTerm(opts);
  },

  setCurrentTerm(term: string, opts?: RequestOptions): Promise<CurrentTermResponse> {
    return localApi.setCurrentTerm(term, opts);
  },

  getNotice(opts?: RequestOptions): Promise<NoticeData | null> {
    return localApi.getNotice(opts);
  },

  // --- Search & Detail ---

  getFilterOptions(opts?: RequestOptions): Promise<FilterOptionsResponse> {
    return localApi.getFilterOptions(opts);
  },

  searchCourses(body: SearchRequestBody, opts?: RequestOptions): Promise<SearchResponse> {
    return localApi.searchCourses(body, opts);
  },

  getCourseDetail(courseCode: string, opts?: RequestOptions): Promise<CourseDetailResponse> {
    return localApi.getCourseDetail(courseCode, opts);
  },

  // --- Graduation, Timetable & Conflicts ---

  getGraduationProgress(
    selectedCourses: CourseSelectionInput[],
    opts?: RequestOptions,
  ): Promise<GraduationProgressResponse> {
    return localApi.getGraduationProgress(selectedCourses, opts);
  },

  getTimetable(payload: TimetableRequest, opts?: RequestOptions): Promise<TimetableResponse> {
    return localApi.getTimetable(payload, opts);
  },

  importTimetableFile(file: File, opts?: RequestOptions): Promise<TimetableImportResponse> {
    return localApi.importTimetableFile(file, opts);
  },

  async exportTimetableIcs(
    payload: IcsExportRequest,
    opts?: ExportIcsOptions,
  ): Promise<{ eventsCount: number; filename: string; icsText: string; blob: Blob }> {
    const result = await localApi.exportTimetableIcs(payload, opts);
    if (!opts?.skipDownload && typeof document !== "undefined") {
      downloadBlob(result.filename, result.blob, {
        textFallback: result.icsText,
        title: `导出日历文件：${result.filename}`,
      });
    }
    return result;
  },

  checkCourseConflicts(
    payload: CheckConflictsRequest,
    opts?: RequestOptions,
  ): Promise<CheckConflictsResponse> {
    return localApi.checkCourseConflicts(payload, opts);
  },

  // --- Data Management & Import Endpoints ---

  importInit(
    params: {
      term: string;
      completed_courses: File;
      curriculum_plan: File;
      graduation_requirements: File;
      pre_schedule: File;
      general_education: File;
    },
    opts?: RequestOptions,
  ): Promise<ImportStatusResponse> {
    return localApi.importInit(params, opts);
  },

  importPublicTerm(
    params: {
      term: string;
      overwrite?: boolean;
      pre_schedule?: File | null;
      general_education?: File | null;
    },
    opts?: RequestOptions,
  ): Promise<ImportStatusResponse> {
    return localApi.importPublicTerm(params, opts);
  },

  importPersonal(
    params: {
      completed_courses?: File | null;
      curriculum_plan?: File | null;
      graduation_requirements?: File | null;
    },
    opts?: RequestOptions,
  ): Promise<ImportStatusResponse> {
    return localApi.importPersonal(params, opts);
  },

  deletePublicTerm(
    payload: DeletePublicTermRequest,
    opts?: RequestOptions,
  ): Promise<ImportStatusResponse> {
    return localApi.deletePublicTerm(payload, opts);
  },

  getImportStatus(opts?: RequestOptions): Promise<ImportStatusResponse> {
    return localApi.getImportStatus(opts);
  },

  getImportReport(opts?: RequestOptions): Promise<ImportReportResponse> {
    return localApi.getImportReport(opts);
  },

  rebuildIndex(opts?: RequestOptions): Promise<RebuildIndexResponse> {
    return localApi.rebuildIndex(opts);
  },

  // --- Committed Courses & Semester Archive (Multi-Term) ---

  getCommitted(
    term?: string,
    opts?: RequestOptions & { allTerms?: boolean },
  ): Promise<CommittedCoursesResponse> {
    return localApi.getCommitted(term, opts);
  },

  upsertCommitted(
    payload: UpsertCommittedRequest,
    opts?: RequestOptions,
  ): Promise<CommittedCoursesResponse> {
    return localApi.upsertCommitted(payload, opts);
  },

  deleteCommitted(
    params: {
      term?: string;
      course_key?: string;
      course_keys?: string[];
      clear_term?: boolean;
    },
    opts?: RequestOptions,
  ): Promise<CommittedCoursesResponse> {
    return localApi.deleteCommitted(params, opts);
  },

  archiveCommitted(
    payload: ArchiveCommittedRequest,
    opts?: RequestOptions,
  ): Promise<ArchiveCommittedResponse> {
    return localApi.archiveCommitted(payload, opts);
  },

  // --- Completed Courses Workspace CRUD ---

  getCompleted(
    params?: CompletedQueryParams,
    opts?: RequestOptions,
  ): Promise<CompletedListResponse> {
    return localApi.getCompleted(params, opts);
  },

  createCompleted(
    payload: CreateCompletedCourseRequest,
    opts?: RequestOptions,
  ): Promise<CompletedMutationResponse> {
    return localApi.createCompleted(payload, opts);
  },

  updateCompleted(
    recordId: number,
    payload: UpdateCompletedCourseRequest,
    opts?: RequestOptions,
  ): Promise<CompletedMutationResponse> {
    return localApi.updateCompleted(recordId, payload, opts);
  },

  deleteCompleted(
    recordId: number,
    opts?: RequestOptions,
  ): Promise<DeleteCompletedCourseResponse> {
    return localApi.deleteCompleted(recordId, opts);
  },

  // --- Graduation Manual Editing & Custom Buckets ---

  updateGraduationRequirement(
    payload: PatchGraduationRequirementRequest,
    opts?: RequestOptions,
  ): Promise<GraduationProgressResponse> {
    return localApi.updateGraduationRequirement(payload, opts);
  },

  createGraduationRequirement(
    payload: CreateGraduationRequirementRequest,
    opts?: RequestOptions,
  ): Promise<GraduationProgressResponse> {
    return localApi.createGraduationRequirement(payload, opts);
  },

  deleteGraduationRequirement(
    requirementName: string,
    selectedCourses?: CourseSelectionInput[],
    opts?: RequestOptions,
  ): Promise<GraduationProgressResponse> {
    return localApi.deleteGraduationRequirement(requirementName, selectedCourses, opts);
  },

  resetGraduationRequirements(
    payload?: ResetGraduationRequirementsRequest,
    opts?: RequestOptions,
  ): Promise<GraduationProgressResponse> {
    return localApi.resetGraduationRequirements(payload, opts);
  },

  // --- Pure-Web Local Snapshot, Storage & Catalog Update ---

  exportPersonalSnapshot(
    clientState?: ShikeSnapshotClientState,
    opts?: RequestOptions,
  ): Promise<ShikePersonalSnapshot> {
    return localApi.exportPersonalSnapshot(clientState, opts);
  },

  importPersonalSnapshot(
    payload: unknown,
    opts?: RequestOptions,
  ): Promise<PersonalSnapshotImportSummary> {
    return localApi.importPersonalSnapshot(payload, opts);
  },

  resetPublicOverlay(opts?: RequestOptions): Promise<ImportStatusResponse> {
    return localApi.resetPublicOverlay(opts);
  },

  clearPersonalDatabase(opts?: RequestOptions): Promise<{ ok: true; rebuild_ms: number }> {
    return localApi.clearPersonalDatabase(opts);
  },

  getStorageSummary(opts?: RequestOptions): Promise<WebStorageSummary> {
    return localApi.getStorageSummary(opts);
  },

  checkCatalogUpdate(opts?: RequestOptions): Promise<CatalogUpdateCheckResult> {
    return localApi.checkCatalogUpdate(opts);
  },

  applyCatalogUpdate(
    opts?: RequestOptions,
  ): Promise<{ updated: boolean; catalog_hash: string; rebuild_ms: number }> {
    return localApi.applyCatalogUpdate(opts);
  },
};
