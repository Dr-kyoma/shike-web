import { api, ApiError } from "@/api/client";
import type {
  CommittedCourseItem,
  CommittedCourseUpsertInput,
  CourseSelectionInput,
  SelectedCourseItem,
} from "@/api/types";
import { courseCategory, courseKey, valueText } from "@/utils/course";
import { normalizeSelectedCourse } from "../planStorage";
import type { AcademicSlice, PlannerSliceCreator } from "../types";

function toCommittedUpsertInput(course: SelectedCourseItem): CommittedCourseUpsertInput {
  return {
    course_key: course.key,
    key: course.key,
    offering_id: course.offering_id,
    course_code: course.course_code,
    course_name: course.course_name,
    credits: course.credits,
    category_raw: course.category_raw || course.category || courseCategory(course),
    category_norm: course.category_norm || courseCategory(course),
    teacher: course.teacher,
    class_name: course.class_name,
    time_raw: course.time_raw,
    location: course.location,
    source: course.source,
    is_online: course.is_online,
    is_required: course.is_required,
    manual_id: course.manual_id || undefined,
  };
}

function makeOptimisticCommittedItem(
  course: SelectedCourseItem,
  term: string,
): CommittedCourseItem {
  const now = new Date().toISOString();
  return {
    id: -Date.now(),
    term,
    course_key: course.key,
    offering_id: course.offering_id,
    course_code: course.course_code,
    course_name: course.course_name,
    credits: course.credits,
    category_raw: course.category_raw || course.category || courseCategory(course),
    category_norm: course.category_norm || courseCategory(course),
    teacher: course.teacher,
    class_name: course.class_name,
    time_raw: course.time_raw,
    location: course.location,
    source: course.source,
    is_online: course.is_online,
    is_required: course.is_required,
    created_at: now,
    updated_at: now,
  };
}

export const createAcademicSlice: PlannerSliceCreator<AcademicSlice> = (set, get) => ({
  committedCourses: [],
  committedTerm: "",
  committedTermsSummary: [],
  committedLoading: false,
  completedData: null,
  completedSummary: null,
  completedLoading: false,
  lastCompletedParams: undefined,
  archiveModalOpen: false,

  setArchiveModalOpen: (open) => set({ archiveModalOpen: open }),

  isCommitted: (rowOrKey) => {
    const key = typeof rowOrKey === "string" ? rowOrKey : courseKey(rowOrKey);
    if (!key) return false;
    return get().committedCourses.some((item) => item.course_key === key);
  },

  refreshCommitted: async (term) => {
    const targetTerm = (term ?? get().currentTerm).trim();
    set({ committedLoading: true });
    try {
      const res = await api.getCommitted(targetTerm || undefined);
      const currentTerm = get().currentTerm.trim();
      const isForCurrentTerm = !targetTerm || !currentTerm || targetTerm === currentTerm;
      set((state) => ({
        committedTermsSummary: res.committed_terms_summary ?? state.committedTermsSummary,
        committedLoading: false,
        ...(isForCurrentTerm
          ? {
              committedCourses: res.items || [],
              committedTerm: res.term || targetTerm,
            }
          : {}),
      }));
      if (isForCurrentTerm) {
        get().syncCommittedToActivePlan(res.items || []);
      }
      return res.items || [];
    } catch {
      set({ committedLoading: false });
      return get().committedCourses;
    }
  },

  toggleCommitted: async (rowOrKey, options) => {
    const key = typeof rowOrKey === "string" ? rowOrKey : courseKey(rowOrKey);
    if (!key) return false;

    const activePlan = get().getActivePlan();
    const existingInPlan = activePlan.selectedCourses.find((c) => c.key === key);
    const resolvedCourse: SelectedCourseItem | null =
      existingInPlan ||
      (typeof rowOrKey === "object" ? normalizeSelectedCourse(rowOrKey as CourseSelectionInput) : null);

    const currentlyCommitted = get().isCommitted(key);
    const prevCommitted = get().committedCourses;
    const term = get().currentTerm || get().committedTerm || "";

    if (currentlyCommitted) {
      const nextOptimistic = prevCommitted.filter((c) => c.course_key !== key);
      set({ committedCourses: nextOptimistic });
      get().syncCommittedToActivePlan(nextOptimistic);
      try {
        const res = await api.deleteCommitted({ term: term || undefined, course_key: key });
        set((state) => ({
          committedCourses: res.items,
          committedTerm: res.term,
          committedTermsSummary: res.committed_terms_summary ?? state.committedTermsSummary,
          searchNonce: state.searchNonce + 1,
          dataRevision: state.dataRevision + 1,
        }));
        get().syncCommittedToActivePlan(res.items);
        void get().refreshGraduation();
        return false;
      } catch (err) {
        set({ committedCourses: prevCommitted });
        get().syncCommittedToActivePlan(prevCommitted);
        get().pushToast(err instanceof ApiError ? err.message : "取消正式选定失败", "error");
        return true;
      }
    }

    if (!resolvedCourse) return false;
    if (!existingInPlan) {
      get().addSelected(resolvedCourse);
    }
    if (options?.syncTimetable && !get().isInTimetable(key)) {
      get().toggleTimetable(resolvedCourse);
    }

    const optimistic = [...prevCommitted, makeOptimisticCommittedItem(resolvedCourse, term)];
    set({ committedCourses: optimistic });
    get().syncCommittedToActivePlan(optimistic);

    try {
      const res = await api.upsertCommitted({
        term: term || undefined,
        courses: [toCommittedUpsertInput(resolvedCourse)],
      });
      set((state) => ({
        committedCourses: res.items,
        committedTerm: res.term,
        committedTermsSummary: res.committed_terms_summary ?? state.committedTermsSummary,
        searchNonce: state.searchNonce + 1,
        dataRevision: state.dataRevision + 1,
      }));
      get().syncCommittedToActivePlan(res.items);
      void get().refreshGraduation();
      return true;
    } catch (err) {
      set({ committedCourses: prevCommitted });
      get().syncCommittedToActivePlan(prevCommitted);
      get().pushToast(err instanceof ApiError ? err.message : "保存正式选定失败", "error");
      return false;
    }
  },

  commitAllInPlan: async () => {
    const plan = get().getActivePlan();
    const committedSet = new Set(get().committedCourses.map((c) => c.course_key));
    const toCommit = plan.selectedCourses.filter((c) => !committedSet.has(c.key));
    if (toCommit.length === 0) return 0;

    const term = get().currentTerm || get().committedTerm || "";
    set({ committedLoading: true });
    try {
      const res = await api.upsertCommitted({
        term: term || undefined,
        courses: toCommit.map(toCommittedUpsertInput),
      });
      set((state) => ({
        committedCourses: res.items,
        committedTerm: res.term,
        committedTermsSummary: res.committed_terms_summary ?? state.committedTermsSummary,
        committedLoading: false,
        searchNonce: state.searchNonce + 1,
        dataRevision: state.dataRevision + 1,
      }));
      get().syncCommittedToActivePlan(res.items);
      void get().refreshGraduation();
      return toCommit.length;
    } catch (err) {
      set({ committedLoading: false });
      get().pushToast(err instanceof ApiError ? err.message : "批量转为正式选定失败", "error");
      return 0;
    }
  },

  uncommitCourses: async (keys, term) => {
    const cleanKeys = keys.map((k) => valueText(k).trim()).filter(Boolean);
    if (cleanKeys.length === 0) return;

    const currentTerm = get().currentTerm.trim();
    const targetTerm = (term ?? currentTerm ?? get().committedTerm).trim();
    const isForCurrentTerm = !currentTerm || !targetTerm || targetTerm === currentTerm;
    const keySet = new Set(cleanKeys);
    const prev = get().committedCourses;
    if (isForCurrentTerm) {
      set({ committedCourses: prev.filter((c) => !keySet.has(c.course_key)) });
    }

    try {
      const res = await api.deleteCommitted({
        term: targetTerm || undefined,
        course_keys: cleanKeys,
      });
      set((state) => ({
        committedTermsSummary: res.committed_terms_summary ?? state.committedTermsSummary,
        searchNonce: state.searchNonce + 1,
        dataRevision: state.dataRevision + 1,
        ...(isForCurrentTerm
          ? {
              committedCourses: res.items,
              committedTerm: res.term,
            }
          : {}),
      }));
      void get().refreshGraduation();
    } catch {
      if (isForCurrentTerm) {
        set({ committedCourses: prev });
      }
    }
  },

  removeCommittedCourse: async (term, courseKeyToRemove) => {
    const cleanTerm = term.trim();
    const cleanKey = valueText(courseKeyToRemove).trim();
    if (!cleanKey) return;

    const res = await api.deleteCommitted({
      term: cleanTerm || undefined,
      course_key: cleanKey,
    });

    const currentTerm = get().currentTerm.trim();
    const resolvedTerm = (res.term || cleanTerm).trim();
    const isForCurrentTerm = !currentTerm || !resolvedTerm || resolvedTerm === currentTerm;

    set((state) => ({
      committedTermsSummary: res.committed_terms_summary ?? state.committedTermsSummary,
      searchNonce: state.searchNonce + 1,
      dataRevision: state.dataRevision + 1,
      ...(isForCurrentTerm
        ? {
            committedCourses: res.items || [],
            committedTerm: resolvedTerm,
          }
        : {}),
    }));

    get().pruneCoursesFromTermPlans(resolvedTerm || currentTerm, new Set([cleanKey]));

    const refreshes: Array<Promise<unknown>> = [get().refreshGraduation()];
    if (isForCurrentTerm) {
      refreshes.push(get().refreshTimetable());
    }
    await Promise.allSettled(refreshes);
  },

  archiveSemesterCourses: async ({ term, items, clearUncommittedInPlan = false }) => {
    const cleanTerm = term.trim() || get().currentTerm;
    const res = await api.archiveCommitted({
      term: cleanTerm || undefined,
      items,
      remove_from_committed: true,
    });

    const archivedKeys = new Set<string>();
    for (const item of items) {
      const k = (item.course_key || item.key || "").trim();
      if (k) archivedKeys.add(k);
    }

    const remainingCommittedKeys = new Set((res.committed_items || []).map((c) => c.course_key));
    const currentTerm = get().currentTerm.trim();
    const archivedTerm = (res.term || cleanTerm).trim();
    const isForCurrentTerm = !currentTerm || archivedTerm === currentTerm;

    set((state) => ({
      committedTermsSummary: res.committed_terms_summary ?? state.committedTermsSummary,
      ...(isForCurrentTerm
        ? {
            committedCourses: res.committed_items || [],
            committedTerm: archivedTerm,
          }
        : {}),
    }));

    get().pruneCoursesFromTermPlans(archivedTerm, archivedKeys, {
      clearUncommitted: clearUncommittedInPlan,
      committedKeys: remainingCommittedKeys,
    });

    await get().notifyDatabaseMutated();
    return res;
  },

  refreshCompleted: async (params) => {
    const effectiveParams = params !== undefined ? params : get().lastCompletedParams;
    set({ completedLoading: true, lastCompletedParams: effectiveParams });
    try {
      const res = await api.getCompleted(effectiveParams);
      set({
        completedData: res,
        completedSummary: res.summary,
        completedLoading: false,
      });
      return res;
    } catch {
      set({ completedLoading: false });
      return null;
    }
  },

  createCompletedCourse: async (payload) => {
    const res = await api.createCompleted(payload);
    set({ completedSummary: res.summary });
    await get().notifyDatabaseMutated();
    return res;
  },

  updateCompletedCourse: async (recordId, payload) => {
    const res = await api.updateCompleted(recordId, payload);
    set({ completedSummary: res.summary });
    await get().notifyDatabaseMutated();
    return res;
  },

  deleteCompletedCourse: async (recordId) => {
    const res = await api.deleteCompleted(recordId);
    set({ completedSummary: res.summary });
    await get().notifyDatabaseMutated();
    return res;
  },

  updateGraduationRequirement: async (payload) => {
    const selectedCourses = get().getActivePlan().selectedCourses;
    const res = await api.updateGraduationRequirement({
      ...payload,
      selected_courses: selectedCourses,
    });
    set({ graduationData: res.data });
    return res.data;
  },

  createGraduationRequirement: async (payload) => {
    const selectedCourses = get().getActivePlan().selectedCourses;
    const res = await api.createGraduationRequirement({
      ...payload,
      selected_courses: selectedCourses,
    });
    set({ graduationData: res.data });
    return res.data;
  },

  deleteGraduationRequirement: async (requirementName) => {
    const selectedCourses = get().getActivePlan().selectedCourses;
    const res = await api.deleteGraduationRequirement(requirementName, selectedCourses);
    set({ graduationData: res.data });
    return res.data;
  },

  resetGraduationRequirements: async (requirementName = null) => {
    const selectedCourses = get().getActivePlan().selectedCourses;
    const res = await api.resetGraduationRequirements({
      requirement_name: requirementName,
      selected_courses: selectedCourses,
    });
    set({ graduationData: res.data });
    return res.data;
  },
});
