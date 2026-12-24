import type {
  CompletedCourseRecord,
  CompletedFilterOptions,
  CompletedListResponse,
  CompletedMutationResponse,
  CompletedQueryParams,
  CompletedSummary,
  CreateCompletedCourseRequest,
  DeleteCompletedCourseResponse,
  UpdateCompletedCourseRequest,
} from "@/api/types";
import {
  cleanText,
  completedOverrideKey,
  detectAutoFailed,
  normalizeCode,
  toFloat,
} from "../domain";
import type { CompletedCourseStoreRow, CompletedOverrideStoreRow } from "../storage";
import { ApiError } from "./apiError";
import type { CatalogSnapshot } from "./catalogModels";
import type { CatalogStore } from "./catalogStore";
import { resolveCompletedCategoryAndRequired } from "./graduationService";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function cmpStr(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function buildCompletedRows(snapshot: CatalogSnapshot): CompletedCourseRecord[] {
  const meta = snapshot.course_meta;
  const rules = snapshot.category_rules;
  const rows: CompletedCourseRecord[] = snapshot.completed_courses.map((entry) => {
    const [catNorm, catRaw, isReq] = resolveCompletedCategoryAndRequired(entry, meta, rules);
    return {
      id: entry.id,
      term: entry.term,
      course_code: entry.course_code,
      course_name: entry.course_name,
      credits: entry.credits,
      earned_credits: entry.earned_credits,
      effective_credits: entry.effective_credits,
      score: entry.score,
      category_raw: catRaw,
      category_norm: catNorm,
      is_required: isReq ? 1 : 0,
      is_failed: entry.is_failed,
      auto_is_failed: entry.auto_is_failed,
      status: entry.status,
      has_manual_override: entry.has_manual_override,
      is_manual: entry.is_manual,
    };
  });

  // Match Python: rows.sort(key=lambda r: (r["term"], -int(r["id"])), reverse=True)
  // => term DESC, id ASC
  rows.sort((a, b) => {
    const termCmp = cmpStr(b.term, a.term);
    if (termCmp !== 0) return termCmp;
    return a.id - b.id;
  });
  return rows;
}

function computeCompletedSummary(rows: readonly CompletedCourseRecord[]): CompletedSummary {
  let passed = 0;
  let failed = 0;
  let pending = 0;
  let totalEarned = 0.0;
  let totalAttempted = 0.0;
  let failedCredits = 0.0;
  let reqCredits = 0.0;
  let elecCredits = 0.0;

  for (const r of rows) {
    const cr = Number(r.credits || 0);
    const eff = Number(r.effective_credits || 0);
    totalAttempted += cr;
    if (r.status === "failed") {
      failed += 1;
      failedCredits += cr;
    } else if (r.status === "pending") {
      pending += 1;
      totalEarned += eff;
    } else {
      passed += 1;
      totalEarned += eff;
    }
    if (!r.is_failed) {
      if (r.is_required) {
        reqCredits += eff;
      } else {
        elecCredits += eff;
      }
    }
  }

  return {
    total_courses: rows.length,
    passed_count: passed,
    failed_count: failed,
    pending_count: pending,
    total_earned_credits: round2(totalEarned),
    total_attempted_credits: round2(totalAttempted),
    failed_credits: round2(failedCredits),
    required_credits: round2(reqCredits),
    elective_credits: round2(elecCredits),
  };
}

function computeCompletedFilterOptions(
  rows: readonly CompletedCourseRecord[],
): CompletedFilterOptions {
  const termSet = new Set<string>();
  const catSet = new Set<string>();
  let anyRequired = false;
  for (const r of rows) {
    if (r.term) termSet.add(r.term);
    if (r.category_norm) catSet.add(r.category_norm);
    if (r.is_required) anyRequired = true;
  }
  const terms = Array.from(termSet).sort((a, b) => cmpStr(b, a));
  const cats = Array.from(catSet).sort();
  if (anyRequired && !cats.includes("必修")) {
    cats.unshift("必修");
  }
  return { terms, categories: cats };
}

function upsertOverrideRow(
  overrides: CompletedOverrideStoreRow[],
  nextOverrideId: number,
  params: {
    term: string;
    course_code: string;
    course_name: string;
    is_failed: boolean | null;
    score_override: string | null;
    credits_override: number | null;
    earned_credits_override: number | null;
    category_raw_override: string | null;
    updated_at: string;
  },
): number {
  const key = completedOverrideKey(params.term, params.course_code, params.course_name);
  const idx = overrides.findIndex(
    (ov) => completedOverrideKey(ov.term, ov.course_code, ov.course_name) === key,
  );
  if (idx >= 0) {
    overrides[idx] = {
      ...overrides[idx],
      ...params,
    };
    return nextOverrideId;
  }
  overrides.push({
    id: nextOverrideId,
    ...params,
  });
  return nextOverrideId + 1;
}

export function listCompletedCourses(
  snapshot: CatalogSnapshot,
  params: CompletedQueryParams = {},
): CompletedListResponse {
  const t0 = performance.now();
  const allRows = buildCompletedRows(snapshot);
  const summary = computeCompletedSummary(allRows);
  const filterOptions = computeCompletedFilterOptions(allRows);

  const termQ = cleanText(params.term);
  const catQ = cleanText(params.category_norm);
  const statusQ = cleanText(params.status).toLowerCase() || "all";
  const kwQ = cleanText(params.keyword).toLowerCase();

  let filtered: CompletedCourseRecord[];
  let filteredSummary: CompletedSummary;

  if (!termQ && !catQ && (statusQ === "" || statusQ === "all") && !kwQ) {
    filtered = allRows;
    filteredSummary = summary;
  } else {
    filtered = [];
    for (const r of allRows) {
      if (termQ && r.term !== termQ) continue;
      if (catQ) {
        if (catQ === "必修") {
          if (!r.is_required && r.category_norm !== "必修") continue;
        } else if (catQ === "未归类") {
          if (r.category_norm || r.is_required) continue;
        } else if (r.category_norm !== catQ) {
          continue;
        }
      }
      if (statusQ !== "" && statusQ !== "all" && r.status !== statusQ) continue;
      if (kwQ) {
        const hay = `${r.course_code} ${r.course_name} ${r.category_raw} ${r.category_norm} ${r.term}`.toLowerCase();
        if (!hay.includes(kwQ)) continue;
      }
      filtered.push(r);
    }
    filteredSummary = computeCompletedSummary(filtered);
  }

  return {
    ok: true,
    rows: filtered,
    summary,
    filtered_summary: filteredSummary,
    filter_options: filterOptions,
    query_ms: round2(performance.now() - t0),
  };
}

export async function createCompletedCourse(
  store: CatalogStore,
  body: CreateCompletedCourseRequest,
): Promise<CompletedMutationResponse> {
  await store.ensureInitialized();
  const term = cleanText(body.term);
  const name = cleanText(body.course_name);
  if (!term || !name) {
    throw new ApiError("所属学期和课程名称不能为空", 400, "VALIDATION_ERROR");
  }
  if (Number(body.credits) < 0) {
    throw new ApiError("学分不能为负数", 400, "VALIDATION_ERROR");
  }

  const code = normalizeCode(body.course_code);
  const credits = round2(Number(body.credits));
  const score = cleanText(body.score);
  const catRaw = cleanText(body.category_raw);
  const autoFail = detectAutoFailed(score, credits, body.earned_credits);
  const isFailed =
    body.is_failed !== null && body.is_failed !== undefined
      ? Boolean(body.is_failed)
      : autoFail;

  let earned: number | null;
  if (body.earned_credits !== null && body.earned_credits !== undefined) {
    earned = round2(Number(body.earned_credits));
  } else if (isFailed) {
    earned = 0.0;
  } else {
    earned = score ? credits : null;
  }

  const personal = store.getPersonalState();
  const newId = personal.next_ids.completed_courses;
  const nextCompleted: CompletedCourseStoreRow[] = [
    ...personal.completed_courses,
    {
      id: newId,
      term,
      course_code: code,
      course_name: name,
      credits,
      earned_credits: earned,
      score,
      category_raw: catRaw,
      is_manual: true,
    },
  ];

  const nextOverrides = [...personal.completed_course_overrides];
  let nextOvId = personal.next_ids.completed_course_overrides;

  const needsFailOverride =
    isFailed ||
    (body.is_failed !== null &&
      body.is_failed !== undefined &&
      Boolean(body.is_failed) !== autoFail);
  if (needsFailOverride) {
    nextOvId = upsertOverrideRow(nextOverrides, nextOvId, {
      term,
      course_code: code,
      course_name: name,
      is_failed: isFailed,
      score_override: null,
      credits_override: null,
      earned_credits_override: null,
      category_raw_override: null,
      updated_at: new Date().toISOString(),
    });
  }

  const rebuildRes = await store.savePersonalAndRebuild({
    ...personal,
    completed_courses: nextCompleted,
    completed_course_overrides: nextOverrides,
    next_ids: {
      ...personal.next_ids,
      completed_courses: newId + 1,
      completed_course_overrides: nextOvId,
    },
  });

  const allRows = buildCompletedRows(store.getSnapshot());
  const record = allRows.find((r) => r.id === newId);
  if (!record) {
    throw new ApiError("创建已修课程后读取失败", 500, "DB_ERROR");
  }
  return {
    ok: true,
    record,
    summary: computeCompletedSummary(allRows),
    rebuild_ms: rebuildRes.rebuild_ms,
  };
}

export async function updateCompletedCourse(
  store: CatalogStore,
  recordId: number,
  body: UpdateCompletedCourseRequest,
): Promise<CompletedMutationResponse> {
  await store.ensureInitialized();
  const hasField = (k: keyof UpdateCompletedCourseRequest): boolean =>
    Object.prototype.hasOwnProperty.call(body, k) && body[k] !== undefined;
  const hasExplicitKey = (k: keyof UpdateCompletedCourseRequest): boolean =>
    Object.prototype.hasOwnProperty.call(body, k);

  const personal = store.getPersonalState();
  const rowIdx = personal.completed_courses.findIndex((r) => r.id === recordId);
  if (rowIdx < 0) {
    throw new ApiError(`未找到已修课程记录：${recordId}`, 404, "NOT_FOUND");
  }

  const row = personal.completed_courses[rowIdx];
  const oldTerm = cleanText(row.term);
  const oldCode = normalizeCode(row.course_code);
  const oldName = cleanText(row.course_name);
  const oldCredits = toFloat(row.credits, 0.0) ?? 0.0;
  const oldEarned = toFloat(row.earned_credits, null);
  const oldScore = cleanText(row.score);
  const oldCat = cleanText(row.category_raw);

  const newTerm =
    hasField("term") && body.term !== null ? cleanText(body.term) : oldTerm;
  const newCode =
    hasField("course_code") && body.course_code !== null
      ? normalizeCode(body.course_code)
      : oldCode;
  const newName =
    hasField("course_name") && body.course_name !== null
      ? cleanText(body.course_name)
      : oldName;

  if (!newTerm || !newName) {
    throw new ApiError("学期和课程名称不能为空", 400, "VALIDATION_ERROR");
  }

  const newCredits =
    hasField("credits") && body.credits !== null
      ? round2(Number(body.credits))
      : oldCredits;
  if (newCredits < 0) {
    throw new ApiError("学分不能为负数", 400, "VALIDATION_ERROR");
  }

  const newScore =
    hasField("score") && body.score !== null ? cleanText(body.score) : oldScore;
  const newCat =
    hasField("category_raw") && body.category_raw !== null
      ? cleanText(body.category_raw)
      : oldCat;
  let newEarned = hasExplicitKey("earned_credits")
    ? body.earned_credits !== null && body.earned_credits !== undefined
      ? round2(Number(body.earned_credits))
      : null
    : oldEarned;

  const oldKey = completedOverrideKey(oldTerm, oldCode, oldName);
  const nextOverrides = [...personal.completed_course_overrides];
  const oldOv = nextOverrides.find(
    (ov) => completedOverrideKey(ov.term, ov.course_code, ov.course_name) === oldKey,
  );

  let ovFail: boolean | null =
    oldOv && oldOv.is_failed !== null ? Boolean(oldOv.is_failed) : null;
  let ovScore: string | null = oldOv ? oldOv.score_override : null;
  let ovCred: number | null = oldOv ? toFloat(oldOv.credits_override, null) : null;
  let ovEarned: number | null = oldOv
    ? toFloat(oldOv.earned_credits_override, null)
    : null;
  let ovCat: string | null = oldOv ? oldOv.category_raw_override : null;

  if (hasField("score") && body.score !== null) {
    ovScore = newScore;
    if (!hasExplicitKey("is_failed")) {
      ovFail = null;
      if (!hasExplicitKey("earned_credits")) {
        const autoFail = detectAutoFailed(newScore, newCredits, null);
        newEarned = autoFail ? 0.0 : newScore ? newCredits : null;
        ovEarned = newEarned;
      }
    }
  }
  if (hasField("credits") && body.credits !== null) {
    ovCred = newCredits;
    if (!hasExplicitKey("earned_credits") && oldEarned !== null && oldEarned > 0) {
      newEarned = newCredits;
      ovEarned = newCredits;
    }
  }
  if (hasExplicitKey("earned_credits")) {
    ovEarned = newEarned;
  }
  if (hasField("category_raw") && body.category_raw !== null) {
    ovCat = newCat;
  }
  if (hasExplicitKey("is_failed")) {
    ovFail =
      body.is_failed === null || body.is_failed === undefined
        ? null
        : Boolean(body.is_failed);
    if (!hasExplicitKey("earned_credits")) {
      if (body.is_failed === true) {
        newEarned = 0.0;
        ovEarned = 0.0;
      } else if (body.is_failed === false) {
        newEarned = newScore ? newCredits : null;
        ovEarned = newEarned;
      }
    }
  }

  const nextCompleted = [...personal.completed_courses];
  nextCompleted[rowIdx] = {
    ...row,
    term: newTerm,
    course_code: newCode,
    course_name: newName,
    credits: newCredits,
    earned_credits: newEarned,
    score: newScore,
    category_raw: newCat,
  };

  const newKey = completedOverrideKey(newTerm, newCode, newName);
  let filteredOverrides = nextOverrides;
  if (oldKey !== newKey) {
    filteredOverrides = nextOverrides.filter(
      (ov) => completedOverrideKey(ov.term, ov.course_code, ov.course_name) !== oldKey,
    );
  }
  const nextOvId = upsertOverrideRow(
    filteredOverrides,
    personal.next_ids.completed_course_overrides,
    {
      term: newTerm,
      course_code: newCode,
      course_name: newName,
      is_failed: ovFail,
      score_override: ovScore,
      credits_override: ovCred,
      earned_credits_override: ovEarned,
      category_raw_override: ovCat,
      updated_at: new Date().toISOString(),
    },
  );

  const rebuildRes = await store.savePersonalAndRebuild({
    ...personal,
    completed_courses: nextCompleted,
    completed_course_overrides: filteredOverrides,
    next_ids: {
      ...personal.next_ids,
      completed_course_overrides: nextOvId,
    },
  });

  const allRows = buildCompletedRows(store.getSnapshot());
  const record = allRows.find((r) => r.id === recordId);
  if (!record) {
    throw new ApiError("更新已修课程后读取失败", 500, "DB_ERROR");
  }
  return {
    ok: true,
    record,
    summary: computeCompletedSummary(allRows),
    rebuild_ms: rebuildRes.rebuild_ms,
  };
}

export async function deleteCompletedCourse(
  store: CatalogStore,
  recordId: number,
): Promise<DeleteCompletedCourseResponse> {
  await store.ensureInitialized();
  const personal = store.getPersonalState();
  const target = personal.completed_courses.find((r) => r.id === recordId);
  if (!target) {
    throw new ApiError(`未找到已修课程记录：${recordId}`, 404, "NOT_FOUND");
  }

  const key = completedOverrideKey(target.term, target.course_code, target.course_name);
  const nextCompleted = personal.completed_courses.filter((r) => r.id !== recordId);
  const remaining = nextCompleted.some(
    (r) => completedOverrideKey(r.term, r.course_code, r.course_name) === key,
  );
  const nextOverrides = remaining
    ? personal.completed_course_overrides
    : personal.completed_course_overrides.filter(
        (ov) => completedOverrideKey(ov.term, ov.course_code, ov.course_name) !== key,
      );

  const rebuildRes = await store.savePersonalAndRebuild({
    ...personal,
    completed_courses: nextCompleted,
    completed_course_overrides: nextOverrides,
  });

  const allRows = buildCompletedRows(store.getSnapshot());
  return {
    ok: true,
    deleted_id: recordId,
    summary: computeCompletedSummary(allRows),
    rebuild_ms: rebuildRes.rebuild_ms,
  };
}
