import type {
  CoursePlan,
  CourseSelectionInput,
  RecentViewedCourse,
  ResultViewMode,
  SearchFilterState,
  SelectedCourseItem,
  SelectedSortMode,
  WorkspaceId,
} from "@/api/types";
import {
  DEFAULT_CREDIT_LIMIT,
  MAX_RECENT_ITEMS,
  STORAGE_KEYS,
  TOTAL_WEEKS,
} from "@/utils/constants";
import { courseCategory, courseKey, toNumber, valueText } from "@/utils/course";
import { isMobileViewport } from "@/utils/mobileEnv";
import type { TimetableMobileViewMode } from "./types";

const VALID_WORKSPACES: readonly WorkspaceId[] = [
  "search",
  "timetable",
  "graduation",
  "completed",
  "data",
];

export function isWorkspaceId(value: string | null | undefined): value is WorkspaceId {
  return Boolean(value && (VALID_WORKSPACES as readonly string[]).includes(value));
}

export function parseWorkspaceFromHash(hash: string): WorkspaceId | null {
  const clean = hash.replace(/^#\/?/, "").trim().toLowerCase().split("?")[0];
  return isWorkspaceId(clean) ? clean : null;
}

export function normalizeSelectedCourse(raw: CourseSelectionInput): SelectedCourseItem {
  const key = raw.key || courseKey(raw);
  return {
    key,
    offering_id:
      raw.offering_id !== null && raw.offering_id !== undefined && String(raw.offering_id) !== ""
        ? Number(raw.offering_id)
        : null,
    course_code: valueText(raw.course_code),
    course_name: valueText(raw.course_name),
    credits:
      raw.credits === null || raw.credits === undefined || raw.credits === ("" as unknown)
        ? null
        : toNumber(raw.credits),
    category_norm: valueText(raw.category_norm),
    category_raw: valueText(raw.category_raw),
    category: valueText(raw.category) || courseCategory(raw),
    exam_type: valueText(raw.exam_type),
    term: valueText(raw.term),
    curriculum_term: valueText(raw.curriculum_term),
    offering_term: valueText(raw.offering_term),
    completed_term: valueText(raw.completed_term),
    source: valueText(raw.source),
    is_completed: Number(raw.is_completed) === 1 ? 1 : 0,
    has_failed: Number(raw.has_failed) === 1 ? 1 : 0,
    is_in_curriculum: Number(raw.is_in_curriculum) === 1 ? 1 : 0,
    is_required: Number(raw.is_required) === 1 ? 1 : 0,
    is_offered_this_term: Number(raw.is_offered_this_term) === 1 ? 1 : 0,
    is_online: Number(raw.is_online) === 1 ? 1 : 0,
    has_time_info: Number(raw.has_time_info) === 1 ? 1 : 0,
    teacher: valueText(raw.teacher),
    class_name: valueText(raw.class_name),
    admin_class: valueText(raw.admin_class),
    time_raw: valueText(raw.time_raw),
    location: valueText(raw.location),
    actual_selected: Number(raw.actual_selected) === 1 ? 1 : 0,
    manual_course: Number(raw.manual_course) === 1 ? 1 : 0,
    manual_id: valueText(raw.manual_id),
    slots: Array.isArray(raw.slots) ? raw.slots : undefined,
  };
}

function dedupeCourseList(items: unknown[]): SelectedCourseItem[] {
  const map = new Map<string, SelectedCourseItem>();
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const item = normalizeSelectedCourse(raw as CourseSelectionInput);
    if (!item.key) continue;
    map.set(item.key, item);
  }
  return Array.from(map.values());
}

export function createPlanId(): string {
  return `plan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export const TERM_PLANS_STORAGE_KEY = "course_planner_term_plans_v22";

export interface TermPlanBucket {
  plans: CoursePlan[];
  activePlanId: string;
}

export interface PersistedPlansPayload {
  version: 2;
  activePlanId: string;
  plans: CoursePlan[];
}

export interface PersistedTermPlansPayload {
  version: 3;
  activeTerm: string;
  termPlans: Record<string, TermPlanBucket>;
}

export interface InitialTermPlansState {
  plans: CoursePlan[];
  activePlanId: string;
  termPlans: Record<string, TermPlanBucket>;
  plansBoundTerm: string;
}

export function createFreshTermBucket(now = new Date().toISOString()): TermPlanBucket {
  const primaryPlan: CoursePlan = {
    id: "plan_main",
    name: "主方案",
    creditLimit: DEFAULT_CREDIT_LIMIT,
    selectedCourses: [],
    timetableCourses: [],
    createdAt: now,
    updatedAt: now,
  };
  return { plans: [primaryPlan], activePlanId: primaryPlan.id };
}

export function sanitizeTermBucket(raw: unknown, now = new Date().toISOString()): TermPlanBucket | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = raw as Partial<TermPlanBucket>;
  if (!Array.isArray(parsed.plans) || parsed.plans.length === 0) return null;

  const plans: CoursePlan[] = parsed.plans
    .filter((p): p is CoursePlan => Boolean(p && typeof p === "object" && p.id))
    .map((p, idx) => ({
      id: String(p.id),
      name: valueText(p.name).trim() || (idx === 0 ? "主方案" : `方案 ${idx + 1}`),
      creditLimit:
        Number.isFinite(Number(p.creditLimit)) && Number(p.creditLimit) > 0
          ? Number(p.creditLimit)
          : DEFAULT_CREDIT_LIMIT,
      selectedCourses: Array.isArray(p.selectedCourses)
        ? dedupeCourseList(p.selectedCourses)
        : [],
      timetableCourses: Array.isArray(p.timetableCourses)
        ? dedupeCourseList(p.timetableCourses)
        : [],
      createdAt: p.createdAt || now,
      updatedAt: p.updatedAt || now,
    }));

  if (plans.length === 0) return null;
  const activePlanId = plans.some((p) => p.id === parsed.activePlanId)
    ? String(parsed.activePlanId)
    : plans[0].id;
  return { plans, activePlanId };
}

function loadLegacyGlobalPlans(now = new Date().toISOString()): TermPlanBucket {
  try {
    const rawV2 = localStorage.getItem(STORAGE_KEYS.PLANS_V2);
    if (rawV2) {
      const bucket = sanitizeTermBucket(JSON.parse(rawV2), now);
      if (bucket) return bucket;
    }
  } catch {
    // Fall through to lossless v1 migration
  }

  let selectedCourses: SelectedCourseItem[] = [];
  let timetableCourses: SelectedCourseItem[] = [];
  let creditLimit = DEFAULT_CREDIT_LIMIT;

  try {
    const rawSelected = localStorage.getItem(STORAGE_KEYS.SELECTED);
    if (rawSelected) {
      const parsed = JSON.parse(rawSelected);
      if (Array.isArray(parsed)) selectedCourses = dedupeCourseList(parsed);
    }
  } catch {
    // ignore corrupt legacy item
  }

  try {
    const rawTimetable = localStorage.getItem(STORAGE_KEYS.TIMETABLE);
    if (rawTimetable) {
      const parsed = JSON.parse(rawTimetable);
      if (Array.isArray(parsed)) timetableCourses = dedupeCourseList(parsed);
    }
  } catch {
    // ignore corrupt legacy item
  }

  try {
    const rawLimit = Number.parseFloat(localStorage.getItem(STORAGE_KEYS.CREDIT_LIMIT) || "");
    if (Number.isFinite(rawLimit) && rawLimit > 0) {
      creditLimit = rawLimit;
    }
  } catch {
    // keep default
  }

  const primaryPlan: CoursePlan = {
    id: "plan_main",
    name: "主方案",
    creditLimit,
    selectedCourses,
    timetableCourses,
    createdAt: now,
    updatedAt: now,
  };

  return { plans: [primaryPlan], activePlanId: primaryPlan.id };
}

export function loadInitialTermPlans(): InitialTermPlansState {
  const now = new Date().toISOString();

  try {
    const rawTermPlans = localStorage.getItem(TERM_PLANS_STORAGE_KEY);
    if (rawTermPlans) {
      const parsed = JSON.parse(rawTermPlans) as Partial<PersistedTermPlansPayload>;
      if (parsed && typeof parsed.termPlans === "object" && parsed.termPlans !== null) {
        const sanitized: Record<string, TermPlanBucket> = {};
        for (const [termKey, rawBucket] of Object.entries(parsed.termPlans)) {
          const cleanKey = termKey.trim();
          if (!cleanKey) continue;
          const bucket = sanitizeTermBucket(rawBucket, now);
          if (bucket) sanitized[cleanKey] = bucket;
        }
        const termKeys = Object.keys(sanitized);
        if (termKeys.length > 0) {
          const activeTerm =
            typeof parsed.activeTerm === "string" && sanitized[parsed.activeTerm.trim()]
              ? parsed.activeTerm.trim()
              : termKeys[0];
          const activeBucket = sanitized[activeTerm];
          return {
            plans: activeBucket.plans,
            activePlanId: activeBucket.activePlanId,
            termPlans: sanitized,
            plansBoundTerm: activeTerm,
          };
        }
      }
    }
  } catch {
    // Fall through to legacy v2/v1 migration
  }

  const legacy = loadLegacyGlobalPlans(now);
  return {
    plans: legacy.plans,
    activePlanId: legacy.activePlanId,
    termPlans: {},
    plansBoundTerm: "",
  };
}

export function loadInitialPlans(): { plans: CoursePlan[]; activePlanId: string } {
  const init = loadInitialTermPlans();
  return { plans: init.plans, activePlanId: init.activePlanId };
}

export function persistTermPlans(
  termPlans: Record<string, TermPlanBucket>,
  boundTerm: string,
  activePlans: CoursePlan[],
  activePlanId: string,
): void {
  try {
    const cleanTerm = boundTerm.trim();
    if (cleanTerm) {
      const nextTermPlans: Record<string, TermPlanBucket> = {
        ...termPlans,
        [cleanTerm]: { plans: activePlans, activePlanId },
      };
      const termPayload: PersistedTermPlansPayload = {
        version: 3,
        activeTerm: cleanTerm,
        termPlans: nextTermPlans,
      };
      localStorage.setItem(TERM_PLANS_STORAGE_KEY, JSON.stringify(termPayload));
    }
    persistPlans(activePlans, activePlanId);
  } catch {
    // ignore quota errors
  }
}

export function persistPlans(plans: CoursePlan[], activePlanId: string): void {
  try {
    const payload: PersistedPlansPayload = {
      version: 2,
      activePlanId,
      plans,
    };
    localStorage.setItem(STORAGE_KEYS.PLANS_V2, JSON.stringify(payload));

    const active = plans.find((p) => p.id === activePlanId) || plans[0];
    if (active) {
      localStorage.setItem(STORAGE_KEYS.SELECTED, JSON.stringify(active.selectedCourses));
      localStorage.setItem(STORAGE_KEYS.TIMETABLE, JSON.stringify(active.timetableCourses));
      localStorage.setItem(STORAGE_KEYS.CREDIT_LIMIT, String(active.creditLimit));
    }
  } catch {
    // ignore quota errors
  }
}

export function loadInitialWorkspace(): WorkspaceId {
  if (typeof window !== "undefined") {
    // 1. Primary static-host safe hash route (#search, #timetable, #graduation, #completed, #data)
    const fromHash = parseWorkspaceFromHash(window.location.hash);
    if (fromHash) return fromHash;

    // 2. Query parameter fallback (?tab=...)
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (isWorkspaceId(tab)) return tab;

    // 3. Legacy pathname compatibility
    const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
    if (pathname.endsWith("/data")) return "data";
    if (pathname.endsWith("/completed")) return "completed";
  }
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.WORKSPACE);
    if (isWorkspaceId(saved)) return saved;
  } catch {
    // ignore
  }
  return "search";
}

export function loadInitialWeek(): { week: number; allWeeks: boolean } {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.TIMETABLE_WEEK);
    if (raw === "0") return { week: 1, allWeeks: true };
    const w = Number.parseInt(raw || "1", 10);
    if (Number.isFinite(w)) return { week: Math.min(TOTAL_WEEKS, Math.max(1, w)), allWeeks: false };
  } catch {
    // ignore
  }
  return { week: 1, allWeeks: false };
}

export function loadInitialResultView(): ResultViewMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.RESULT_VIEW);
    if (saved === "card" || saved === "table") return saved;
  } catch {
    // ignore
  }
  // Auto-default to card layout on mobile phones (< 768px) on first visit
  return isMobileViewport(768) ? "card" : "table";
}

export function loadInitialTimetableMobileView(): TimetableMobileViewMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.TIMETABLE_MOBILE_VIEW);
    if (saved === "day" || saved === "grid") return saved;
  } catch {
    // ignore
  }
  // Auto-default to chronological day view on mobile phones (< 768px), full grid on tablet/desktop
  return isMobileViewport(768) ? "day" : "grid";
}

export function loadInitialSelectedSort(): SelectedSortMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.SELECTED_SORT);
    if (
      saved === "default" ||
      saved === "name" ||
      saved === "credits_desc" ||
      saved === "credits_asc" ||
      saved === "time"
    ) {
      return saved;
    }
  } catch {
    // ignore
  }
  return "default";
}

export function loadRecentSearches(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.RECENT_SEARCHES) || "[]");
    if (Array.isArray(parsed)) {
      return parsed
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .slice(0, MAX_RECENT_ITEMS);
    }
  } catch {
    // ignore
  }
  return [];
}

export function loadRecentViewed(): RecentViewedCourse[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.RECENT_VIEWED) || "[]");
    if (Array.isArray(parsed)) {
      return parsed
        .filter((x): x is RecentViewedCourse => Boolean(x && typeof x === "object" && x.code))
        .map((x) => ({ code: valueText(x.code), name: valueText(x.name) }))
        .slice(0, MAX_RECENT_ITEMS);
    }
  } catch {
    // ignore
  }
  return [];
}

export function shouldAutoOpenNotice(): boolean {
  if (typeof window !== "undefined") {
    const fromHash = parseWorkspaceFromHash(window.location.hash);
    if (fromHash === "data") return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get("showNotice") === "1") return true;
    if (params.get("hideNotice") === "1") return false;
  }
  try {
    return localStorage.getItem(STORAGE_KEYS.HIDE_NOTICE) !== "1";
  } catch {
    return false;
  }
}

export function createDefaultSearchFilters(): SearchFilterState {
  return {
    any_keyword: "",
    course_code: "",
    course_name: "",
    category_norm: [],
    category_raw: [],
    source: [],
    term: [],
    curriculum_term: [],
    offering_term: [],
    completed_term: [],
    teacher: "",
    class_name: "",
    admin_class: "",
    location: "",
    credit_min: null,
    credit_max: null,
    is_completed: null,
    is_in_curriculum: null,
    is_offered_this_term: true,
    is_required: null,
    is_online: null,
    has_time_info: null,
    has_failed: null,
    hide_conflicts: false,
    sort_by: "default",
    sort_dir: "asc",
    page: 1,
    page_size: 50,
  };
}
