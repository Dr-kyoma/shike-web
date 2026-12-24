import type {
  GraduationCommittedCourse,
  GraduationCourseItem,
  GraduationRequirementStatus,
  SnapshotGraduationAdjustment,
} from "@/api/types";
import {
  type CategoryMappingRule,
  type CourseMetaMap,
  cleanText,
  isRequiredInCurriculum,
  mapCategory,
  requirementCategory,
  resolveCategory,
  toFloat,
  toNum,
} from "../domain";
import type { CatalogSnapshot } from "./catalogModels";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface CompletedCategoryInput {
  course_code?: unknown;
  course_name?: unknown;
  category_norm?: unknown;
  category_raw?: unknown;
  category?: unknown;
  is_required?: unknown;
  has_category_override?: boolean;
}

export function resolveCompletedCategoryAndRequired(
  data: CompletedCategoryInput,
  meta: CourseMetaMap,
  rules: readonly CategoryMappingRule[],
): [string, string, boolean] {
  const rawOverride = cleanText(data.category_raw);
  if (data.has_category_override && rawOverride) {
    const mapped = mapCategory(rawOverride, rules);
    if (mapped) {
      return [mapped, rawOverride, false];
    }
    if (rawOverride.includes("必修")) {
      return ["必修", rawOverride, true];
    }
    return [rawOverride, rawOverride, false];
  }

  let [catNorm, catRaw] = resolveCategory(data, meta, rules);
  let isReq = isRequiredInCurriculum(data, meta);
  if (!isReq && rawOverride && rawOverride.includes("必修") && !mapCategory(rawOverride, rules)) {
    isReq = true;
  }
  if (isReq && !catNorm) {
    catNorm = "必修";
  }
  return [catNorm, catRaw, isReq];
}

export interface CourseDetailRowInput {
  course_code?: unknown;
  course_name?: unknown;
  term?: unknown;
  completed_term?: unknown;
  offering_term?: unknown;
  curriculum_term?: unknown;
  teacher?: unknown;
  time_raw?: unknown;
  source?: unknown;
}

export function courseDetailRow(
  row: CourseDetailRowInput,
  credits: number,
  categoryNorm: string,
  categoryRaw: string,
): GraduationCourseItem {
  return {
    course_code: cleanText(row.course_code),
    course_name: cleanText(row.course_name),
    credits: round2(credits),
    category_norm: categoryNorm,
    category_raw: categoryRaw,
    term: cleanText(
      row.term || row.completed_term || row.offering_term || row.curriculum_term,
    ),
    teacher: cleanText(row.teacher),
    time_raw: cleanText(row.time_raw),
    source: cleanText(row.source),
    is_required: 0,
  };
}

export function isActiveAdjustment(adj: SnapshotGraduationAdjustment): boolean {
  return (
    Number(adj.is_custom || 0) === 1 ||
    Number(adj.is_deleted || 0) === 1 ||
    adj.required_credits_override !== null ||
    Math.abs(toNum(adj.completed_credits_delta)) > 1e-9 ||
    Boolean(cleanText(adj.category_norm))
  );
}

export interface WorkingRequirementBucket {
  requirement_name: string;
  category_norm: string;
  base_required_credits: number;
  required_credits: number;
  required_credits_override: number | null;
  auto_completed_credits: number;
  completed_credits_delta: number;
  completed_credits: number;
  committed_credits: number;
  locked_credits: number;
  selected_credits: number;
  projected_credits: number;
  remaining_credits: number;
  status: GraduationRequirementStatus;
  progress_ratio: number;
  is_custom: boolean;
  has_manual_override: boolean;
  completed_courses: GraduationCourseItem[];
  committed_courses: GraduationCommittedCourse[];
  selected_courses: GraduationCourseItem[];
}

export function buildRequirementBuckets(
  snapshot: CatalogSnapshot,
): [WorkingRequirementBucket[], boolean] {
  const rules = snapshot.category_rules;
  const adjByName = new Map<string, SnapshotGraduationAdjustment>();
  let hasAnyManualOverride = false;

  for (const adj of snapshot.graduation_adjustments) {
    const nm = cleanText(adj.requirement_name);
    if (!nm) continue;
    adjByName.set(nm, adj);
    if (isActiveAdjustment(adj)) {
      hasAnyManualOverride = true;
    }
  }

  const requirements: WorkingRequirementBucket[] = [];
  const baseNames = new Set<string>();

  for (const row of snapshot.graduation_requirements) {
    const name = cleanText(row.requirement_name);
    if (!name || name.includes("合计")) continue;
    baseNames.add(name);
    const adj = adjByName.get(name);
    if (adj && Number(adj.is_deleted || 0) === 1) continue;

    const baseReq = round2(toNum(row.required_credits));
    let reqOv = adj ? toFloat(adj.required_credits_override, null) : null;
    if (reqOv !== null) {
      reqOv = round2(Math.max(0.0, reqOv));
    }
    const delta = adj ? round2(toNum(adj.completed_credits_delta)) : 0.0;
    const catOv = adj ? cleanText(adj.category_norm) : "";
    const category = catOv || requirementCategory(name, rules);
    const effectiveReq = reqOv !== null ? reqOv : baseReq;
    const hasOverride = reqOv !== null || Math.abs(delta) > 1e-9 || Boolean(catOv);

    requirements.push({
      requirement_name: name,
      category_norm: category,
      base_required_credits: baseReq,
      required_credits: effectiveReq,
      required_credits_override: reqOv,
      auto_completed_credits: 0.0,
      completed_credits_delta: delta,
      completed_credits: 0.0,
      committed_credits: 0.0,
      locked_credits: 0.0,
      selected_credits: 0.0,
      projected_credits: 0.0,
      remaining_credits: 0.0,
      status: "missing",
      progress_ratio: 0.0,
      is_custom: false,
      has_manual_override: hasOverride,
      completed_courses: [],
      committed_courses: [],
      selected_courses: [],
    });
  }

  for (const adj of snapshot.graduation_adjustments) {
    const name = cleanText(adj.requirement_name);
    if (!name || baseNames.has(name)) continue;
    if (Number(adj.is_custom || 0) !== 1 || Number(adj.is_deleted || 0) === 1) continue;
    const reqOv = toFloat(adj.required_credits_override, 0.0);
    const effectiveReq = round2(Math.max(0.0, reqOv ?? 0.0));
    const delta = round2(toNum(adj.completed_credits_delta));
    const category = cleanText(adj.category_norm) || requirementCategory(name, rules) || name;

    requirements.push({
      requirement_name: name,
      category_norm: category,
      base_required_credits: 0.0,
      required_credits: effectiveReq,
      required_credits_override: effectiveReq,
      auto_completed_credits: 0.0,
      completed_credits_delta: delta,
      completed_credits: 0.0,
      committed_credits: 0.0,
      locked_credits: 0.0,
      selected_credits: 0.0,
      projected_credits: 0.0,
      remaining_credits: 0.0,
      status: "missing",
      progress_ratio: 0.0,
      is_custom: true,
      has_manual_override: true,
      completed_courses: [],
      committed_courses: [],
      selected_courses: [],
    });
  }

  return [requirements, hasAnyManualOverride];
}
