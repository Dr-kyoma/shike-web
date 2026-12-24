import type { RecentViewedCourse, WorkspaceId } from "@/api/types";
import { MAX_RECENT_ITEMS, STORAGE_KEYS, TOTAL_WEEKS } from "@/utils/constants";
import {
  applyThemeToDocument,
  persistTheme,
  readStoredTheme,
  type ThemeMode,
} from "@/utils/theme";
import {
  createDefaultSearchFilters,
  loadInitialResultView,
  loadInitialSelectedSort,
  loadInitialTimetableMobileView,
  loadInitialWeek,
  loadInitialWorkspace,
  loadRecentSearches,
  loadRecentViewed,
  shouldAutoOpenNotice,
} from "../planStorage";
import type { PlannerSliceCreator, UiSlice } from "../types";

const initialTheme = readStoredTheme();
const initialWeekState = loadInitialWeek();
const initialAutoOpenNotice = shouldAutoOpenNotice();

function syncWorkspaceHash(ws: WorkspaceId): void {
  if (typeof window === "undefined") return;
  const targetHash = `#${ws}`;
  if (window.location.hash !== targetHash) {
    try {
      window.history.replaceState(
        { workspace: ws },
        "",
        `${window.location.pathname}${window.location.search}${targetHash}`,
      );
    } catch {
      window.location.hash = targetHash;
    }
  }
}

export const createUiSlice: PlannerSliceCreator<UiSlice> = (set, get) => ({
  workspace: loadInitialWorkspace(),
  resultView: loadInitialResultView(),
  timetableMobileView: loadInitialTimetableMobileView(),
  selectedWeek: initialWeekState.week,
  timetableAllWeeks: initialWeekState.allWeeks,
  timetableShowPlanOverlay: true,
  selectedFilterText: "",
  selectedStatusFilter: "all",
  selectedSort: loadInitialSelectedSort(),
  theme: initialTheme,
  effectiveTheme: applyThemeToDocument(initialTheme),
  commandPaletteOpen: false,
  noticeOpen: initialAutoOpenNotice,
  noticeMandatory: initialAutoOpenNotice,
  manualOpen: false,
  manualSection: "quickstart",
  selectedRailOpen: false,
  mobileNavOpen: false,
  mobileMoreOpen: false,
  exportPreview: null,
  pwaUpdateAvailable: false,
  catalogUpdateAvailable: false,
  catalogUpdateInfo: null,

  searchFilters: createDefaultSearchFilters(),
  searchNonce: 0,
  hoveredCourse: null,
  detailOpen: false,
  detailCourseCode: null,
  detailFallbackRow: null,

  recentSearches: loadRecentSearches(),
  recentViewed: loadRecentViewed(),
  toasts: [],

  setWorkspace: (ws, options) => {
    set({ workspace: ws, mobileNavOpen: false, mobileMoreOpen: false });
    try {
      localStorage.setItem(STORAGE_KEYS.WORKSPACE, ws);
    } catch {
      // ignore
    }
    if (options?.syncUrl !== false) syncWorkspaceHash(ws);
    if (ws === "timetable") void get().refreshTimetable();
    else if (ws === "graduation") void get().refreshGraduation();
    else if (ws === "completed") void get().refreshCompleted();
  },

  setResultView: (view) => {
    set({ resultView: view });
    try {
      localStorage.setItem(STORAGE_KEYS.RESULT_VIEW, view);
    } catch {
      // ignore
    }
  },

  setTimetableMobileView: (mode) => {
    set({ timetableMobileView: mode });
    try {
      localStorage.setItem(STORAGE_KEYS.TIMETABLE_MOBILE_VIEW, mode);
    } catch {
      // ignore
    }
  },

  setSelectedWeek: (week) => {
    const clamped = Math.min(TOTAL_WEEKS, Math.max(1, Math.round(week) || 1));
    set({ selectedWeek: clamped, timetableAllWeeks: false });
    try {
      localStorage.setItem(STORAGE_KEYS.TIMETABLE_WEEK, String(clamped));
    } catch {
      // ignore
    }
  },

  setTimetableAllWeeks: (allWeeks) => {
    set({ timetableAllWeeks: allWeeks });
    try {
      localStorage.setItem(
        STORAGE_KEYS.TIMETABLE_WEEK,
        allWeeks ? "0" : String(get().selectedWeek),
      );
    } catch {
      // ignore
    }
  },

  setTimetableShowPlanOverlay: (show) => {
    set({ timetableShowPlanOverlay: show });
    void get().refreshTimetable();
  },

  setSelectedFilterText: (text) => set({ selectedFilterText: text }),
  setSelectedStatusFilter: (status) => set({ selectedStatusFilter: status }),

  setSelectedSort: (sort) => {
    set({ selectedSort: sort });
    try {
      localStorage.setItem(STORAGE_KEYS.SELECTED_SORT, sort);
    } catch {
      // ignore
    }
  },

  setTheme: (mode) => {
    persistTheme(mode);
    set({ theme: mode, effectiveTheme: applyThemeToDocument(mode) });
  },

  cycleTheme: () => {
    const current = get().theme;
    const next: ThemeMode =
      current === "system" ? "light" : current === "light" ? "dark" : "system";
    get().setTheme(next);
  },

  setCommandPaletteOpen: (open) => {
    if (open && get().noticeOpen && get().noticeMandatory) return;
    set({ commandPaletteOpen: open });
  },
  openNotice: (mandatory = false) =>
    set({
      noticeOpen: true,
      noticeMandatory: Boolean(mandatory),
      ...(mandatory
        ? {
            commandPaletteOpen: false,
            manualOpen: false,
            mobileNavOpen: false,
            mobileMoreOpen: false,
            selectedRailOpen: false,
          }
        : {}),
    }),
  closeNotice: () => set({ noticeOpen: false, noticeMandatory: false }),
  setNoticeOpen: (open, mandatory = false) =>
    set({
      noticeOpen: open,
      noticeMandatory: open ? Boolean(mandatory) : false,
    }),
  openManual: (section) => {
    if (get().noticeOpen && get().noticeMandatory) return;
    set((state) => ({
      manualOpen: true,
      mobileNavOpen: false,
      mobileMoreOpen: false,
      manualSection: section ? section : state.manualSection || "quickstart",
    }));
  },
  closeManual: () => set({ manualOpen: false }),
  setSelectedRailOpen: (open) => {
    if (open && get().noticeOpen && get().noticeMandatory) return;
    set((state) => ({
      selectedRailOpen: open,
      mobileMoreOpen: open ? false : state.mobileMoreOpen,
    }));
  },
  setMobileNavOpen: (open) => {
    if (open && get().noticeOpen && get().noticeMandatory) return;
    set({ mobileNavOpen: open });
  },
  setMobileMoreOpen: (open) => {
    if (open && get().noticeOpen && get().noticeMandatory) return;
    set((state) => ({
      mobileMoreOpen: open,
      selectedRailOpen: open ? false : state.selectedRailOpen,
    }));
  },
  openExportPreview: (payload) => set({ exportPreview: payload }),
  closeExportPreview: () => set({ exportPreview: null }),
  setPwaUpdateAvailable: (available) => set({ pwaUpdateAvailable: available }),
  setCatalogUpdateAvailable: (available, info = null) =>
    set({ catalogUpdateAvailable: available, catalogUpdateInfo: available ? info : null }),

  setSearchFilters: (patch) => {
    set((state) => ({
      searchFilters: {
        ...state.searchFilters,
        ...patch,
        page: patch.page !== undefined ? patch.page : 1,
      },
    }));
  },

  resetSearchFilters: () => {
    set((state) => ({
      searchFilters: createDefaultSearchFilters(),
      searchNonce: state.searchNonce + 1,
    }));
  },

  triggerSearchRefresh: () => set((state) => ({ searchNonce: state.searchNonce + 1 })),

  jumpToGapFill: (categoryNorm) => {
    const cleanCategory = categoryNorm.trim();
    const base = createDefaultSearchFilters();
    set((state) => ({
      searchFilters: {
        ...base,
        category_norm: cleanCategory ? [cleanCategory] : [],
        is_completed: false,
        is_offered_this_term: true,
        hide_conflicts: true,
        page: 1,
      },
      searchNonce: state.searchNonce + 1,
    }));
    get().setWorkspace("search");
    get().pushToast(
      `已定位「${cleanCategory || "未分类"}」补差课（未修 · 本学期开课 · 无时间冲突）`,
      "success",
    );
  },

  setHoveredCourse: (course) => set({ hoveredCourse: course }),

  openCourseDetail: (courseCode, row = null) => {
    const code = courseCode.trim();
    if (!code) return;
    set({ detailOpen: true, detailCourseCode: code, detailFallbackRow: row });
    get().addRecentViewed(code, row?.course_name || "");
  },

  closeCourseDetail: () => set({ detailOpen: false }),

  addRecentSearch: (keyword) => {
    const text = keyword.trim();
    if (!text) return;
    const next = [text, ...get().recentSearches.filter((k) => k !== text)].slice(0, MAX_RECENT_ITEMS);
    set({ recentSearches: next });
    try {
      localStorage.setItem(STORAGE_KEYS.RECENT_SEARCHES, JSON.stringify(next));
    } catch {
      // ignore
    }
  },

  clearRecentSearches: () => {
    set({ recentSearches: [] });
    try {
      localStorage.removeItem(STORAGE_KEYS.RECENT_SEARCHES);
    } catch {
      // ignore
    }
  },

  addRecentViewed: (code, name) => {
    const cleanCode = code.trim();
    if (!cleanCode) return;
    const item: RecentViewedCourse = { code: cleanCode, name: name.trim() };
    const next = [item, ...get().recentViewed.filter((x) => x.code !== cleanCode)].slice(
      0,
      MAX_RECENT_ITEMS,
    );
    set({ recentViewed: next });
    try {
      localStorage.setItem(STORAGE_KEYS.RECENT_VIEWED, JSON.stringify(next));
    } catch {
      // ignore
    }
  },

  clearRecentViewed: () => {
    set({ recentViewed: [] });
    try {
      localStorage.removeItem(STORAGE_KEYS.RECENT_VIEWED);
    } catch {
      // ignore
    }
  },

  pushToast: (message, type = "info", durationMs = 3200) => {
    const trimmed = message.trim();
    if (!trimmed) return;
    const id = `toast_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, message: trimmed, type, durationMs }],
    }));
  },

  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },
});
