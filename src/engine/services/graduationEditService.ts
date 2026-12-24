import type {
  CourseSelectionInput,
  CreateGraduationRequirementRequest,
  GraduationProgressData,
  PatchGraduationRequirementRequest,
} from "@/api/types";
import { cleanText, requirementCategory, toFloat, toNum } from "../domain";
import type { GraduationAdjustmentStoreRow } from "../storage";
import { ApiError } from "./apiError";
import type { CatalogStore } from "./catalogStore";
import { getGraduationProgress } from "./graduationService";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export async function patchGraduationRequirement(
  store: CatalogStore,
  body: PatchGraduationRequirementRequest,
): Promise<[GraduationProgressData, number]> {
  const t0 = performance.now();
  await store.ensureInitialized();
  const name = cleanText(body.requirement_name);
  if (!name) {
    throw new ApiError("毕业要求板块名称不能为空", 400, "VALIDATION_ERROR");
  }

  const selectedCourses = body.selected_courses ?? [];
  const [currentData] = getGraduationProgress(store.getSnapshot(), selectedCourses);
  const targetBucket = currentData.requirements.find((r) => r.requirement_name === name);
  if (!targetBucket) {
    throw new ApiError(`未找到毕业要求板块：${name}`, 404, "NOT_FOUND");
  }

  const autoCompleted = toNum(targetBucket.auto_completed_credits);
  const isCustom = Boolean(targetBucket.is_custom);
  const now = new Date().toISOString();

  const personal = store.getPersonalState();
  const adjustments = [...personal.graduation_adjustments];
  const existingIdx = adjustments.findIndex((a) => a.requirement_name === name);
  const existing = existingIdx >= 0 ? adjustments[existingIdx] : null;

  let reqOverride = existing ? toFloat(existing.required_credits_override, null) : null;
  let delta = existing ? round2(toNum(existing.completed_credits_delta)) : 0.0;
  let catNorm: string | null = existing
    ? existing.category_norm
    : isCustom
      ? targetBucket.category_norm
      : null;

  if (body.reset_required) {
    reqOverride = isCustom ? 0.0 : null;
  } else if (body.required_credits !== null && body.required_credits !== undefined) {
    if (Number(body.required_credits) < 0) {
      throw new ApiError("要求学分不能为负数", 400, "VALIDATION_ERROR");
    }
    reqOverride = round2(Number(body.required_credits));
  }

  if (body.reset_completed) {
    delta = 0.0;
  } else if (
    body.target_completed_credits !== null &&
    body.target_completed_credits !== undefined
  ) {
    if (Number(body.target_completed_credits) < 0) {
      throw new ApiError("目标已修学分不能为负数", 400, "VALIDATION_ERROR");
    }
    delta = round2(Number(body.target_completed_credits) - autoCompleted);
  }

  if (body.category_norm !== null && body.category_norm !== undefined) {
    const cleanedCat = cleanText(body.category_norm);
    catNorm = cleanedCat || null;
  }

  const isNoopBase =
    !isCustom && reqOverride === null && Math.abs(delta) < 1e-9 && !catNorm;

  let nextAdjId = personal.next_ids.graduation_adjustments;
  if (isNoopBase) {
    if (existingIdx >= 0) {
      adjustments.splice(existingIdx, 1);
    }
  } else {
    const nextRow: GraduationAdjustmentStoreRow = {
      id: existing ? existing.id : nextAdjId++,
      requirement_name: name,
      category_norm: catNorm,
      required_credits_override: reqOverride,
      completed_credits_delta: delta,
      is_custom: isCustom ? 1 : 0,
      is_deleted: 0,
      updated_at: now,
    };
    if (existingIdx >= 0) {
      adjustments[existingIdx] = nextRow;
    } else {
      adjustments.push(nextRow);
    }
  }

  await store.saveGraduationAdjustmentsFast({
    ...personal,
    graduation_adjustments: adjustments,
    next_ids: {
      ...personal.next_ids,
      graduation_adjustments: nextAdjId,
    },
  });

  const [fresh] = getGraduationProgress(store.getSnapshot(), selectedCourses);
  return [fresh, round2(performance.now() - t0)];
}

export async function createGraduationRequirement(
  store: CatalogStore,
  body: CreateGraduationRequirementRequest,
): Promise<[GraduationProgressData, number]> {
  const t0 = performance.now();
  await store.ensureInitialized();
  const name = cleanText(body.requirement_name);
  if (!name || name.includes("合计")) {
    throw new ApiError("请输入有效的毕业板块名称（不能包含“合计”）", 400, "VALIDATION_ERROR");
  }
  if (Number(body.required_credits) < 0) {
    throw new ApiError("要求学分不能为负数", 400, "VALIDATION_ERROR");
  }

  const snapshot = store.getSnapshot();
  const rules = snapshot.category_rules;
  const baseNames = new Set<string>();
  for (const r of snapshot.graduation_requirements) {
    const nm = cleanText(r.requirement_name);
    if (nm && !nm.includes("合计")) baseNames.add(nm);
  }

  const personal = store.getPersonalState();
  const adjustments = [...personal.graduation_adjustments];
  const existingIdx = adjustments.findIndex((a) => cleanText(a.requirement_name) === name);
  const existingAdj = existingIdx >= 0 ? adjustments[existingIdx] : null;

  const alreadyActive =
    (baseNames.has(name) && !(existingAdj && Number(existingAdj.is_deleted || 0) === 1)) ||
    (existingAdj !== null && Number(existingAdj.is_deleted || 0) === 0);
  if (alreadyActive) {
    throw new ApiError(`同名毕业板块已存在：${name}`, 409, "CONFLICT");
  }

  const catNorm = cleanText(body.category_norm) || requirementCategory(name, rules) || name;
  const reqCredits = round2(Number(body.required_credits));
  const isCustom: 0 | 1 = baseNames.has(name) ? 0 : 1;
  const now = new Date().toISOString();
  let nextAdjId = personal.next_ids.graduation_adjustments;

  const createdRow: GraduationAdjustmentStoreRow = {
    id: existingAdj ? existingAdj.id : nextAdjId++,
    requirement_name: name,
    category_norm: catNorm,
    required_credits_override: reqCredits,
    completed_credits_delta: 0.0,
    is_custom: isCustom,
    is_deleted: 0,
    updated_at: now,
  };
  if (existingIdx >= 0) {
    adjustments[existingIdx] = createdRow;
  } else {
    adjustments.push(createdRow);
  }

  const selectedCourses = body.selected_courses ?? [];
  await store.saveGraduationAdjustmentsFast({
    ...personal,
    graduation_adjustments: adjustments,
    next_ids: {
      ...personal.next_ids,
      graduation_adjustments: nextAdjId,
    },
  });

  if (
    body.target_completed_credits !== null &&
    body.target_completed_credits !== undefined
  ) {
    const [freshProbe] = getGraduationProgress(store.getSnapshot(), selectedCourses);
    const createdBucket = freshProbe.requirements.find((r) => r.requirement_name === name);
    const autoC = createdBucket ? toNum(createdBucket.auto_completed_credits) : 0.0;
    const delta = round2(Number(body.target_completed_credits) - autoC);

    const updatedPersonal = store.getPersonalState();
    const updatedAdjs = updatedPersonal.graduation_adjustments.map((a) =>
      a.requirement_name === name
        ? { ...a, completed_credits_delta: delta, updated_at: new Date().toISOString() }
        : a,
    );
    await store.saveGraduationAdjustmentsFast({
      ...updatedPersonal,
      graduation_adjustments: updatedAdjs,
    });
  }

  const [fresh] = getGraduationProgress(store.getSnapshot(), selectedCourses);
  return [fresh, round2(performance.now() - t0)];
}

export async function deleteGraduationRequirement(
  store: CatalogStore,
  requirementName: string,
  selectedCourses: readonly CourseSelectionInput[] = [],
): Promise<[GraduationProgressData, number]> {
  const t0 = performance.now();
  await store.ensureInitialized();
  const name = cleanText(requirementName);
  if (!name) {
    throw new ApiError("毕业要求板块名称不能为空", 400, "VALIDATION_ERROR");
  }

  const snapshot = store.getSnapshot();
  const baseNames = new Set<string>();
  for (const r of snapshot.graduation_requirements) {
    const nm = cleanText(r.requirement_name);
    if (nm) baseNames.add(nm);
  }

  const personal = store.getPersonalState();
  const adjustments = [...personal.graduation_adjustments];
  const existingIdx = adjustments.findIndex((a) => a.requirement_name === name);
  const existing = existingIdx >= 0 ? adjustments[existingIdx] : null;
  const now = new Date().toISOString();
  let nextAdjId = personal.next_ids.graduation_adjustments;

  if (baseNames.has(name)) {
    if (existing !== null && Number(existing.is_deleted || 0) === 1) {
      throw new ApiError(`毕业要求板块不存在：${name}`, 404, "NOT_FOUND");
    }
    const softDeleted: GraduationAdjustmentStoreRow = existing
      ? { ...existing, is_deleted: 1, updated_at: now }
      : {
          id: nextAdjId++,
          requirement_name: name,
          category_norm: null,
          required_credits_override: null,
          completed_credits_delta: 0.0,
          is_custom: 0,
          is_deleted: 1,
          updated_at: now,
        };
    if (existingIdx >= 0) {
      adjustments[existingIdx] = softDeleted;
    } else {
      adjustments.push(softDeleted);
    }
  } else if (existing !== null && Number(existing.is_custom || 0) === 1) {
    adjustments.splice(existingIdx, 1);
  } else {
    throw new ApiError(`未找到毕业要求板块：${name}`, 404, "NOT_FOUND");
  }

  await store.saveGraduationAdjustmentsFast({
    ...personal,
    graduation_adjustments: adjustments,
    next_ids: {
      ...personal.next_ids,
      graduation_adjustments: nextAdjId,
    },
  });

  const [fresh] = getGraduationProgress(store.getSnapshot(), selectedCourses);
  return [fresh, round2(performance.now() - t0)];
}

export async function resetGraduationRequirements(
  store: CatalogStore,
  requirementName?: string | null,
  selectedCourses: readonly CourseSelectionInput[] = [],
): Promise<[GraduationProgressData, number]> {
  const t0 = performance.now();
  await store.ensureInitialized();
  const name = cleanText(requirementName);
  const personal = store.getPersonalState();
  const nextAdjs = name
    ? personal.graduation_adjustments.filter((a) => a.requirement_name !== name)
    : [];

  await store.saveGraduationAdjustmentsFast({
    ...personal,
    graduation_adjustments: nextAdjs,
  });

  const [fresh] = getGraduationProgress(store.getSnapshot(), selectedCourses);
  return [fresh, round2(performance.now() - t0)];
}
