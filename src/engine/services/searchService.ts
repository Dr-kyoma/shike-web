import type {
  CourseSearchRow,
  RowConflictInfo,
  SearchRequestBody,
  SearchResponse,
  SearchResultStats,
  SearchSortBy,
} from "@/api/types";
import {
  type CatalogRow,
  type CatalogSnapshot,
  catalogRowToResponseDict,
  computeDistinctStats,
} from "./catalogModels";
import { lookupCommittedTerms } from "./committedCache";
import {
  type ConflictContext,
  buildConflictContext,
  evaluateSlotsConflict,
  rowHasFastConflict,
} from "./conflictService";

function normList(values?: readonly string[]): string[] {
  if (!values || values.length === 0) return [];
  const out: string[] = [];
  for (const v of values) {
    const s = (v ?? "").trim().toLowerCase();
    if (s) out.push(s);
  }
  return out;
}

function matchesAny(haystackL: string, needlesL: readonly string[]): boolean {
  for (let i = 0; i < needlesL.length; i += 1) {
    if (haystackL.includes(needlesL[i])) return true;
  }
  return false;
}

function matchesAnyToken(tokensL: readonly string[], needlesL: readonly string[]): boolean {
  for (let i = 0; i < needlesL.length; i += 1) {
    const needle = needlesL[i];
    for (let j = 0; j < tokensL.length; j += 1) {
      if (tokensL[j].includes(needle)) return true;
    }
  }
  return false;
}

function cmpStr(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function sortRows(
  rows: readonly CatalogRow[],
  sortBy: SearchSortBy,
  sortDir: "asc" | "desc",
): readonly CatalogRow[] {
  if (sortBy === "default" && sortDir === "asc") {
    return rows;
  }
  const reverse = sortDir === "desc";
  if (sortBy === "default") {
    return [...rows].reverse();
  }

  const copy = [...rows];
  const dir = reverse ? -1 : 1;

  if (sortBy === "course_code") {
    copy.sort((a, b) => {
      const c = cmpStr(a.course_code, b.course_code) || cmpStr(a.course_name, b.course_name);
      return c * dir;
    });
    return copy;
  }
  if (sortBy === "course_name") {
    copy.sort((a, b) => {
      const c = cmpStr(a.course_name, b.course_name) || cmpStr(a.course_code, b.course_code);
      return c * dir;
    });
    return copy;
  }
  if (sortBy === "credits") {
    const fallback = reverse ? -1.0 : 1e9;
    copy.sort((a, b) => {
      const ca = a.credits !== null ? a.credits : fallback;
      const cb = b.credits !== null ? b.credits : fallback;
      if (ca !== cb) return (ca < cb ? -1 : 1) * dir;
      return cmpStr(a.course_code, b.course_code) * dir;
    });
    return copy;
  }
  if (sortBy === "teacher") {
    copy.sort((a, b) => {
      const c = cmpStr(a.teacher, b.teacher) || cmpStr(a.course_code, b.course_code);
      return c * dir;
    });
    return copy;
  }
  if (sortBy === "time") {
    copy.sort((a, b) => {
      if (a.primary_weekday !== b.primary_weekday) {
        return (a.primary_weekday - b.primary_weekday) * dir;
      }
      if (a.primary_start_period !== b.primary_start_period) {
        return (a.primary_start_period - b.primary_start_period) * dir;
      }
      return cmpStr(a.course_code, b.course_code) * dir;
    });
    return copy;
  }
  if (sortBy === "category_norm") {
    copy.sort((a, b) => {
      const c = cmpStr(a.category_norm, b.category_norm) || cmpStr(a.course_code, b.course_code);
      return c * dir;
    });
    return copy;
  }
  return rows;
}

export function searchCourses(
  snapshot: CatalogSnapshot,
  req: SearchRequestBody = {},
): SearchResponse {
  const t0 = performance.now();

  const page = Math.max(1, Math.trunc(req.page ?? 1));
  const pageSize = Math.min(2000, Math.max(1, Math.trunc(req.page_size ?? 50)));
  const sortBy: SearchSortBy = req.sort_by ?? "default";
  const sortDir: "asc" | "desc" = req.sort_dir === "desc" ? "desc" : "asc";
  const hideConflicts = Boolean(req.hide_conflicts);

  const codeQ = (req.course_code ?? "").trim().toLowerCase();
  const nameQ = (req.course_name ?? "").trim().toLowerCase();
  const anyQ = (req.any_keyword ?? "").trim().toLowerCase();
  const teacherQ = (req.teacher ?? "").trim().toLowerCase();
  const classQ = (req.class_name ?? "").trim().toLowerCase();
  const adminQ = (req.admin_class ?? "").trim().toLowerCase();
  const locQ = (req.location ?? "").trim().toLowerCase();

  const catNormL = normList(req.category_norm);
  const catRawL = normList(req.category_raw);
  const sourceL = normList(req.source);
  const termL = normList(req.term);
  const curTermL = normList(req.curriculum_term);
  const offTermL = normList(req.offering_term);
  const compTermL = normList(req.completed_term);

  const hasCreditFilter =
    (req.credit_min !== null && req.credit_min !== undefined) ||
    (req.credit_max !== null && req.credit_max !== undefined);
  const cLow =
    req.credit_min !== null && req.credit_min !== undefined ? Number(req.credit_min) : 0.0;
  const cHigh =
    req.credit_max !== null && req.credit_max !== undefined ? Number(req.credit_max) : 999.0;

  const bComp =
    req.is_completed !== null && req.is_completed !== undefined
      ? req.is_completed
        ? 1
        : 0
      : null;
  const bCur =
    req.is_in_curriculum !== null && req.is_in_curriculum !== undefined
      ? req.is_in_curriculum
        ? 1
        : 0
      : null;
  const bOff =
    req.is_offered_this_term !== null && req.is_offered_this_term !== undefined
      ? req.is_offered_this_term
        ? 1
        : 0
      : null;
  const bReq =
    req.is_required !== null && req.is_required !== undefined
      ? req.is_required
        ? 1
        : 0
      : null;
  const bOnl =
    req.is_online !== null && req.is_online !== undefined
      ? req.is_online
        ? 1
        : 0
      : null;
  const bTime =
    req.has_time_info !== null && req.has_time_info !== undefined
      ? req.has_time_info
        ? 1
        : 0
      : null;
  const bFail =
    req.has_failed !== null && req.has_failed !== undefined
      ? req.has_failed
        ? 1
        : 0
      : null;

  const excludeSet =
    req.exclude_keys && req.exclude_keys.length > 0 ? new Set(req.exclude_keys) : null;

  const selectedCourses = req.selected_courses ?? [];
  const conflictOfferingIds = req.conflict_offering_ids ?? [];
  const hasConflictCtx = selectedCourses.length > 0 || conflictOfferingIds.length > 0;
  const ctx: ConflictContext | null = hasConflictCtx
    ? buildConflictContext(selectedCourses, conflictOfferingIds, snapshot)
    : null;

  const hasAnyFilter = Boolean(
    codeQ ||
      nameQ ||
      anyQ ||
      teacherQ ||
      classQ ||
      adminQ ||
      locQ ||
      catNormL.length ||
      catRawL.length ||
      sourceL.length ||
      termL.length ||
      curTermL.length ||
      offTermL.length ||
      compTermL.length ||
      hasCreditFilter ||
      excludeSet !== null ||
      bComp !== null ||
      bCur !== null ||
      bOff !== null ||
      bReq !== null ||
      bOnl !== null ||
      bTime !== null ||
      bFail !== null,
  );

  let conflictRows = 0;
  let conflictFreeRows = 0;
  let hiddenConflictRows = 0;

  let matched: readonly CatalogRow[];
  let stats: SearchResultStats;

  if (!hasAnyFilter && ctx === null) {
    matched = snapshot.rows;
    stats = { ...snapshot.unfiltered_stats };
  } else {
    const matchedList: CatalogRow[] = [];
    const allRows = snapshot.rows;

    for (let i = 0; i < allRows.length; i += 1) {
      const row = allRows[i];
      if (bOff !== null && row.is_offered_this_term !== bOff) continue;
      if (bComp !== null && row.is_completed !== bComp) continue;
      if (bCur !== null && row.is_in_curriculum !== bCur) continue;
      if (bReq !== null && row.is_required !== bReq) continue;
      if (bOnl !== null && row.is_online !== bOnl) continue;
      if (bTime !== null && row.has_time_info !== bTime) continue;
      if (bFail !== null && row.has_failed !== bFail) continue;
      if (excludeSet !== null && excludeSet.has(row.key)) continue;
      if (hasCreditFilter && row.credits !== null && !(cLow <= row.credits && row.credits <= cHigh)) {
        continue;
      }
      if (codeQ && !row.code_l.includes(codeQ)) continue;
      if (nameQ && !row.name_l.includes(nameQ)) continue;
      if (anyQ && !row.search_text.includes(anyQ)) continue;
      if (teacherQ && !row.teacher_l.includes(teacherQ)) continue;
      if (classQ && !row.class_name_l.includes(classQ)) continue;
      if (adminQ && !row.admin_class_l.includes(adminQ)) continue;
      if (locQ && !row.location_l.includes(locQ)) continue;
      if (catNormL.length > 0 && !matchesAnyToken(row.cat_norms_all_l, catNormL)) continue;
      if (catRawL.length > 0 && !matchesAny(row.cat_raw_l, catRawL)) continue;
      if (sourceL.length > 0 && !matchesAny(row.source_l, sourceL)) continue;
      if (termL.length > 0 && !matchesAny(row.term_l, termL)) continue;
      if (curTermL.length > 0 && !matchesAny(row.cur_term_l, curTermL)) continue;
      if (offTermL.length > 0 && !matchesAny(row.off_term_l, offTermL)) continue;
      if (compTermL.length > 0 && !matchesAny(row.comp_term_l, compTermL)) continue;

      if (ctx !== null) {
        if (rowHasFastConflict(row, ctx)) {
          conflictRows += 1;
          if (hideConflicts) {
            hiddenConflictRows += 1;
            continue;
          }
        } else {
          conflictFreeRows += 1;
        }
      }
      matchedList.push(row);
    }

    matched = matchedList;
    if (!hasAnyFilter && !hideConflicts) {
      stats = {
        ...snapshot.unfiltered_stats,
        conflict_rows: conflictRows,
        conflict_free_rows: conflictFreeRows,
        hidden_conflict_rows: hiddenConflictRows,
      };
    } else {
      stats = computeDistinctStats(matched, {
        conflict_rows: conflictRows,
        conflict_free_rows: conflictFreeRows,
        hidden_conflict_rows: hiddenConflictRows,
      });
    }
  }

  const ordered = sortRows(matched, sortBy, sortDir);
  const total = ordered.length;
  const totalPages = total > 0 ? Math.max(1, Math.ceil(total / pageSize)) : 1;
  const start = (page - 1) * pageSize;
  const pageRows = ordered.slice(start, start + pageSize);

  const hasCommitted = snapshot.committed_courses.length > 0;
  const serializedRows: CourseSearchRow[] = [];

  for (let i = 0; i < pageRows.length; i += 1) {
    const row = pageRows[i];
    let conflictInfo: RowConflictInfo | null = null;
    if (ctx !== null) {
      const title = `${row.course_code} ${row.course_name}`.trim();
      const note = !row.time_raw ? "缺少时间信息" : "无法判断时间";
      conflictInfo = evaluateSlotsConflict({
        key: row.key,
        title,
        is_online: row.is_online,
        slots: row.slots,
        note,
        ctx,
      });
    }
    const [isComm, commTerms] = hasCommitted
      ? lookupCommittedTerms(snapshot, row.course_code, row.course_name)
      : ([0, ""] as const);
    serializedRows.push(
      catalogRowToResponseDict(row, conflictInfo, isComm, commTerms),
    );
  }

  const elapsedMs = Math.round((performance.now() - t0) * 100) / 100;
  return {
    ok: true,
    total,
    page,
    page_size: pageSize,
    total_pages: totalPages,
    has_more: start + pageRows.length < total,
    rows: serializedRows,
    stats,
    query_ms: elapsedMs,
  };
}
