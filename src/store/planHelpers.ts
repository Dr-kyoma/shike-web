import type { CommittedCourseItem, CoursePlan, SelectedCourseItem } from "@/api/types";
import { normalizeSelectedCourse } from "./planStorage";
import type { PlanSnapshot } from "./types";

export function snapshotOf(plan: CoursePlan): PlanSnapshot {
  return {
    selectedCourses: plan.selectedCourses.map((c) => ({ ...c })),
    timetableCourses: plan.timetableCourses.map((c) => ({ ...c })),
    creditLimit: plan.creditLimit,
  };
}

export function committedToSelectedItem(item: CommittedCourseItem): SelectedCourseItem {
  return normalizeSelectedCourse({
    key: item.course_key,
    offering_id: item.offering_id,
    course_code: item.course_code,
    course_name: item.course_name,
    credits: item.credits,
    category_raw: item.category_raw,
    category_norm: item.category_norm,
    term: item.term,
    offering_term: item.term,
    source: item.source,
    teacher: item.teacher,
    class_name: item.class_name,
    time_raw: item.time_raw,
    location: item.location,
    is_online: item.is_online,
    is_required: item.is_required,
    is_offered_this_term: 1,
    has_time_info: item.time_raw ? 1 : 0,
    actual_selected: 1,
  });
}

export function mergeCommittedIntoPlan(
  plan: CoursePlan,
  items: CommittedCourseItem[],
): { plan: CoursePlan; changed: boolean; addedNew: boolean } {
  const committedKeySet = new Set(items.map((c) => c.course_key));
  const existingKeys = new Set(plan.selectedCourses.map((c) => c.key));

  let changed = false;
  let addedNew = false;

  const updatedExisting = plan.selectedCourses.map((c) => {
    const nextActual: 0 | 1 = committedKeySet.has(c.key) ? 1 : 0;
    if (c.actual_selected !== nextActual) {
      changed = true;
      return { ...c, actual_selected: nextActual };
    }
    return c;
  });

  const toMerge: SelectedCourseItem[] = [];
  for (const item of items) {
    if (!existingKeys.has(item.course_key)) {
      toMerge.push(committedToSelectedItem(item));
      changed = true;
      addedNew = true;
    }
  }

  if (!changed) return { plan, changed: false, addedNew: false };

  return {
    plan: {
      ...plan,
      selectedCourses: [...toMerge, ...updatedExisting],
      updatedAt: new Date().toISOString(),
    },
    changed: true,
    addedNew,
  };
}
