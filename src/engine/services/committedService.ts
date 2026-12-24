import type {
  ArchiveCommittedRequest,
  ArchiveCommittedResponse,
  CommittedCourseItem,
  CommittedCoursesResponse,
  CommittedTermSummary,
  UpsertCommittedRequest,
} from "@/api/types";
import {
  cleanText,
  completedOverrideKey,
  detectAutoFailed,
  intOrNone,
  normalizeCode,
  selectionKey,
  toFloat,
} from "../domain";
import type { CommittedCourseStoreRow } from "../storage";
import { ApiError } from "./apiError";
import type { CatalogStore } from "./catalogStore";
import { buildCommittedIndexes, compareTerms } from "./committedCache";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function cmpStr(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function committedEnvelope(
  term: string,
  items: CommittedCourseItem[],
  summary: readonly CommittedTermSummary[],
  elapsedMs: number,
  removedCount?: number,
): CommittedCoursesResponse {
  const totalCredits = round2(
    items.reduce((acc, it) => acc + Number(it.credits ?? 0), 0),
  );
  const payload: CommittedCoursesResponse = {
    ok: true,
    term,
    items,
    total_credits: totalCredits,
    count: items.length,
    committed_terms_summary: [...summary],
    query_ms: elapsedMs,
  };
  if (removedCount !== undefined) {
    payload.removed_count = removedCount;
  }
  return payload;
}

export async function listCommittedCourses(
  store: CatalogStore,
  term?: string,
  allTerms = false,
): Promise<CommittedCoursesResponse> {
  const t0 = performance.now();
  await store.ensureInitialized();
  const snap = store.getSnapshot();
  const targetTerm = allTerms ? "" : cleanText(term) || snap.current_term;
  const allRows = snap.committed_courses;
  const summary = snap.committed_terms_summary;

  let items: CommittedCourseItem[];
  if (allTerms) {
    items = [...allRows]
      .map((r) => ({ ...r }))
      .sort((a, b) => {
        const tc = compareTerms(a.term, b.term);
        if (tc !== 0) return tc;
        const cc = cmpStr(a.created_at, b.created_at);
        if (cc !== 0) return cc;
        return a.id - b.id;
      });
  } else {
    items = allRows.filter((r) => r.term === targetTerm).map((r) => ({ ...r }));
  }

  return committedEnvelope(targetTerm, items, summary, round2(performance.now() - t0));
}

export async function upsertCommittedCourses(
  store: CatalogStore,
  payload: UpsertCommittedRequest,
): Promise<CommittedCoursesResponse> {
  const t0 = performance.now();
  await store.ensureInitialized();
  const courses = payload.courses ?? [];
  if (courses.length === 0) {
    throw new ApiError("请至少提供一门要选定的课程", 400, "VALIDATION_ERROR");
  }

  const snapshot = store.getSnapshot();
  const targetTerm = cleanText(payload.term) || snapshot.current_term;
  const now = new Date().toISOString();
  const personal = store.getPersonalState();
  const nextCommitted: CommittedCourseStoreRow[] = [...personal.committed_courses];
  let nextId = personal.next_ids.committed_courses;

  for (const item of courses) {
    const oid = intOrNone(item.offering_id);
    const ckey =
      cleanText(item.course_key) || cleanText(item.key) || selectionKey(item);
    if (!ckey || ckey === "name:||") {
      throw new ApiError("课程缺少唯一标识或名称，无法转为正式选定", 400, "VALIDATION_ERROR");
    }

    const catRow =
      oid !== null
        ? snapshot.by_offering_id.get(oid)
        : snapshot.by_selection_key.get(ckey);

    const code = normalizeCode(item.course_code) || (catRow ? catRow.course_code : "");
    const name = cleanText(item.course_name) || (catRow ? catRow.course_name : "");
    if (!name && !code) {
      throw new ApiError("课程名称和代码不能同时为空", 400, "VALIDATION_ERROR");
    }
    const credits =
      item.credits !== null && item.credits !== undefined
        ? Number(item.credits)
        : catRow
          ? catRow.credits
          : null;
    const catRaw = cleanText(item.category_raw) || (catRow ? catRow.category_raw : "");
    const catNorm = cleanText(item.category_norm) || (catRow ? catRow.category_norm : "");
    const teacher = cleanText(item.teacher) || (catRow ? catRow.teacher : "");
    const className = cleanText(item.class_name) || (catRow ? catRow.class_name : "");
    const timeRaw = cleanText(item.time_raw) || (catRow ? catRow.time_raw : "");
    const location = cleanText(item.location) || (catRow ? catRow.location : "");
    const source = cleanText(item.source) || (catRow ? catRow.source : "");
    const isOnline: 0 | 1 =
      Boolean(item.is_online) || Boolean(catRow?.is_online) ? 1 : 0;
    const isRequired: 0 | 1 =
      Boolean(item.is_required) || Boolean(catRow?.is_required) ? 1 : 0;

    const existingIdx = nextCommitted.findIndex(
      (r) => r.term === targetTerm && r.course_key === ckey,
    );
    if (existingIdx >= 0) {
      nextCommitted[existingIdx] = {
        ...nextCommitted[existingIdx],
        offering_id: oid,
        course_code: code,
        course_name: name,
        credits,
        category_raw: catRaw,
        category_norm: catNorm,
        teacher,
        class_name: className,
        time_raw: timeRaw,
        location,
        source,
        is_online: isOnline,
        is_required: isRequired,
        updated_at: now,
      };
    } else {
      nextCommitted.push({
        id: nextId++,
        term: targetTerm,
        course_key: ckey,
        offering_id: oid,
        course_code: code,
        course_name: name,
        credits,
        category_raw: catRaw,
        category_norm: catNorm,
        teacher,
        class_name: className,
        time_raw: timeRaw,
        location,
        source,
        is_online: isOnline,
        is_required: isRequired,
        created_at: now,
        updated_at: now,
      });
    }
  }

  const termsSummary = await store.saveCommittedFast({
    ...personal,
    committed_courses: nextCommitted,
    next_ids: {
      ...personal.next_ids,
      committed_courses: nextId,
    },
  });

  const items = store
    .getSnapshot()
    .committed_courses.filter((r) => r.term === targetTerm)
    .map((r) => ({ ...r }));

  return committedEnvelope(targetTerm, items, termsSummary, round2(performance.now() - t0));
}

export async function deleteCommittedCourses(
  store: CatalogStore,
  params: {
    term?: string;
    course_key?: string;
    course_keys?: string[];
    clear_term?: boolean;
  },
): Promise<CommittedCoursesResponse> {
  const t0 = performance.now();
  await store.ensureInitialized();
  const targetTerm = cleanText(params.term) || store.getSnapshot().current_term;

  const keys: string[] = [];
  const singleKey = cleanText(params.course_key);
  if (singleKey) keys.push(singleKey);
  for (const k of params.course_keys ?? []) {
    const ck = cleanText(k);
    if (ck && !keys.includes(ck)) keys.push(ck);
  }

  if (!params.clear_term && keys.length === 0) {
    throw new ApiError(
      "请指定要移除的 course_key / course_keys 或 clear_term=1",
      400,
      "VALIDATION_ERROR",
    );
  }

  const personal = store.getPersonalState();
  const keySet = new Set(keys);
  let removed = 0;
  const nextCommitted = personal.committed_courses.filter((r) => {
    if (r.term !== targetTerm) return true;
    if (params.clear_term || keySet.has(r.course_key)) {
      removed += 1;
      return false;
    }
    return true;
  });

  const termsSummary = await store.saveCommittedFast({
    ...personal,
    committed_courses: nextCommitted,
  });

  const items = store
    .getSnapshot()
    .committed_courses.filter((r) => r.term === targetTerm)
    .map((r) => ({ ...r }));

  return committedEnvelope(
    targetTerm,
    items,
    termsSummary,
    round2(performance.now() - t0),
    removed,
  );
}

export async function archiveCommittedCourses(
  store: CatalogStore,
  payload: ArchiveCommittedRequest,
): Promise<ArchiveCommittedResponse> {
  await store.ensureInitialized();
  const items = payload.items ?? [];
  if (items.length === 0) {
    throw new ApiError("请至少勾选一门要归档转入已修的课程", 400, "VALIDATION_ERROR");
  }

  const removeFromCommitted = payload.remove_from_committed !== false;
  const targetTerm = cleanText(payload.term) || store.getSnapshot().current_term;
  const now = new Date().toISOString();

  const personal = store.getPersonalState();
  const nextCompleted = [...personal.completed_courses];
  const nextOverrides = [...personal.completed_course_overrides];
  let nextCommitted = [...personal.committed_courses];

  let nextCompId = personal.next_ids.completed_courses;
  let nextOvId = personal.next_ids.completed_course_overrides;

  const termCommByKey = new Map<string, CommittedCourseStoreRow>();
  for (const r of nextCommitted) {
    if (r.term === targetTerm) {
      termCommByKey.set(r.course_key, r);
    }
  }

  let archivedCount = 0;
  let failedCount = 0;

  for (const item of items) {
    const name = cleanText(item.course_name);
    if (!name) {
      throw new ApiError("归档课程名称不能为空", 400, "VALIDATION_ERROR");
    }
    const ckey = cleanText(item.course_key) || cleanText(item.key);
    const commRef = ckey ? termCommByKey.get(ckey) : undefined;
    const code =
      normalizeCode(item.course_code) ||
      (commRef ? cleanText(commRef.course_code) : "");
    const rawCredits =
      item.credits !== null && item.credits !== undefined
        ? item.credits
        : commRef
          ? commRef.credits
          : 0.0;
    const credits = round2(Math.max(0.0, toFloat(rawCredits, 0.0) ?? 0.0));
    const catRaw =
      cleanText(item.category_raw) || (commRef ? cleanText(commRef.category_raw) : "");
    const score = cleanText(item.score);

    const autoFail = detectAutoFailed(score, credits, null);
    const isFailed =
      item.is_failed !== null && item.is_failed !== undefined
        ? Boolean(item.is_failed)
        : autoFail;
    const earned = isFailed ? 0.0 : score ? credits : null;

    const existingCompIdx = nextCompleted.findIndex(
      (r) =>
        cleanText(r.term) === targetTerm &&
        cleanText(r.course_code) === code &&
        cleanText(r.course_name) === name,
    );
    if (existingCompIdx >= 0) {
      const ex = nextCompleted[existingCompIdx];
      nextCompleted[existingCompIdx] = {
        ...ex,
        credits,
        earned_credits: earned,
        score,
        category_raw: catRaw || ex.category_raw,
      };
    } else {
      nextCompleted.push({
        id: nextCompId++,
        term: targetTerm,
        course_code: code,
        course_name: name,
        credits,
        earned_credits: earned,
        score,
        category_raw: catRaw,
        is_manual: true,
      });
    }

    const ovKey = completedOverrideKey(targetTerm, code, name);
    const ovIdx = nextOverrides.findIndex(
      (ov) => completedOverrideKey(ov.term, ov.course_code, ov.course_name) === ovKey,
    );
    const needsFailOverride =
      isFailed ||
      (item.is_failed !== null &&
        item.is_failed !== undefined &&
        Boolean(item.is_failed) !== autoFail);

    if (needsFailOverride) {
      if (ovIdx >= 0) {
        nextOverrides[ovIdx] = {
          ...nextOverrides[ovIdx],
          is_failed: isFailed,
          score_override: score || nextOverrides[ovIdx].score_override,
          updated_at: now,
        };
      } else {
        nextOverrides.push({
          id: nextOvId++,
          term: targetTerm,
          course_code: code,
          course_name: name,
          is_failed: isFailed,
          score_override: score || null,
          credits_override: null,
          earned_credits_override: null,
          category_raw_override: null,
          updated_at: now,
        });
      }
    } else if (ovIdx >= 0) {
      const updated = {
        ...nextOverrides[ovIdx],
        is_failed: null,
        updated_at: now,
      };
      const allNull =
        updated.is_failed === null &&
        updated.score_override === null &&
        updated.credits_override === null &&
        updated.earned_credits_override === null &&
        updated.category_raw_override === null;
      if (allNull) {
        nextOverrides.splice(ovIdx, 1);
      } else {
        nextOverrides[ovIdx] = updated;
      }
    }

    if (removeFromCommitted) {
      if (ckey) {
        nextCommitted = nextCommitted.filter(
          (r) => !(r.term === targetTerm && r.course_key === ckey),
        );
      } else {
        nextCommitted = nextCommitted.filter(
          (r) =>
            !(
              r.term === targetTerm &&
              cleanText(r.course_code) === code &&
              cleanText(r.course_name) === name
            ),
        );
      }
    }

    archivedCount += 1;
    if (isFailed) failedCount += 1;
  }

  const rebuildRes = await store.savePersonalAndRebuild({
    ...personal,
    completed_courses: nextCompleted,
    completed_course_overrides: nextOverrides,
    committed_courses: nextCommitted,
    next_ids: {
      ...personal.next_ids,
      completed_courses: nextCompId,
      completed_course_overrides: nextOvId,
    },
  });

  const allCommitted = store.getSnapshot().committed_courses;
  const { summary: termsSummary } = buildCommittedIndexes(allCommitted);
  const remainingItems = allCommitted
    .filter((r) => r.term === targetTerm)
    .map((r) => ({ ...r }));

  return {
    ok: true,
    term: targetTerm,
    archived_count: archivedCount,
    failed_count: failedCount,
    rebuild_ms: rebuildRes.rebuild_ms,
    committed_items: remainingItems,
    committed_total_credits: round2(
      remainingItems.reduce((acc, it) => acc + Number(it.credits ?? 0), 0),
    ),
    committed_count: remainingItems.length,
    committed_terms_summary: termsSummary,
  };
}
