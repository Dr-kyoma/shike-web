import type { StateCreator } from "zustand";
import type {
  ArchiveCommittedResponse,
  ArchiveCourseItemInput,
  CommittedCourseItem,
  CommittedTermSummary,
  CompletedListResponse,
  CompletedMutationResponse,
  CompletedQueryParams,
  CompletedSummary,
  ConflictStatusItem,
  CoursePlan,
  CourseSearchRow,
  CourseSelectionInput,
  CreateCompletedCourseRequest,
  CreateGraduationRequirementRequest,
  DeleteCompletedCourseResponse,
  FilterOptionsData,
  GraduationProgressData,
  HealthResponse,
  PatchGraduationRequirementRequest,
  RecentViewedCourse,
  ResultViewMode,
  SearchFilterState,
  SelectedCourseItem,
  SelectedSortMode,
  SelectedStatusFilter,
  ShikeSnapshotClientState,
  TermSourceSummary,
  TimetableData,
  UpdateCompletedCourseRequest,
  WorkspaceId,
} from "@/api/types";
import type { ToastItem, ToastType } from "@/components/common/ToastViewport";
import type { ExportPreviewPayload } from "@/utils/export";
import type { ThemeMode } from "@/utils/theme";
import type { TermPlanBucket } from "./planStorage";

export type { TermPlanBucket } from "./planStorage";

export type TimetableMobileViewMode = "day" | "grid";

export interface CatalogUpdateBannerInfo {
  remoteHash: string;
  remoteGeneratedAt?: string;
}

export interface PlanSnapshot {
  selectedCourses: SelectedCourseItem[];
  timetableCourses: SelectedCourseItem[];
  creditLimit: number;
}

export interface PlanSlice {
  plans: CoursePlan[];
  activePlanId: string;
  termPlans: Record<string, TermPlanBucket>;
  plansBoundTerm: string;
  historyPast: Record<string, PlanSnapshot[]>;
  historyFuture: Record<string, PlanSnapshot[]>;

  getActivePlan: () => CoursePlan;
  getTermPlanCourses: (term: string) => SelectedCourseItem[];
  isSelected: (rowOrKey: string | CourseSelectionInput) => boolean;
  isInTimetable: (rowOrKey: string | CourseSelectionInput) => boolean;
  canUndo: () => boolean;
  canRedo: () => boolean;

  bindPlansToTerm: (term: string) => void;
  switchTermPlans: (nextTerm: string) => void;
  switchPlan: (planId: string) => void;
  createPlan: (name?: string) => CoursePlan;
  renamePlan: (planId: string, name: string) => void;
  duplicatePlan: (planId?: string) => CoursePlan | null;
  deletePlan: (planId: string) => boolean;

  toggleSelected: (row: CourseSelectionInput) => boolean;
  addSelected: (row: CourseSelectionInput) => void;
  removeSelected: (key: string) => boolean;
  toggleActualSelected: (key: string) => void;
  syncCommittedToActivePlan: (items: CommittedCourseItem[]) => void;
  pruneCoursesFromActivePlan: (
    keysToRemove: Set<string>,
    options?: { clearUncommitted?: boolean; committedKeys?: Set<string> },
  ) => number;
  pruneCoursesFromTermPlans: (
    term: string,
    keysToRemove: Set<string>,
    options?: { clearUncommitted?: boolean; committedKeys?: Set<string> },
  ) => number;
  toggleTimetable: (rowOrKey: string | CourseSelectionInput) => boolean;
  addAllSelectedToTimetable: () => number;
  clearTimetable: () => number;
  clearSelected: () => number;
  importCoursesToPlan: (
    courses: CourseSelectionInput[],
    options?: { addToTimetable?: boolean; replaceTimetable?: boolean },
  ) => number;
  setCreditLimit: (limit: number) => void;
  undo: () => void;
  redo: () => void;
  importBackupPayload: (payload: unknown) => { count: number; mode: "v1" | "v2" };
  applySnapshotClientState: (clientState: ShikeSnapshotClientState | null | undefined) => number;
}

export interface UiSlice {
  workspace: WorkspaceId;
  resultView: ResultViewMode;
  timetableMobileView: TimetableMobileViewMode;
  selectedWeek: number;
  timetableAllWeeks: boolean;
  timetableShowPlanOverlay: boolean;
  selectedFilterText: string;
  selectedStatusFilter: SelectedStatusFilter;
  selectedSort: SelectedSortMode;
  theme: ThemeMode;
  effectiveTheme: "light" | "dark";
  commandPaletteOpen: boolean;
  noticeOpen: boolean;
  noticeMandatory: boolean;
  manualOpen: boolean;
  manualSection: string;
  selectedRailOpen: boolean;
  mobileNavOpen: boolean;
  mobileMoreOpen: boolean;
  exportPreview: ExportPreviewPayload | null;
  pwaUpdateAvailable: boolean;
  catalogUpdateAvailable: boolean;
  catalogUpdateInfo: CatalogUpdateBannerInfo | null;

  searchFilters: SearchFilterState;
  searchNonce: number;
  hoveredCourse: CourseSearchRow | SelectedCourseItem | null;
  detailOpen: boolean;
  detailCourseCode: string | null;
  detailFallbackRow: CourseSearchRow | SelectedCourseItem | null;

  recentSearches: string[];
  recentViewed: RecentViewedCourse[];
  toasts: ToastItem[];

  setWorkspace: (ws: WorkspaceId, options?: { syncUrl?: boolean }) => void;
  setResultView: (view: ResultViewMode) => void;
  setTimetableMobileView: (mode: TimetableMobileViewMode) => void;
  setSelectedWeek: (week: number) => void;
  setTimetableAllWeeks: (allWeeks: boolean) => void;
  setTimetableShowPlanOverlay: (show: boolean) => void;
  setSelectedFilterText: (text: string) => void;
  setSelectedStatusFilter: (status: SelectedStatusFilter) => void;
  setSelectedSort: (sort: SelectedSortMode) => void;
  setTheme: (mode: ThemeMode) => void;
  cycleTheme: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  openNotice: (mandatory?: boolean) => void;
  closeNotice: () => void;
  setNoticeOpen: (open: boolean, mandatory?: boolean) => void;
  openManual: (section?: string) => void;
  closeManual: () => void;
  setSelectedRailOpen: (open: boolean) => void;
  setMobileNavOpen: (open: boolean) => void;
  setMobileMoreOpen: (open: boolean) => void;
  openExportPreview: (payload: ExportPreviewPayload) => void;
  closeExportPreview: () => void;
  setPwaUpdateAvailable: (available: boolean) => void;
  setCatalogUpdateAvailable: (available: boolean, info?: CatalogUpdateBannerInfo | null) => void;

  setSearchFilters: (patch: Partial<SearchFilterState>) => void;
  resetSearchFilters: () => void;
  triggerSearchRefresh: () => void;
  jumpToGapFill: (categoryNorm: string) => void;
  setHoveredCourse: (course: CourseSearchRow | SelectedCourseItem | null) => void;
  openCourseDetail: (
    courseCode: string,
    row?: CourseSearchRow | SelectedCourseItem | null,
  ) => void;
  closeCourseDetail: () => void;

  addRecentSearch: (keyword: string) => void;
  clearRecentSearches: () => void;
  addRecentViewed: (code: string, name: string) => void;
  clearRecentViewed: () => void;

  pushToast: (message: string, type?: ToastType, durationMs?: number) => void;
  dismissToast: (id: string) => void;
}

export interface ServerSlice {
  health: HealthResponse | null;
  healthLatencyMs: number | null;
  healthError: string | null;
  terms: string[];
  termDetails: TermSourceSummary[];
  currentTerm: string;
  filterOptions: FilterOptionsData | null;
  timetableData: TimetableData | null;
  timetableLoading: boolean;
  graduationData: GraduationProgressData | null;
  graduationLoading: boolean;
  conflictMap: Record<string, ConflictStatusItem>;
  dataRevision: number;

  bootstrap: () => Promise<void>;
  refreshHealth: () => Promise<void>;
  refreshTerms: () => Promise<void>;
  switchTerm: (term: string) => Promise<void>;
  refreshFilterOptions: () => Promise<void>;
  refreshTimetable: () => Promise<void>;
  refreshGraduation: () => Promise<void>;
  refreshConflicts: (candidates?: CourseSelectionInput[]) => Promise<void>;
  notifyDatabaseMutated: () => Promise<void>;
}

export interface AcademicSlice {
  committedCourses: CommittedCourseItem[];
  committedTerm: string;
  committedTermsSummary: CommittedTermSummary[];
  committedLoading: boolean;
  completedData: CompletedListResponse | null;
  completedSummary: CompletedSummary | null;
  completedLoading: boolean;
  lastCompletedParams: CompletedQueryParams | undefined;
  archiveModalOpen: boolean;

  setArchiveModalOpen: (open: boolean) => void;
  isCommitted: (rowOrKey: string | CourseSelectionInput) => boolean;
  refreshCommitted: (term?: string) => Promise<CommittedCourseItem[]>;
  toggleCommitted: (
    rowOrKey: string | CourseSelectionInput,
    options?: { syncTimetable?: boolean },
  ) => Promise<boolean>;
  commitAllInPlan: () => Promise<number>;
  uncommitCourses: (keys: string[], term?: string) => Promise<void>;
  removeCommittedCourse: (term: string, courseKey: string) => Promise<void>;
  archiveSemesterCourses: (payload: {
    term: string;
    items: ArchiveCourseItemInput[];
    clearUncommittedInPlan?: boolean;
  }) => Promise<ArchiveCommittedResponse>;

  refreshCompleted: (params?: CompletedQueryParams) => Promise<CompletedListResponse | null>;
  createCompletedCourse: (
    payload: CreateCompletedCourseRequest,
  ) => Promise<CompletedMutationResponse>;
  updateCompletedCourse: (
    recordId: number,
    payload: UpdateCompletedCourseRequest,
  ) => Promise<CompletedMutationResponse>;
  deleteCompletedCourse: (recordId: number) => Promise<DeleteCompletedCourseResponse>;

  updateGraduationRequirement: (
    payload: Omit<PatchGraduationRequirementRequest, "selected_courses">,
  ) => Promise<GraduationProgressData>;
  createGraduationRequirement: (
    payload: Omit<CreateGraduationRequirementRequest, "selected_courses">,
  ) => Promise<GraduationProgressData>;
  deleteGraduationRequirement: (requirementName: string) => Promise<GraduationProgressData>;
  resetGraduationRequirements: (
    requirementName?: string | null,
  ) => Promise<GraduationProgressData>;
}

export type PlannerState = PlanSlice & UiSlice & ServerSlice & AcademicSlice;
export type PlannerSliceCreator<T> = StateCreator<PlannerState, [], [], T>;
