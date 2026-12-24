import type { CoursePlan, CourseSelectionInput, SelectedCourseItem } from "@/api/types";
import { DEFAULT_CREDIT_LIMIT } from "@/utils/constants";
import { valueText } from "@/utils/course";
import { createPlanId, normalizeSelectedCourse } from "./planStorage";

export type ParsedBackup =
  | {
      mode: "v2";
      plans: CoursePlan[];
      activePlanId: string;
      count: number;
    }
  | {
      mode: "v1";
      selectedCourses: SelectedCourseItem[];
      timetableCourses: SelectedCourseItem[];
      creditLimit: number | null;
      selectedWeek: number | null;
      count: number;
    };

export function parseBackupPayload(payload: unknown): ParsedBackup {
  if (!payload || typeof payload !== "object") {
    throw new Error("备份文件格式无效");
  }
  const data = payload as Record<string, unknown>;

  if (data.version === 2 && Array.isArray(data.plans) && data.plans.length > 0) {
    const now = new Date().toISOString();
    const restoredPlans: CoursePlan[] = (data.plans as CoursePlan[]).map((p, i) => ({
      id: p.id || createPlanId(),
      name: valueText(p.name).trim() || `方案 ${i + 1}`,
      creditLimit:
        Number.isFinite(Number(p.creditLimit)) && Number(p.creditLimit) > 0
          ? Number(p.creditLimit)
          : DEFAULT_CREDIT_LIMIT,
      selectedCourses: Array.isArray(p.selectedCourses)
        ? p.selectedCourses.map(normalizeSelectedCourse)
        : [],
      timetableCourses: Array.isArray(p.timetableCourses)
        ? p.timetableCourses.map(normalizeSelectedCourse)
        : [],
      createdAt: p.createdAt || now,
      updatedAt: now,
    }));
    const activePlanId =
      typeof data.active_plan_id === "string" &&
      restoredPlans.some((p) => p.id === data.active_plan_id)
        ? data.active_plan_id
        : restoredPlans[0].id;
    const active = restoredPlans.find((p) => p.id === activePlanId) || restoredPlans[0];
    return {
      mode: "v2",
      plans: restoredPlans,
      activePlanId,
      count: active.selectedCourses.length,
    };
  }

  const sList = Array.isArray(data.selected_courses)
    ? (data.selected_courses as CourseSelectionInput[]).map(normalizeSelectedCourse)
    : [];
  const tList = Array.isArray(data.timetable_courses)
    ? (data.timetable_courses as CourseSelectionInput[]).map(normalizeSelectedCourse)
    : [];
  const selectedMap = new Map(sList.map((c) => [c.key, c]));
  for (const c of tList) {
    if (!selectedMap.has(c.key)) selectedMap.set(c.key, c);
  }
  const nextLimit = Number(data.credit_limit);
  const nextWeek = Number(data.selected_week);

  return {
    mode: "v1",
    selectedCourses: Array.from(selectedMap.values()),
    timetableCourses: tList,
    creditLimit: Number.isFinite(nextLimit) && nextLimit > 0 ? nextLimit : null,
    selectedWeek: Number.isFinite(nextWeek) ? nextWeek : null,
    count: selectedMap.size,
  };
}
