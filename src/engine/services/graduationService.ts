import type {
  CourseSelectionInput,
  GraduationCommittedCourse,
  GraduationCourseItem,
  GraduationProgressData,
  GraduationRequirementItem,
  GraduationRequirementStatus,
} from "@/api/types";
import {
  cleanText,
  intOrNone,
  isRequiredInCurriculum,
  metaForCourse,
  resolveGraduationCategory,
  resolvedCourseIdentity,
  toNum,
} from "../domain";
import type { CatalogSnapshot } from "./catalogModels";
import {
  type WorkingRequirementBucket,
  buildRequirementBuckets,
  courseDetailRow,
  resolveCompletedCategoryAndRequired,
} from "./graduationBuckets";

export { resolveCompletedCategoryAndRequired };

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function emptyGraduationResult(): GraduationProgressData {
  return {
    summary: {
      total_requirements: 0,
      completed_requirements: 0,
      committed_completed_requirements: 0,
      will_complete_requirements: 0,
      projected_completed_requirements: 0,
      missing_requirements: 0,
      total_required_credits: 0.0,
      total_completed_credits: 0.0,
      total_committed_credits: 0.0,
      total_locked_credits: 0.0,
      total_selected_credits: 0.0,
      total_projected_credits: 0.0,
      total_remaining_credits: 0.0,
      overall_progress_ratio: 1.0,
      has_any_manual_override: false,
    },
    requirements: [],
    unclassified: {
      completed_courses: [],
      committed_courses: [],
      selected_courses: [],
    },
    warnings: [],
  };
}

export function getGraduationProgress(
  snapshot: CatalogSnapshot,
  selectedCourses: readonly CourseSelectionInput[] = [],
): [GraduationProgressData, number] {
  const t0 = performance.now();
  const rules = snapshot.category_rules;
  const meta = snapshot.course_meta;
  const result = emptyGraduationResult();

  if (!snapshot.catalog_ready) {
    result.warnings.push("本地课程数据尚未就绪，请稍候或手动导入数据。");
    return [result, round2(performance.now() - t0)];
  }

  const [requirements, hasAnyManualOverride] = buildRequirementBuckets(snapshot);
  const reqByCat = new Map<string, WorkingRequirementBucket>();
  for (const item of requirements) {
    if (!reqByCat.has(item.category_norm)) {
      reqByCat.set(item.category_norm, item);
    }
  }

  // Tier 1: non-failed completed courses
  const completedSeen = new Map<
    string,
    { credits: number; category_norm: string; is_required: boolean; detail: GraduationCourseItem }
  >();
  for (const data of snapshot.completed_courses) {
    if (data.is_failed) continue;
    const credits = toNum(data.effective_credits);
    if (credits <= 0) continue;
    const key = resolvedCourseIdentity(data, meta);
    const [catNorm, catRaw, isReq] = resolveCompletedCategoryAndRequired(data, meta, rules);
    const detail = courseDetailRow(data, credits, catNorm, catRaw);
    detail.earned_credits = round2(toNum(data.earned_credits));
    detail.score = cleanText(data.score);
    detail.is_required = isReq ? 1 : 0;
    const existing = completedSeen.get(key);
    if (!existing || credits > existing.credits) {
      completedSeen.set(key, {
        credits,
        category_norm: catNorm,
        is_required: isReq,
        detail,
      });
    }
  }

  for (const item of completedSeen.values()) {
    if (item.is_required) continue;
    const req = reqByCat.get(item.category_norm);
    if (req) {
      req.auto_completed_credits += item.credits;
      req.completed_courses.push(item.detail);
    } else {
      result.unclassified.completed_courses.push(item.detail);
    }
  }

  // Tier 2: ALL-TERM committed courses (deduplicated against completedSeen)
  const committedSeen = new Map<
    string,
    {
      credits: number;
      category_norm: string;
      is_required: boolean;
      detail: GraduationCommittedCourse;
    }
  >();
  for (const raw of snapshot.committed_courses) {
    const key = resolvedCourseIdentity(raw, meta);
    if (!key || completedSeen.has(key)) continue;
    const itemMeta = metaForCourse(meta, raw);
    const oid = intOrNone(raw.offering_id);
    const offRow = oid !== null ? snapshot.by_offering_id.get(oid) : undefined;
    const credits = toNum(raw.credits) || toNum(itemMeta?.credits);
    let [catNorm, catRaw] = resolveGraduationCategory(raw, meta, rules, {
      offeringCategoryRaw: offRow ? offRow.category_raw : "",
      offeringCategoryNorm: offRow ? offRow.category_norm : "",
    });
    const name = cleanText(raw.course_name) || cleanText(itemMeta?.course_name);
    const data = { ...raw, course_name: name };
    const isReq = isRequiredInCurriculum(data, meta) || toNum(raw.is_required) === 1;
    if (isReq && !catNorm) catNorm = "必修";
    const baseDetail = courseDetailRow(data, credits, catNorm, catRaw);
    const detail: GraduationCommittedCourse = {
      ...baseDetail,
      course_key: cleanText(raw.course_key),
      is_required: isReq ? 1 : 0,
    };
    const existing = committedSeen.get(key);
    if (!existing || credits > existing.credits) {
      committedSeen.set(key, {
        credits,
        category_norm: catNorm,
        is_required: isReq,
        detail,
      });
    }
  }

  for (const item of committedSeen.values()) {
    const req = !item.is_required ? reqByCat.get(item.category_norm) : undefined;
    if (req) {
      req.committed_credits += item.credits;
      req.committed_courses.push(item.detail);
    } else {
      result.unclassified.committed_courses.push(item.detail);
    }
  }

  // Tier 3: active plan selected courses (deduplicated against completedSeen & committedSeen)
  const selectedSeen = new Map<
    string,
    { credits: number; category_norm: string; is_required: boolean; detail: GraduationCourseItem }
  >();
  for (const raw of selectedCourses) {
    if (!raw || typeof raw !== "object") continue;
    const key = resolvedCourseIdentity(raw, meta);
    if (!key || completedSeen.has(key) || committedSeen.has(key)) continue;
    const itemMeta = metaForCourse(meta, raw);
    const oid = intOrNone(raw.offering_id);
    const offRow = oid !== null ? snapshot.by_offering_id.get(oid) : undefined;
    const credits = toNum(raw.credits) || toNum(itemMeta?.credits);
    const [catNorm, catRaw] = resolveGraduationCategory(raw, meta, rules, {
      offeringCategoryRaw: offRow ? offRow.category_raw : "",
      offeringCategoryNorm: offRow ? offRow.category_norm : "",
    });
    const name = cleanText(raw.course_name) || cleanText(itemMeta?.course_name);
    const data = { ...raw, course_name: name };
    const detail = courseDetailRow(data, credits, catNorm, catRaw);
    const isReq = isRequiredInCurriculum(data, meta);
    detail.is_required = isReq ? 1 : 0;
    const existing = selectedSeen.get(key);
    if (!existing || credits > existing.credits) {
      selectedSeen.set(key, {
        credits,
        category_norm: catNorm,
        is_required: isReq,
        detail,
      });
    }
  }

  for (const item of selectedSeen.values()) {
    if (item.is_required) continue;
    const req = reqByCat.get(item.category_norm);
    if (req) {
      req.selected_credits += item.credits;
      req.selected_courses.push(item.detail);
    } else {
      result.unclassified.selected_courses.push(item.detail);
    }
  }

  let totalRequired = 0.0;
  let totalCompleted = 0.0;
  let totalCommitted = 0.0;
  let totalLocked = 0.0;
  let totalSelected = 0.0;
  let totalProjected = 0.0;
  let totalRemaining = 0.0;

  const finalRequirements: GraduationRequirementItem[] = requirements.map((req) => {
    const required = round2(toNum(req.required_credits));
    const autoCompleted = round2(toNum(req.auto_completed_credits));
    const delta = round2(toNum(req.completed_credits_delta));
    const completed = round2(Math.max(0.0, autoCompleted + delta));
    const committed = round2(toNum(req.committed_credits));
    const locked = round2(completed + committed);
    const sel = round2(toNum(req.selected_credits));
    const projected = round2(completed + committed + sel);
    const remaining = round2(Math.max(required - projected, 0.0));

    let status: GraduationRequirementStatus;
    if (required <= 0 || completed >= required) {
      status = "completed";
    } else if (locked >= required) {
      status = "committed_complete";
    } else if (projected >= required) {
      status = "will_complete";
    } else {
      status = "missing";
    }

    totalRequired += required;
    totalCompleted += completed;
    totalCommitted += committed;
    totalLocked += locked;
    totalSelected += sel;
    totalProjected += projected;
    totalRemaining += remaining;

    return {
      ...req,
      auto_completed_credits: autoCompleted,
      completed_credits_delta: delta,
      completed_credits: completed,
      committed_credits: committed,
      locked_credits: locked,
      selected_credits: sel,
      projected_credits: projected,
      remaining_credits: remaining,
      status,
      progress_ratio: round4(required > 0 ? projected / required : 1.0),
    };
  });

  const overallRatio =
    totalRequired > 0 ? round4((totalRequired - totalRemaining) / totalRequired) : 1.0;

  let completedReqs = 0;
  let committedCompReqs = 0;
  let willCompReqs = 0;
  let missingReqs = 0;
  for (const r of finalRequirements) {
    if (r.status === "completed") completedReqs += 1;
    else if (r.status === "committed_complete") committedCompReqs += 1;
    else if (r.status === "will_complete") willCompReqs += 1;
    else missingReqs += 1;
  }

  result.requirements = finalRequirements;
  result.summary = {
    total_requirements: finalRequirements.length,
    completed_requirements: completedReqs,
    committed_completed_requirements: committedCompReqs,
    will_complete_requirements: willCompReqs,
    projected_completed_requirements: completedReqs + committedCompReqs + willCompReqs,
    missing_requirements: missingReqs,
    total_required_credits: round2(totalRequired),
    total_completed_credits: round2(totalCompleted),
    total_committed_credits: round2(totalCommitted),
    total_locked_credits: round2(totalLocked),
    total_selected_credits: round2(totalSelected),
    total_projected_credits: round2(totalProjected),
    total_remaining_credits: round2(totalRemaining),
    overall_progress_ratio: overallRatio,
    has_any_manual_override: hasAnyManualOverride,
  };

  const hasUnmappedElectiveCommitted = result.unclassified.committed_courses.some(
    (c) => !c.is_required,
  );
  if (
    result.unclassified.completed_courses.length > 0 ||
    hasUnmappedElectiveCommitted ||
    result.unclassified.selected_courses.length > 0
  ) {
    result.warnings.push("存在无法映射到毕业要求板块的课程，已放入未归类课程区域。");
  }

  return [result, round2(performance.now() - t0)];
}
