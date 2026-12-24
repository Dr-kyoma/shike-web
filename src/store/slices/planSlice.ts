import type { CoursePlan } from "@/api/types";
import { DEFAULT_CREDIT_LIMIT, MAX_HISTORY_STEPS } from "@/utils/constants";
import { courseKey } from "@/utils/course";
import { parseBackupPayload } from "../planBackup";
import { mergeCommittedIntoPlan, snapshotOf } from "../planHelpers";
import {
  createFreshTermBucket,
  createPlanId,
  loadInitialTermPlans,
  normalizeSelectedCourse,
  persistTermPlans,
  sanitizeTermBucket,
  type TermPlanBucket,
} from "../planStorage";
import type { PlannerSliceCreator, PlanSlice } from "../types";

const initialPlans = loadInitialTermPlans();

export const createPlanSlice: PlannerSliceCreator<PlanSlice> = (set, get) => {
  const syncAfterPlanChange = () => {
    void get().refreshTimetable();
    if (get().workspace === "graduation" || get().graduationData) {
      void get().refreshGraduation();
    }
  };

  const persistActiveBucket = (
    nextPlans: CoursePlan[],
    nextActivePlanId: string,
  ): Record<string, TermPlanBucket> => {
    const state = get();
    const boundTerm = (state.plansBoundTerm || state.currentTerm).trim();
    const nextTermPlans = boundTerm
      ? {
          ...state.termPlans,
          [boundTerm]: { plans: nextPlans, activePlanId: nextActivePlanId },
        }
      : state.termPlans;
    persistTermPlans(nextTermPlans, boundTerm, nextPlans, nextActivePlanId);
    return nextTermPlans;
  };

  const commitPlanMutation = (
    mutator: (plan: CoursePlan) => CoursePlan,
    recordHistory = true,
  ) => {
    const state = get();
    const active = state.getActivePlan();
    const updated = { ...mutator(active), updatedAt: new Date().toISOString() };
    const nextPlans = state.plans.map((p) => (p.id === active.id ? updated : p));
    const nextTermPlans = persistActiveBucket(nextPlans, state.activePlanId);

    const nextPast = { ...state.historyPast };
    const nextFuture = { ...state.historyFuture };
    if (recordHistory) {
      nextPast[active.id] = [...(nextPast[active.id] || []), snapshotOf(active)].slice(
        -MAX_HISTORY_STEPS,
      );
      nextFuture[active.id] = [];
    }

    set({
      plans: nextPlans,
      termPlans: nextTermPlans,
      historyPast: nextPast,
      historyFuture: nextFuture,
    });
    syncAfterPlanChange();
  };

  return {
    plans: initialPlans.plans,
    activePlanId: initialPlans.activePlanId,
    termPlans: initialPlans.termPlans,
    plansBoundTerm: initialPlans.plansBoundTerm,
    historyPast: {},
    historyFuture: {},

    getActivePlan: () => {
      const { plans, activePlanId } = get();
      return plans.find((p) => p.id === activePlanId) || plans[0];
    },

    getTermPlanCourses: (term) => {
      const state = get();
      const cleanTerm = term.trim();
      const boundTerm = (state.plansBoundTerm || state.currentTerm).trim();
      if (!cleanTerm || cleanTerm === boundTerm) {
        return state.getActivePlan().selectedCourses;
      }
      const bucket = state.termPlans[cleanTerm];
      if (!bucket || bucket.plans.length === 0) return [];
      const active = bucket.plans.find((p) => p.id === bucket.activePlanId) || bucket.plans[0];
      return active ? active.selectedCourses : [];
    },

    isSelected: (rowOrKey) => {
      const key = typeof rowOrKey === "string" ? rowOrKey : courseKey(rowOrKey);
      return get().getActivePlan().selectedCourses.some((c) => c.key === key);
    },

    isInTimetable: (rowOrKey) => {
      const key = typeof rowOrKey === "string" ? rowOrKey : courseKey(rowOrKey);
      return get().getActivePlan().timetableCourses.some((c) => c.key === key);
    },

    canUndo: () => (get().historyPast[get().activePlanId]?.length ?? 0) > 0,
    canRedo: () => (get().historyFuture[get().activePlanId]?.length ?? 0) > 0,

    bindPlansToTerm: (term) => {
      const cleanTerm = term.trim();
      if (!cleanTerm) return;
      const state = get();

      // Already bound to this term -> just ensure termPlans map is synced
      if (state.plansBoundTerm === cleanTerm) {
        const synced: Record<string, TermPlanBucket> = {
          ...state.termPlans,
          [cleanTerm]: { plans: state.plans, activePlanId: state.activePlanId },
        };
        persistTermPlans(synced, cleanTerm, state.plans, state.activePlanId);
        set({ termPlans: synced });
        return;
      }

      // First-time load migrating legacy v2/v1 global plans into initial currentTerm
      if (!state.plansBoundTerm) {
        const existing = state.termPlans[cleanTerm];
        const bucket: TermPlanBucket = existing
          ? existing
          : { plans: state.plans, activePlanId: state.activePlanId };
        const nextTermPlans: Record<string, TermPlanBucket> = {
          ...state.termPlans,
          [cleanTerm]: bucket,
        };
        persistTermPlans(nextTermPlans, cleanTerm, bucket.plans, bucket.activePlanId);
        set({
          termPlans: nextTermPlans,
          plans: bucket.plans,
          activePlanId: bucket.activePlanId,
          plansBoundTerm: cleanTerm,
        });
        return;
      }

      // Bound to a different term on disk than backend's current_term -> isolate cleanly
      const saved: Record<string, TermPlanBucket> = {
        ...state.termPlans,
        [state.plansBoundTerm]: { plans: state.plans, activePlanId: state.activePlanId },
      };
      const nextBucket = saved[cleanTerm] || createFreshTermBucket();
      const nextTermPlans: Record<string, TermPlanBucket> = {
        ...saved,
        [cleanTerm]: nextBucket,
      };
      persistTermPlans(nextTermPlans, cleanTerm, nextBucket.plans, nextBucket.activePlanId);
      set({
        termPlans: nextTermPlans,
        plans: nextBucket.plans,
        activePlanId: nextBucket.activePlanId,
        plansBoundTerm: cleanTerm,
        historyPast: {},
        historyFuture: {},
      });
    },

    switchTermPlans: (nextTerm) => {
      const cleanNext = nextTerm.trim();
      if (!cleanNext) return;
      const state = get();
      const prevTerm = (state.plansBoundTerm || state.currentTerm).trim();

      if (prevTerm === cleanNext && state.plansBoundTerm === cleanNext) return;

      const saved: Record<string, TermPlanBucket> = prevTerm
        ? {
            ...state.termPlans,
            [prevTerm]: { plans: state.plans, activePlanId: state.activePlanId },
          }
        : { ...state.termPlans };

      const nextBucket = saved[cleanNext] || createFreshTermBucket();
      const nextTermPlans: Record<string, TermPlanBucket> = {
        ...saved,
        [cleanNext]: nextBucket,
      };

      persistTermPlans(nextTermPlans, cleanNext, nextBucket.plans, nextBucket.activePlanId);
      set({
        termPlans: nextTermPlans,
        plans: nextBucket.plans,
        activePlanId: nextBucket.activePlanId,
        plansBoundTerm: cleanNext,
        historyPast: {},
        historyFuture: {},
      });
    },

    switchPlan: (planId) => {
      const target = get().plans.find((p) => p.id === planId);
      if (!target) return;
      const nextTermPlans = persistActiveBucket(get().plans, target.id);
      set({
        activePlanId: target.id,
        termPlans: nextTermPlans,
        searchNonce: get().searchNonce + 1,
      });
      get().pushToast(`已切换至「${target.name}」`, "info", 2200);
      syncAfterPlanChange();
    },

    createPlan: (name) => {
      const { plans } = get();
      const now = new Date().toISOString();
      const label = (name || "").trim() || `备选方案 ${String.fromCharCode(65 + (plans.length % 26))}`;
      const newPlan: CoursePlan = {
        id: createPlanId(),
        name: label,
        creditLimit: DEFAULT_CREDIT_LIMIT,
        selectedCourses: [],
        timetableCourses: [],
        createdAt: now,
        updatedAt: now,
      };
      const nextPlans = [...plans, newPlan];
      const nextTermPlans = persistActiveBucket(nextPlans, newPlan.id);
      set({
        plans: nextPlans,
        activePlanId: newPlan.id,
        termPlans: nextTermPlans,
        searchNonce: get().searchNonce + 1,
      });
      get().pushToast(`已创建并切换至「${label}」`, "success");
      syncAfterPlanChange();
      return newPlan;
    },

    renamePlan: (planId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const nextPlans = get().plans.map((p) =>
        p.id === planId ? { ...p, name: trimmed, updatedAt: new Date().toISOString() } : p,
      );
      const nextTermPlans = persistActiveBucket(nextPlans, get().activePlanId);
      set({ plans: nextPlans, termPlans: nextTermPlans });
      get().pushToast(`方案已重命名为「${trimmed}」`, "success", 2200);
    },

    duplicatePlan: (planId) => {
      const { plans, activePlanId } = get();
      const source = plans.find((p) => p.id === (planId || activePlanId));
      if (!source) return null;
      const now = new Date().toISOString();
      const copy: CoursePlan = {
        id: createPlanId(),
        name: `${source.name} 副本`,
        creditLimit: source.creditLimit,
        selectedCourses: source.selectedCourses.map((c) => ({ ...c })),
        timetableCourses: source.timetableCourses.map((c) => ({ ...c })),
        createdAt: now,
        updatedAt: now,
      };
      const nextPlans = [...plans, copy];
      const nextTermPlans = persistActiveBucket(nextPlans, copy.id);
      set({
        plans: nextPlans,
        activePlanId: copy.id,
        termPlans: nextTermPlans,
        searchNonce: get().searchNonce + 1,
      });
      get().pushToast(`已复制为「${copy.name}」`, "success");
      syncAfterPlanChange();
      return copy;
    },

    deletePlan: (planId) => {
      const { plans, activePlanId, historyPast, historyFuture } = get();
      if (plans.length <= 1) {
        get().pushToast("至少保留一个选课方案", "warning");
        return false;
      }
      const target = plans.find((p) => p.id === planId);
      const nextPlans = plans.filter((p) => p.id !== planId);
      const nextActive = activePlanId === planId ? nextPlans[0].id : activePlanId;
      const nextPast = { ...historyPast };
      const nextFuture = { ...historyFuture };
      delete nextPast[planId];
      delete nextFuture[planId];
      const nextTermPlans = persistActiveBucket(nextPlans, nextActive);
      set({
        plans: nextPlans,
        activePlanId: nextActive,
        termPlans: nextTermPlans,
        historyPast: nextPast,
        historyFuture: nextFuture,
        searchNonce: get().searchNonce + 1,
      });
      if (target) get().pushToast(`已删除方案「${target.name}」`, "info");
      syncAfterPlanChange();
      return true;
    },

    toggleSelected: (row) => {
      const item = normalizeSelectedCourse(row);
      const exists = get().isSelected(item.key);
      const wasCommitted = exists && get().isCommitted(item.key);
      commitPlanMutation((plan) =>
        exists
          ? {
              ...plan,
              selectedCourses: plan.selectedCourses.filter((c) => c.key !== item.key),
              timetableCourses: plan.timetableCourses.filter((c) => c.key !== item.key),
            }
          : { ...plan, selectedCourses: [...plan.selectedCourses, item] },
      );
      if (wasCommitted) {
        void get().uncommitCourses([item.key]);
      }
      return !exists;
    },

    addSelected: (row) => {
      const item = normalizeSelectedCourse(row);
      if (get().isSelected(item.key)) return;
      commitPlanMutation((plan) => ({
        ...plan,
        selectedCourses: [...plan.selectedCourses, item],
      }));
    },

    removeSelected: (key) => {
      if (!get().isSelected(key)) return false;
      const wasCommitted = get().isCommitted(key);
      commitPlanMutation((plan) => ({
        ...plan,
        selectedCourses: plan.selectedCourses.filter((c) => c.key !== key),
        timetableCourses: plan.timetableCourses.filter((c) => c.key !== key),
      }));
      if (wasCommitted) {
        void get().uncommitCourses([key]);
      }
      return true;
    },

    toggleActualSelected: (key) => {
      commitPlanMutation((plan) => ({
        ...plan,
        selectedCourses: plan.selectedCourses.map((c) =>
          c.key === key ? { ...c, actual_selected: c.actual_selected === 1 ? 0 : 1 } : c,
        ),
      }));
    },

    syncCommittedToActivePlan: (items) => {
      const state = get();
      const active = state.getActivePlan();
      const { plan: updatedPlan, changed, addedNew } = mergeCommittedIntoPlan(active, items);
      if (!changed) return;
      const nextPlans = state.plans.map((p) => (p.id === active.id ? updatedPlan : p));
      const nextTermPlans = persistActiveBucket(nextPlans, state.activePlanId);
      set(
        addedNew
          ? { plans: nextPlans, termPlans: nextTermPlans, searchNonce: state.searchNonce + 1 }
          : { plans: nextPlans, termPlans: nextTermPlans },
      );
      if (addedNew) syncAfterPlanChange();
    },

    pruneCoursesFromTermPlans: (term, keysToRemove, options) => {
      const state = get();
      const currentBound = (state.plansBoundTerm || state.currentTerm).trim();
      const targetTerm = term.trim() || currentBound;
      const clearUncommitted = options?.clearUncommitted ?? false;
      const committedKeys = options?.committedKeys ?? new Set<string>();
      const now = new Date().toISOString();

      const filterBucket = (
        bucket: TermPlanBucket,
      ): { bucket: TermPlanBucket; removed: number } => {
        let removed = 0;
        const nextPlans = bucket.plans.map((plan) => {
          const isActive = plan.id === bucket.activePlanId;
          const shouldKeep = (key: string) =>
            !keysToRemove.has(key) && (!(clearUncommitted && isActive) || committedKeys.has(key));
          const nextSelected = plan.selectedCourses.filter((c) => shouldKeep(c.key));
          const nextTimetable = plan.timetableCourses.filter((c) => shouldKeep(c.key));
          if (
            nextSelected.length === plan.selectedCourses.length &&
            nextTimetable.length === plan.timetableCourses.length
          ) {
            return plan;
          }
          removed += Math.max(
            plan.selectedCourses.length - nextSelected.length,
            plan.timetableCourses.length - nextTimetable.length,
          );
          return {
            ...plan,
            selectedCourses: nextSelected,
            timetableCourses: nextTimetable,
            updatedAt: now,
          };
        });
        return {
          bucket: { plans: nextPlans, activePlanId: bucket.activePlanId },
          removed,
        };
      };

      if (!targetTerm || targetTerm === currentBound) {
        const { bucket, removed } = filterBucket({
          plans: state.plans,
          activePlanId: state.activePlanId,
        });
        if (removed === 0) return 0;
        const nextTermPlans = persistActiveBucket(bucket.plans, bucket.activePlanId);
        set({
          plans: bucket.plans,
          activePlanId: bucket.activePlanId,
          termPlans: nextTermPlans,
        });
        syncAfterPlanChange();
        return removed;
      }

      const existingBucket = state.termPlans[targetTerm];
      if (!existingBucket) return 0;
      const { bucket, removed } = filterBucket(existingBucket);
      if (removed === 0) return 0;
      const nextTermPlans: Record<string, TermPlanBucket> = {
        ...state.termPlans,
        [targetTerm]: bucket,
      };
      persistTermPlans(nextTermPlans, currentBound, state.plans, state.activePlanId);
      set({ termPlans: nextTermPlans });
      return removed;
    },

    pruneCoursesFromActivePlan: (keysToRemove, options) => {
      const boundTerm = (get().plansBoundTerm || get().currentTerm).trim();
      return get().pruneCoursesFromTermPlans(boundTerm, keysToRemove, options);
    },

    toggleTimetable: (rowOrKey) => {
      const key = typeof rowOrKey === "string" ? rowOrKey : courseKey(rowOrKey);
      const inTable = get().isInTimetable(key);
      commitPlanMutation((plan) => {
        if (inTable) {
          return { ...plan, timetableCourses: plan.timetableCourses.filter((c) => c.key !== key) };
        }
        const existing = plan.selectedCourses.find((c) => c.key === key);
        const course =
          existing || (typeof rowOrKey === "object" ? normalizeSelectedCourse(rowOrKey) : null);
        if (!course) return plan;
        return {
          ...plan,
          selectedCourses: existing ? plan.selectedCourses : [...plan.selectedCourses, course],
          timetableCourses: [...plan.timetableCourses, course],
        };
      });
      return !inTable;
    },

    addAllSelectedToTimetable: () => {
      const plan = get().getActivePlan();
      const existing = new Set(plan.timetableCourses.map((c) => c.key));
      const toAdd = plan.selectedCourses.filter((c) => !existing.has(c.key));
      if (toAdd.length === 0) return 0;
      commitPlanMutation((curr) => ({ ...curr, timetableCourses: [...curr.timetableCourses, ...toAdd] }));
      return toAdd.length;
    },

    clearTimetable: () => {
      const count = get().getActivePlan().timetableCourses.length;
      if (count === 0) return 0;
      commitPlanMutation((curr) => ({ ...curr, timetableCourses: [] }));
      return count;
    },

    clearSelected: () => {
      const plan = get().getActivePlan();
      const count = plan.selectedCourses.length;
      if (count === 0) return 0;
      const committedKeysInPlan = plan.selectedCourses
        .filter((c) => get().isCommitted(c.key))
        .map((c) => c.key);
      commitPlanMutation((curr) => ({ ...curr, selectedCourses: [], timetableCourses: [] }));
      if (committedKeysInPlan.length > 0) {
        void get().uncommitCourses(committedKeysInPlan);
      }
      return count;
    },

    importCoursesToPlan: (courses, options) => {
      const normalized = courses.map(normalizeSelectedCourse).filter((c) => Boolean(c.key));
      if (normalized.length === 0) return 0;
      const addToTimetable = options?.addToTimetable ?? true;
      const replaceTimetable = options?.replaceTimetable ?? false;

      commitPlanMutation((curr) => {
        const selectedMap = new Map(curr.selectedCourses.map((c) => [c.key, c]));
        const timetableMap = new Map(
          (replaceTimetable ? [] : curr.timetableCourses).map((c) => [c.key, c]),
        );
        for (const item of normalized) {
          selectedMap.set(item.key, item);
          if (addToTimetable) timetableMap.set(item.key, item);
        }
        return {
          ...curr,
          selectedCourses: Array.from(selectedMap.values()),
          timetableCourses: Array.from(timetableMap.values()),
        };
      });
      return normalized.length;
    },

    setCreditLimit: (limit) => {
      const parsed = Number.isFinite(limit) && limit > 0 ? limit : DEFAULT_CREDIT_LIMIT;
      commitPlanMutation((curr) => ({ ...curr, creditLimit: parsed }), false);
    },

    undo: () => {
      const { activePlanId, historyPast, historyFuture, plans } = get();
      const stack = historyPast[activePlanId] || [];
      if (stack.length === 0) return;
      const previous = stack[stack.length - 1];
      const active = get().getActivePlan();
      const nextPlans = plans.map((p) =>
        p.id === activePlanId ? { ...p, ...previous, updatedAt: new Date().toISOString() } : p,
      );
      const nextTermPlans = persistActiveBucket(nextPlans, activePlanId);
      set({
        plans: nextPlans,
        termPlans: nextTermPlans,
        historyPast: { ...historyPast, [activePlanId]: stack.slice(0, -1) },
        historyFuture: {
          ...historyFuture,
          [activePlanId]: [...(historyFuture[activePlanId] || []), snapshotOf(active)].slice(-MAX_HISTORY_STEPS),
        },
      });
      get().pushToast("已撤销上一步操作", "info", 2000);
      syncAfterPlanChange();
    },

    redo: () => {
      const { activePlanId, historyPast, historyFuture, plans } = get();
      const stack = historyFuture[activePlanId] || [];
      if (stack.length === 0) return;
      const nextSnap = stack[stack.length - 1];
      const active = get().getActivePlan();
      const nextPlans = plans.map((p) =>
        p.id === activePlanId ? { ...p, ...nextSnap, updatedAt: new Date().toISOString() } : p,
      );
      const nextTermPlans = persistActiveBucket(nextPlans, activePlanId);
      set({
        plans: nextPlans,
        termPlans: nextTermPlans,
        historyFuture: { ...historyFuture, [activePlanId]: stack.slice(0, -1) },
        historyPast: {
          ...historyPast,
          [activePlanId]: [...(historyPast[activePlanId] || []), snapshotOf(active)].slice(-MAX_HISTORY_STEPS),
        },
      });
      get().pushToast("已重做操作", "info", 2000);
      syncAfterPlanChange();
    },

    importBackupPayload: (payload) => {
      const parsed = parseBackupPayload(payload);
      if (parsed.mode === "v2") {
        const nextTermPlans = persistActiveBucket(parsed.plans, parsed.activePlanId);
        set({
          plans: parsed.plans,
          activePlanId: parsed.activePlanId,
          termPlans: nextTermPlans,
          historyPast: {},
          historyFuture: {},
        });
        syncAfterPlanChange();
        return { count: parsed.count, mode: "v2" };
      }
      commitPlanMutation((curr) => ({
        ...curr,
        selectedCourses: parsed.selectedCourses,
        timetableCourses: parsed.timetableCourses,
        creditLimit: parsed.creditLimit ?? curr.creditLimit,
      }));
      if (parsed.selectedWeek !== null) get().setSelectedWeek(parsed.selectedWeek);
      return { count: parsed.count, mode: "v1" };
    },

    applySnapshotClientState: (clientState) => {
      if (!clientState || typeof clientState !== "object") return 0;
      const now = new Date().toISOString();

      // Restore theme & week if present
      if (
        clientState.theme === "light" ||
        clientState.theme === "dark" ||
        clientState.theme === "system"
      ) {
        get().setTheme(clientState.theme);
      }
      if (typeof clientState.selected_week === "number" && Number.isFinite(clientState.selected_week)) {
        if (clientState.selected_week === 0) get().setTimetableAllWeeks(true);
        else get().setSelectedWeek(clientState.selected_week);
      }

      // Restore multi-term plans if present in snapshot
      if (clientState.term_plans && typeof clientState.term_plans === "object") {
        const sanitizedTermPlans: Record<string, TermPlanBucket> = {};
        for (const [termKey, rawBucket] of Object.entries(clientState.term_plans)) {
          const cleanTerm = termKey.trim();
          if (!cleanTerm) continue;
          const bucket = sanitizeTermBucket(rawBucket, now);
          if (bucket) sanitizedTermPlans[cleanTerm] = bucket;
        }
        const keys = Object.keys(sanitizedTermPlans);
        if (keys.length > 0) {
          const targetTerm =
            (clientState.active_term && sanitizedTermPlans[clientState.active_term.trim()]
              ? clientState.active_term.trim()
              : "") ||
            (get().currentTerm && sanitizedTermPlans[get().currentTerm.trim()]
              ? get().currentTerm.trim()
              : "") ||
            keys[0];
          const activeBucket = sanitizedTermPlans[targetTerm];
          persistTermPlans(
            sanitizedTermPlans,
            targetTerm,
            activeBucket.plans,
            activeBucket.activePlanId,
          );
          set({
            termPlans: sanitizedTermPlans,
            plans: activeBucket.plans,
            activePlanId: activeBucket.activePlanId,
            plansBoundTerm: targetTerm,
            historyPast: {},
            historyFuture: {},
          });
          syncAfterPlanChange();
          return activeBucket.plans.length;
        }
      }

      // Fallback: restore single-bucket plans array (e.g. from desktop 拾课v2 snapshot)
      if (Array.isArray(clientState.plans) && clientState.plans.length > 0) {
        const bucket = sanitizeTermBucket(
          { plans: clientState.plans, activePlanId: clientState.active_plan_id },
          now,
        );
        if (bucket) {
          const nextTermPlans = persistActiveBucket(bucket.plans, bucket.activePlanId);
          set({
            plans: bucket.plans,
            activePlanId: bucket.activePlanId,
            termPlans: nextTermPlans,
            historyPast: {},
            historyFuture: {},
          });
          syncAfterPlanChange();
          return bucket.plans.length;
        }
      }

      return 0;
    },
  };
};
