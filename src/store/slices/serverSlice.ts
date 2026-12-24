import { api, ApiError } from "@/api/client";
import type { ConflictStatusItem } from "@/api/types";
import type { PlannerSliceCreator, ServerSlice } from "../types";

export const createServerSlice: PlannerSliceCreator<ServerSlice> = (set, get) => ({
  health: null,
  healthLatencyMs: null,
  healthError: null,
  terms: [],
  termDetails: [],
  currentTerm: "",
  filterOptions: null,
  timetableData: null,
  timetableLoading: false,
  graduationData: null,
  graduationLoading: false,
  conflictMap: {},
  dataRevision: 0,

  bootstrap: async () => {
    await Promise.allSettled([
      get().refreshHealth(),
      get().refreshTerms(),
      get().refreshFilterOptions(),
    ]);
    const resolvedTerm = get().currentTerm.trim();
    if (resolvedTerm) {
      get().bindPlansToTerm(resolvedTerm);
    }
    await get().refreshCommitted(resolvedTerm || undefined);
    await Promise.allSettled([
      get().refreshCompleted(),
      get().refreshTimetable(),
      get().refreshGraduation(),
    ]);

    // Non-blocking background check for newer published semester catalog
    try {
      const res = await api.checkCatalogUpdate();
      if (res.update_available) {
        get().setCatalogUpdateAvailable(true, {
          remoteHash: res.remote_hash,
          remoteGeneratedAt: res.remote_generated_at,
        });
      }
    } catch {
      // Offline or catalog-meta unavailable — silently continue with cached catalog
    }
  },

  refreshHealth: async () => {
    try {
      const { health, latencyMs } = await api.getHealth();
      set({
        health,
        healthLatencyMs: latencyMs,
        healthError: null,
        currentTerm: health.current_term || get().currentTerm,
      });
    } catch (err) {
      set({
        healthError: err instanceof Error ? err.message : "本地浏览器引擎初始化失败",
        healthLatencyMs: null,
      });
    }
  },

  refreshTerms: async () => {
    try {
      const res = await api.getTerms();
      set({
        terms: res.terms || [],
        termDetails: res.term_details || [],
        currentTerm: res.current_term || get().currentTerm,
      });
    } catch {
      // handled by health indicator
    }
  },

  switchTerm: async (term) => {
    const clean = term.trim();
    if (!clean || clean === get().currentTerm) return;
    try {
      const res = await api.setCurrentTerm(clean);
      get().switchTermPlans(res.current_term);
      set((state) => ({
        currentTerm: res.current_term,
        terms: res.terms || state.terms,
        termDetails: res.term_details || state.termDetails,
        committedCourses: [],
        committedTerm: res.current_term,
        dataRevision: state.dataRevision + 1,
        searchNonce: state.searchNonce + 1,
      }));
      const msText =
        typeof res.rebuild_ms === "number" ? `（本地索引 ${res.rebuild_ms.toFixed(1)} ms）` : "";
      get().pushToast(`已切换当前学期：${res.current_term}${msText}`, "success");
      await get().refreshCommitted(res.current_term);
      await Promise.allSettled([
        get().refreshHealth(),
        get().refreshFilterOptions(),
        get().refreshTimetable(),
        get().refreshGraduation(),
      ]);
    } catch (err) {
      get().pushToast(err instanceof ApiError ? err.message : "切换学期失败", "error");
    }
  },

  refreshFilterOptions: async () => {
    try {
      const res = await api.getFilterOptions();
      set({ filterOptions: res.data });
    } catch {
      // ignore if catalog still booting
    }
  },

  refreshTimetable: async () => {
    const plan = get().getActivePlan();
    const timetableKeys = new Set(plan.timetableCourses.map((c) => c.key));
    const previewCourses = get().timetableShowPlanOverlay
      ? plan.selectedCourses.filter((c) => !timetableKeys.has(c.key))
      : [];

    set({ timetableLoading: true });
    try {
      const res = await api.getTimetable({
        selected_courses: plan.timetableCourses,
        preview_courses: previewCourses,
      });
      set({ timetableData: res.data, timetableLoading: false });
    } catch {
      set({ timetableLoading: false });
    }
  },

  refreshGraduation: async () => {
    const plan = get().getActivePlan();
    set({ graduationLoading: true });
    try {
      const res = await api.getGraduationProgress(plan.selectedCourses);
      set({ graduationData: res.data, graduationLoading: false });
    } catch {
      set({ graduationLoading: false });
    }
  },

  refreshConflicts: async (candidates) => {
    const plan = get().getActivePlan();
    if (!candidates || candidates.length === 0) {
      set({ conflictMap: {} });
      return;
    }
    try {
      const res = await api.checkCourseConflicts({
        selected_courses: plan.selectedCourses,
        candidate_courses: candidates,
      });
      const nextMap: Record<string, ConflictStatusItem> = {};
      for (const item of res.data.statuses) {
        nextMap[item.key] = item;
      }
      set({ conflictMap: nextMap });
    } catch {
      // ignore transient failure
    }
  },

  notifyDatabaseMutated: async () => {
    set((state) => ({
      dataRevision: state.dataRevision + 1,
      searchNonce: state.searchNonce + 1,
    }));
    await Promise.allSettled([
      get().refreshHealth(),
      get().refreshTerms(),
      get().refreshFilterOptions(),
      get().refreshCommitted(),
      get().refreshCompleted(),
      get().refreshTimetable(),
      get().refreshGraduation(),
    ]);
  },
});
