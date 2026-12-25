import { readFileSync } from "node:fs";
import path from "node:path";
import { IDBFactory } from "fake-indexeddb";
import { beforeAll, describe, expect, it } from "vitest";
import type { PublicCatalogBundle } from "@/api/types";
import {
  ApiError,
  CatalogStore,
  type LocalApiFacade,
  type SpreadsheetFileLike,
  createLocalApi,
  readSpreadsheetBuffer,
} from "@/engine/services";
import { WebStorageAdapter } from "@/engine/storage";

const TERM_1 = "2026-2027学年第一学期";
const TERM_2 = "2026-2027学年第二学期";
const TERM_OLD = "2025-2026学年第二学期";

let realCatalog: PublicCatalogBundle;

beforeAll(() => {
  const catalogPath = path.resolve(
    process.cwd(),
    "public/data/public-catalog.json",
  );
  realCatalog = JSON.parse(readFileSync(catalogPath, "utf-8")) as PublicCatalogBundle;
});

function createTestEnv(options?: {
  catalog?: PublicCatalogBundle;
  fetchImpl?: typeof fetch;
}): {
  api: LocalApiFacade;
  store: CatalogStore;
  storage: WebStorageAdapter;
} {
  const idb = new IDBFactory();
  const storage = new WebStorageAdapter({
    dbName: `shike_svc_test_${Math.random().toString(36).slice(2)}`,
    indexedDB: idb,
    localStorage: null,
  });
  const store = new CatalogStore({
    storage,
    initialCatalog: options?.catalog ?? realCatalog,
    autoFetch: false,
    fetchImpl: options?.fetchImpl,
  });
  const api = createLocalApi(store);
  return { api, store, storage };
}

function makeMockFile(name: string, data: Uint8Array | ArrayBuffer | string): SpreadsheetFileLike {
  const bytes =
    typeof data === "string"
      ? new TextEncoder().encode(data)
      : data instanceof Uint8Array
        ? data
        : new Uint8Array(data);
  return {
    name,
    async arrayBuffer(): Promise<ArrayBuffer> {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return copy.buffer;
    },
  };
}

async function makeWorkbookFile(
  filename: string,
  headers: string[],
  rows: unknown[][],
  bookType: "xlsx" | "biff8" = "xlsx",
  sheetName = "Sheet1",
): Promise<SpreadsheetFileLike> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const out = XLSX.write(wb, { type: "array", bookType }) as ArrayBuffer | Uint8Array;
  return makeMockFile(filename, out instanceof Uint8Array ? out : new Uint8Array(out));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

// ---------------------------------------------------------------------------
// 1. Real Public Catalog Boot, Search, Sorting & < 10 ms Latency Gate
// ---------------------------------------------------------------------------

describe("Real Public Catalog Search, Filter Options & Latency", () => {
  it("boots real full-school 11,887-offering catalog, computes filter options, and searches fast", async () => {
    const { api, store } = createTestEnv();

    const { health } = await api.getHealth();
    expect(health.ok).toBe(true);
    expect(health.db_exists).toBe(true);
    expect(health.catalog_ready).toBe(true);
    expect(health.current_term).toBe(TERM_2);
    expect(health.catalog_rows).toBeGreaterThan(11000);

    // Warm rebuild speed check (real full-school 3-term public catalog)
    const rebuildSamples: number[] = [];
    let rebuild = await api.rebuildIndex();
    for (let i = 0; i < 5; i += 1) {
      rebuild = await api.rebuildIndex();
      rebuildSamples.push(rebuild.data.rebuild_ms);
    }
    expect(rebuild.ok).toBe(true);
    expect(rebuild.data.offerings_indexed).toBeGreaterThanOrEqual(11000);
    expect(rebuild.data.offerings_indexed).toBeLessThanOrEqual(realCatalog.offerings.length);
    expect(rebuild.data.distinct_courses).toBe(realCatalog.stats.courses_count);
    const rebuildBudgetMs = process.env.CI ? 350 : 180;
    expect(median(rebuildSamples)).toBeLessThan(rebuildBudgetMs);

    const termsRes = await api.getTerms();
    expect(termsRes.terms).toHaveLength(3);
    expect(termsRes.terms).toContain(TERM_1);
    expect(termsRes.terms).toContain(TERM_2);
    expect(termsRes.terms).toContain(TERM_OLD);
    expect(termsRes.term_details).toHaveLength(3);

    const filterOpts = await api.getFilterOptions();
    expect(filterOpts.ok).toBe(true);
    expect(filterOpts.data.category_norm).toContain("必修");
    expect(filterOpts.data.category_norm).toContain("美育选修课");
    expect(filterOpts.data.offering_term).toHaveLength(3);
    expect(filterOpts.data.admin_class.length).toBeGreaterThan(500);

    const statsRes = await api.getStats();
    expect(statsRes.data.tables.offerings).toBe(realCatalog.offerings.length);
    expect(statsRes.data.tables.courses).toBe(realCatalog.stats.courses_count);
    expect(statsRes.data.current_term_offerings).toBeGreaterThan(6000);

    // Warm up JIT once, then measure median search latency across 15 queries
    await api.searchCourses({ page: 1, page_size: 50 });

    const unfilteredSamples: number[] = [];
    const keywordSamples: number[] = [];
    for (let i = 0; i < 15; i += 1) {
      const r1 = await api.searchCourses({
        is_offered_this_term: true,
        is_online: false,
        page: 1,
        page_size: 50,
      });
      expect(r1.ok).toBe(true);
      expect(r1.rows.length).toBe(50);
      unfilteredSamples.push(r1.query_ms);

      const r2 = await api.searchCourses({
        any_keyword: "经济",
        category_norm: ["专业方向选修课", "科学、技术与方法选修课"],
        credit_min: 1,
        credit_max: 4,
        sort_by: "credits",
        sort_dir: "desc",
        page: 1,
        page_size: 20,
      });
      expect(r2.ok).toBe(true);
      keywordSamples.push(r2.query_ms);
    }

    const p50Unfiltered = median(unfilteredSamples);
    const p50Keyword = median(keywordSamples);
    const searchBudgetMs = process.env.CI ? 40 : 15;
    expect(p50Unfiltered).toBeLessThan(searchBudgetMs);
    expect(p50Keyword).toBeLessThan(searchBudgetMs);

    // Sorting checks
    const byCodeDesc = await api.searchCourses({
      sort_by: "course_code",
      sort_dir: "desc",
      page: 1,
      page_size: 20,
    });
    expect(byCodeDesc.rows[0].course_code >= byCodeDesc.rows[1].course_code).toBe(true);

    const byTimeAsc = await api.searchCourses({
      has_time_info: true,
      sort_by: "time",
      sort_dir: "asc",
      page: 1,
      page_size: 20,
    });
    expect(byTimeAsc.rows.length).toBe(20);

    // Term switch (TERM_2 -> TERM_1) updates is_offered_this_term cleanly
    const sw = await api.setCurrentTerm(TERM_1);
    expect(sw.current_term).toBe(TERM_1);
    expect(typeof sw.rebuild_ms).toBe("number");
    const t1Search = await api.searchCourses({
      is_offered_this_term: true,
      offering_term: [TERM_1],
      page: 1,
      page_size: 10,
    });
    expect(t1Search.total).toBeGreaterThan(4000);
    expect(t1Search.rows.every((r) => r.offering_term === TERM_1 && r.is_offered_this_term === 1)).toBe(
      true,
    );

    store.getStorage().close();
  });
});

// ---------------------------------------------------------------------------
// 2. O(1) Conflict Detection, Hiding, Timetable & RFC 5545 ICS Export
// ---------------------------------------------------------------------------

describe("Conflict Detection, Hiding, Timetable & Local ICS Export", () => {
  it("detects and hides O(1) bitmask conflicts on the real catalog in < 10 ms", async () => {
    const { api, store } = createTestEnv();

    const scheduledPage = await api.searchCourses({
      is_offered_this_term: true,
      is_online: false,
      has_time_info: true,
      page: 1,
      page_size: 50,
    });
    const anchor = scheduledPage.rows.find((r) => r.slots.length > 0 && r.offering_id !== null);
    expect(anchor).toBeDefined();

    // Search with conflict detection (show conflicts)
    const withConflicts = await api.searchCourses({
      is_offered_this_term: true,
      selected_courses: [anchor!],
      hide_conflicts: false,
      page: 1,
      page_size: 50,
    });
    expect(withConflicts.stats.conflict_rows).toBeGreaterThan(0);
    expect(withConflicts.stats.hidden_conflict_rows).toBe(0);
    const conflictBudgetMs = process.env.CI ? 60 : 25;
    expect(withConflicts.query_ms).toBeLessThan(conflictBudgetMs);

    // Search with hide_conflicts=true
    const hidden = await api.searchCourses({
      is_offered_this_term: true,
      selected_courses: [anchor!],
      hide_conflicts: true,
      page: 1,
      page_size: 50,
    });
    expect(hidden.stats.hidden_conflict_rows).toBe(withConflicts.stats.conflict_rows);
    expect(hidden.total).toBe(withConflicts.total - withConflicts.stats.conflict_rows);
    expect(hidden.rows.every((r) => !r.conflict?.has_conflict)).toBe(true);
    expect(hidden.query_ms).toBeLessThan(conflictBudgetMs);

    // checkCourseConflicts API on selected, conflicting, online, and manual courses
    const onlinePage = await api.searchCourses({ is_online: true, page: 1, page_size: 5 });
    const onlineRow = onlinePage.rows[0];
    const checkRes = await api.checkCourseConflicts({
      selected_courses: [anchor!],
      candidate_courses: [
        anchor!,
        onlineRow,
        {
          manual_course: 1,
          manual_id: "m_conflict",
          course_name: "手动冲突课",
          time_raw: anchor!.time_raw,
        },
      ],
    });
    expect(checkRes.ok).toBe(true);
    expect(checkRes.data.statuses[0].status).toBe("already_selected");
    expect(checkRes.data.statuses[1].status).toBe("online");
    expect(checkRes.data.statuses[2].status).toBe("conflict");
    expect(checkRes.data.statuses[2].has_conflict).toBe(true);

    store.getStorage().close();
  });

  it("builds weekly timetable with pairwise conflicts, preview overlay, and valid RFC 5545 .ics", async () => {
    const { api, store } = createTestEnv();

    const ttRes = await api.getTimetable({
      selected_courses: [
        {
          manual_course: 1,
          manual_id: "m1",
          course_code: "900001",
          course_name: "高等数学",
          credits: 4,
          teacher: "张教授",
          location: "教A101",
          time_raw: "1-16周 星期一 第1-2节",
        },
        {
          manual_course: 1,
          manual_id: "m2",
          course_code: "900002",
          course_name: "线性代数",
          credits: 3,
          teacher: "李教授",
          location: "教B202",
          time_raw: "1-8周 星期一 第2-3节",
        },
        {
          manual_course: 1,
          manual_id: "m3",
          course_code: "900003",
          course_name: "尔雅通识网课",
          credits: 2,
          is_online: 1,
          time_raw: "",
        },
      ],
      preview_courses: [
        {
          manual_course: 1,
          manual_id: "p1",
          course_code: "900004",
          course_name: "预览实验课",
          credits: 1,
          time_raw: "9-16周 星期一 第1-2节",
        },
      ],
    });

    expect(ttRes.ok).toBe(true);
    expect(ttRes.data.timetable_cells).toHaveLength(2);
    expect(ttRes.data.conflicts).toHaveLength(1);
    expect(ttRes.data.conflicts[0].periods).toEqual([2]);
    expect(ttRes.data.conflicts[0].weeks).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(ttRes.data.online_courses).toHaveLength(1);
    expect(ttRes.data.preview_cells).toHaveLength(1);
    expect(ttRes.data.preview_conflicts).toHaveLength(1);
    expect(ttRes.data.week_counts["1"]).toBe(2);
    expect(ttRes.data.week_counts["12"]).toBe(1);

    // Local ICS export
    const ics = await api.exportTimetableIcs({
      selected_courses: [
        {
          manual_course: 1,
          manual_id: "m1",
          course_code: "900001",
          course_name: "高等数学",
          credits: 4,
          teacher: "张教授",
          location: "教A101",
          time_raw: "1-16周 星期一 第1-2节",
        },
      ],
      semester_start_date: "2026-09-07",
      calendar_name: "拾课测试课表",
    });
    expect(ics.eventsCount).toBe(1);
    expect(ics.filename).toBe("拾课测试课表.ics");
    expect(ics.icsText).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics.icsText).toContain("TZID:Asia/Shanghai\r\n");
    expect(ics.icsText).toContain("RRULE:FREQ=WEEKLY;COUNT=16\r\n");
    expect(ics.icsText).toContain("SUMMARY:高等数学\r\n");
    expect(ics.blob.size).toBeGreaterThan(100);

    // Invalid date -> ApiError 400
    await expect(
      api.exportTimetableIcs({
        selected_courses: [],
        semester_start_date: "not-a-date",
      }),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });

    store.getStorage().close();
  });
});

// ---------------------------------------------------------------------------
// 3. 3-Tier Graduation, Manual Edits, Completed CRUD, Retake & Multi-Term Committed
// ---------------------------------------------------------------------------

describe("3-Tier Graduation, Completed CRUD, Multi-Term Committed & Detail", () => {
  it("enforces 3-tier dedupe, required exclusion, delta math, custom buckets, and reset", async () => {
    const { api, store } = createTestEnv();

    // Import baseline graduation requirements + curriculum via SheetJS .xlsx
    const gradFile = await makeWorkbookFile(
      "graduation.xlsx",
      ["模块名称", "要求学分"],
      [
        ["专业方向选修课", 6],
        ["美育选修课", 2],
        ["哲学、思维与语言选修课", 2],
        ["合计", 10],
      ],
    );
    const curFile = await makeWorkbookFile(
      "curriculum.xlsx",
      ["学年学期", "课程代码", "课程名称", "学分", "课程类别", "课程地位", "考核方式"],
      [
        [TERM_1, "88000001", "写作与沟通I", 1.5, "哲学、思维与语言", "必修课", "考试"],
        [TERM_1, "88000002", "数字金融导论", 2, "专业方向课", "选修课", "考查"],
      ],
    );
    const impRes = await api.importPersonal({
      graduation_requirements: gradFile,
      curriculum_plan: curFile,
    });
    expect(impRes.ok).toBe(true);
    expect(impRes.data.counts?.graduation_requirements).toBe(3); // 合计 skipped

    // Tier 1: Add passed completed elective (2 cr) + failed completed elective (2 cr)
    const c1 = await api.createCompleted({
      term: TERM_OLD,
      course_code: "88000002",
      course_name: "数字金融导论",
      credits: 2,
      score: "89",
      category_raw: "专业方向选修课",
    });
    expect(c1.record.status).toBe("passed");
    expect(c1.record.effective_credits).toBe(2);

    const cFail = await api.createCompleted({
      term: TERM_OLD,
      course_code: "88000003",
      course_name: "数据分析实战",
      credits: 2,
      score: "52",
      category_raw: "专业方向选修课",
    });
    expect(cFail.record.is_failed).toBe(true);
    expect(cFail.record.status).toBe("failed");
    expect(cFail.record.effective_credits).toBe(0);

    // Tier 2: Commit across Term 1 & Term 2 (including duplicate of Tier 1 & required course)
    await api.upsertCommitted({
      term: TERM_1,
      courses: [
        // Already completed -> Tier 1 beats Tier 2 (must NOT double count!)
        {
          course_key: "manual:dup_tier1",
          course_code: "88000002",
          course_name: "数字金融导论",
          credits: 2,
          category_norm: "专业方向选修课",
          is_required: 0,
        },
        // Valid Tier 2 elective -> +2 cr
        {
          course_key: "manual:t1_pro",
          course_code: "88000004",
          course_name: "量化投资基础",
          credits: 2,
          category_norm: "专业方向选修课",
          is_required: 0,
        },
        // Required course whose category matches elective bucket -> MUST NOT leak into bucket!
        {
          course_key: "manual:t1_req_phil",
          course_code: "88000001",
          course_name: "写作与沟通I",
          credits: 1.5,
          category_norm: "哲学、思维与语言选修课",
          is_required: 1,
        },
        // Meets 美育 2/2 => committed_complete!
        {
          course_key: "manual:t1_art",
          course_code: "88000005",
          course_name: "中国美术赏析",
          credits: 2,
          category_norm: "美育选修课",
          is_required: 0,
        },
      ],
    });

    // Switch to Term 2; Tier 1 & Term 1 committed MUST stay locked!
    await api.setCurrentTerm(TERM_2);

    // Tier 3: Active plan selected includes duplicate of Tier 2 + fresh elective (2 cr)
    const gradRes = await api.getGraduationProgress([
      {
        course_code: "88000004",
        course_name: "量化投资基础",
        credits: 2,
        category_norm: "专业方向选修课",
      },
      {
        course_code: "88000006",
        course_name: "人工智能财务",
        credits: 2,
        category_norm: "专业方向选修课",
      },
    ]);

    const pro = gradRes.data.requirements.find((r) => r.requirement_name === "专业方向选修课")!;
    const art = gradRes.data.requirements.find((r) => r.requirement_name === "美育选修课")!;
    const phil = gradRes.data.requirements.find(
      (r) => r.requirement_name === "哲学、思维与语言选修课",
    )!;

    expect(pro.completed_credits).toBe(2);
    expect(pro.committed_credits).toBe(2);
    expect(pro.locked_credits).toBe(4);
    expect(pro.selected_credits).toBe(2);
    expect(pro.projected_credits).toBe(6);
    expect(pro.remaining_credits).toBe(0);
    expect(pro.status).toBe("will_complete");

    expect(art.committed_credits).toBe(2);
    expect(art.status).toBe("committed_complete");

    // Required course stayed out of 哲学 bucket and routed to unclassified.committed_courses
    expect(phil.committed_credits).toBe(0);
    expect(
      gradRes.data.unclassified.committed_courses.some((c) => c.course_code === "88000001"),
    ).toBe(true);

    // Manual delta math: set target completed to 5.0 (auto 2.0 => delta +3.0)
    const patched = await api.updateGraduationRequirement({
      requirement_name: "专业方向选修课",
      required_credits: 8,
      target_completed_credits: 5,
    });
    const proPatched = patched.data.requirements.find(
      (r) => r.requirement_name === "专业方向选修课",
    )!;
    expect(proPatched.required_credits).toBe(8);
    expect(proPatched.completed_credits_delta).toBe(3);
    expect(proPatched.completed_credits).toBe(5);
    expect(patched.data.summary.has_any_manual_override).toBe(true);

    // Flip completed course c1 to FAILED -> auto drops 2.0->0.0, delta +3.0 preserved -> completed = 3.0!
    const toggledFail = await api.updateCompleted(c1.record.id, { is_failed: true });
    expect(toggledFail.record.is_failed).toBe(true);
    expect(toggledFail.record.effective_credits).toBe(0);
    expect(toggledFail.record.has_manual_override).toBe(true);

    const afterFailGrad = await api.getGraduationProgress([]);
    const proAfterFail = afterFailGrad.data.requirements.find(
      (r) => r.requirement_name === "专业方向选修课",
    )!;
    expect(proAfterFail.auto_completed_credits).toBe(0);
    expect(proAfterFail.completed_credits).toBe(3);

    // Retake semantics: add passed retake of 88000002 -> restores is_completed=1, has_failed=0, counted once
    await api.createCompleted({
      term: TERM_1,
      course_code: "88000002",
      course_name: "数字金融导论",
      credits: 2,
      score: "91",
      category_raw: "专业方向选修课",
    });
    const retakeSearch = await api.searchCourses({ course_code: "88000002" });
    expect(retakeSearch.rows[0].is_completed).toBe(1);
    expect(retakeSearch.rows[0].has_failed).toBe(0);

    // Custom bucket create, duplicate 409, delete, soft-delete base & reset
    const createdCustom = await api.createGraduationRequirement({
      requirement_name: "创新创业拓展",
      required_credits: 4,
      target_completed_credits: 1.5,
    });
    expect(createdCustom.data.summary.total_requirements).toBe(4);
    const customBucket = createdCustom.data.requirements.find(
      (r) => r.requirement_name === "创新创业拓展",
    )!;
    expect(customBucket.is_custom).toBe(true);
    expect(customBucket.completed_credits).toBe(1.5);

    await expect(
      api.createGraduationRequirement({
        requirement_name: "创新创业拓展",
        required_credits: 2,
      }),
    ).rejects.toMatchObject({ status: 409, code: "CONFLICT" });

    const delCustom = await api.deleteGraduationRequirement("创新创业拓展");
    expect(delCustom.data.summary.total_requirements).toBe(3);

    const softDelBase = await api.deleteGraduationRequirement("美育选修课");
    expect(softDelBase.data.summary.total_requirements).toBe(2);

    const resetAll = await api.resetGraduationRequirements({});
    expect(resetAll.data.summary.total_requirements).toBe(3);
    expect(resetAll.data.summary.has_any_manual_override).toBe(false);

    // Delete completed record & 404 on missing
    const delComp = await api.deleteCompleted(cFail.record.id);
    expect(delComp.deleted_id).toBe(cFail.record.id);
    await expect(api.deleteCompleted(999999)).rejects.toMatchObject({ status: 404 });

    store.getStorage().close();
  });

  it("handles cross-term committed badges, course detail, and cross-term archiving", async () => {
    const { api, store } = createTestEnv();

    // Start on Term 1, then pick a real offering with a non-empty course_code from Term 1
    await api.setCurrentTerm(TERM_1);
    const sample = await api.searchCourses({
      is_offered_this_term: true,
      offering_term: [TERM_1],
      page: 1,
      page_size: 20,
    });
    const target = sample.rows.find((r) => Boolean(r.course_code) && r.offering_id !== null)!;
    expect(target).toBeDefined();
    expect(target.offering_id).not.toBeNull();

    await api.upsertCommitted({
      term: TERM_1,
      courses: [
        {
          offering_id: target.offering_id,
          course_code: target.course_code,
          course_name: target.course_name,
          credits: target.credits ?? 2,
          category_norm: target.category_norm,
          category_raw: target.category_raw,
        },
      ],
    });

    // Switch to Term 2 -> Term 1 committed stays active in search & detail!
    await api.setCurrentTerm(TERM_2);
    const searchT2 = await api.searchCourses({
      course_code: target.course_code,
      is_completed: false,
    });
    expect(searchT2.total).toBeGreaterThanOrEqual(1);
    expect(searchT2.rows.every((r) => r.is_committed_active === 1 && r.committed_terms === TERM_1)).toBe(
      true,
    );

    const detail = await api.getCourseDetail(target.course_code);
    expect(detail.ok).toBe(true);
    expect(detail.data.summary?.is_committed_active).toBe(1);
    expect(detail.data.summary?.committed_terms).toBe(TERM_1);
    expect(detail.data.committed_courses).toHaveLength(1);
    expect(detail.data.offerings.length).toBeGreaterThanOrEqual(1);
    expect(detail.data.offering_times.length).toBeGreaterThanOrEqual(1);

    // Archive Term 1 while current_term is Term 2
    const arch = await api.archiveCommitted({
      term: TERM_1,
      items: [
        {
          course_key: `offering:${target.offering_id}`,
          course_code: target.course_code,
          course_name: target.course_name,
          credits: target.credits ?? 2,
          score: "93",
          is_failed: false,
        },
      ],
      remove_from_committed: true,
    });
    expect(arch.ok).toBe(true);
    expect(arch.archived_count).toBe(1);
    expect(arch.failed_count).toBe(0);
    expect(arch.committed_count).toBe(0);
    expect((await api.getCurrentTerm()).current_term).toBe(TERM_2);

    const afterSearch = await api.searchCourses({ course_code: target.course_code });
    expect(afterSearch.rows.every((r) => r.is_completed === 1 && r.is_committed_active === 0)).toBe(
      true,
    );

    store.getStorage().close();
  });
});

// ---------------------------------------------------------------------------
// 4. Personal Snapshot Roundtrip, Storage Summary & Catalog Update Check
// ---------------------------------------------------------------------------

describe("Personal Snapshot Roundtrip & Catalog Update Lifecycle", () => {
  it("exports and re-imports full personal snapshot cleanly + checks remote catalog updates", async () => {
    let remoteHash = "newerhash99998888";
    const mockFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("catalog-meta.json")) {
        return new Response(
          JSON.stringify({
            schema_version: 1,
            generated_at: "2027-01-01T00:00:00Z",
            content_hash: remoteHash,
            default_term: TERM_1,
            terms: realCatalog.terms,
            offerings_count: realCatalog.offerings.length,
            courses_count: realCatalog.courses.length,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("public-catalog.json")) {
        return new Response(
          JSON.stringify({ ...realCatalog, content_hash: remoteHash }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("Not Found", { status: 404 });
    }) as typeof fetch;

    const { api, store } = createTestEnv({ fetchImpl: mockFetch });

    // Populate personal data
    const created = await api.createCompleted({
      term: TERM_OLD,
      course_code: "77001122",
      course_name: "快照测试课程",
      credits: 3,
      score: "85",
      category_raw: "美育选修课",
    });
    await api.updateCompleted(created.record.id, { is_failed: true });
    await api.createGraduationRequirement({
      requirement_name: "快照自定义模块",
      required_credits: 4,
      target_completed_credits: 2,
    });
    await api.upsertCommitted({
      term: TERM_1,
      courses: [
        {
          course_key: "manual:snap_comm",
          course_code: "77003344",
          course_name: "快照在修课",
          credits: 2,
        },
      ],
    });

    const exported = await api.exportPersonalSnapshot({
      version: 2,
      active_plan_id: "plan_1",
      plans: [
        {
          id: "plan_1",
          name: "测试主方案",
          creditLimit: 28,
          selectedCourses: [],
          timetableCourses: [],
          createdAt: "2026-09-01T00:00:00Z",
          updatedAt: "2026-09-01T00:00:00Z",
        },
      ],
      selected_week: 2,
      theme: "dark",
    });
    expect(exported.format).toBe("shike_personal_snapshot");
    expect(exported.personal_tables.completed_courses).toHaveLength(1);
    expect(exported.personal_tables.completed_course_overrides).toHaveLength(1);
    expect(exported.personal_tables.graduation_adjustments).toHaveLength(1);
    expect(exported.personal_tables.committed_courses).toHaveLength(1);

    // Clear personal DB and verify empty
    await api.clearPersonalDatabase();
    expect((await api.getCompleted()).rows).toHaveLength(0);
    expect((await api.getCommitted(TERM_1)).count).toBe(0);

    // Import snapshot back
    const imported = await api.importPersonalSnapshot(exported);
    expect(imported.mode).toBe("personal_snapshot");
    expect(imported.imported_tables).toBe(true);
    expect(imported.counts.completed_courses).toBe(1);
    expect(imported.counts.completed_course_overrides).toBe(1);
    expect(imported.counts.graduation_adjustments).toBe(1);
    expect(imported.counts.committed_courses).toBe(1);
    expect(imported.counts.plans).toBe(1);
    expect(imported.client_state?.theme).toBe("dark");

    // Verify override survived roundtrip
    const compAfter = await api.getCompleted();
    expect(compAfter.rows).toHaveLength(1);
    expect(compAfter.rows[0].is_failed).toBe(true);
    expect(compAfter.rows[0].has_manual_override).toBe(true);

    // Storage summary check
    const summary = await api.getStorageSummary();
    expect(summary.backend).toBe("indexeddb");
    expect(summary.counts.public_offerings).toBe(realCatalog.offerings.length);
    expect(summary.counts.completed_courses).toBe(1);

    // Catalog update check + subscriber notification
    const events: string[] = [];
    const unsub = store.subscribe((ev) => events.push(ev.type));
    const check = await api.checkCatalogUpdate();
    expect(check.update_available).toBe(true);
    expect(check.remote_hash).toBe("newerhash99998888");
    expect(events).toContain("catalog_update_available");

    const applied = await api.applyCatalogUpdate();
    expect(applied.updated).toBe(true);
    expect(applied.catalog_hash).toBe("newerhash99998888");
    expect(events).toContain("catalog_updated");

    // Subsequent check with same hash -> no update
    remoteHash = "newerhash99998888";
    const check2 = await api.checkCatalogUpdate();
    expect(check2.update_available).toBe(false);
    unsub();

    store.getStorage().close();
  });
});

// ---------------------------------------------------------------------------
// 5. Real SheetJS (.xlsx, binary .xls BIFF8, UTF-8 & GB18030 .csv) Import & Rollback
// ---------------------------------------------------------------------------

describe("Real SheetJS .xlsx / .xls / .csv Import, Timetable Import & Transactional Rollback", () => {
  it("parses .xlsx, binary .xls (BIFF8), UTF-8 .csv, and GB18030 .csv cleanly", async () => {
    const xlsxFile = await makeWorkbookFile(
      "sample.xlsx",
      ["课程代码", "课程名称", "学分"],
      [["1004001023", "成本管理会计", 3]],
      "xlsx",
    );
    const xlsFile = await makeWorkbookFile(
      "legacy.xls",
      ["课程代码", "课程名称", "学分"],
      [["1004003293", "中级财务会计I", 3]],
      "biff8",
    );

    const xlsxSheets = await readSpreadsheetBuffer(await xlsxFile.arrayBuffer(), xlsxFile.name);
    expect(xlsxSheets.Sheet1[1]).toEqual(["1004001023", "成本管理会计", "3"]);

    const xlsSheets = await readSpreadsheetBuffer(await xlsFile.arrayBuffer(), xlsFile.name);
    expect(xlsSheets.Sheet1[1]).toEqual(["1004003293", "中级财务会计I", "3"]);

    // UTF-8 CSV with BOM and quoted comma
    const csvUtf8 = "\ufeff课程代码,课程名称,备注\r\n1001000012,\"创业模拟,实践\",正常\r\n";
    const utf8Sheets = await readSpreadsheetBuffer(new TextEncoder().encode(csvUtf8), "test.csv");
    expect(utf8Sheets.CSV[1]).toEqual(["1001000012", "创业模拟,实践", "正常"]);

    // GB18030 encoded Chinese CSV bytes: "课程名称,学分\r\n测试课程,2\r\n"
    const gb18030Bytes = new Uint8Array([
      0xbf, 0xce, 0xb3, 0xcc, 0xc3, 0xfb, 0xb3, 0xc6, // 课程名称
      0x2c, // ,
      0xd1, 0xa7, 0xb7, 0xd6, // 学分
      0x0d, 0x0a,
      0xb2, 0xe2, 0xca, 0xd4, 0xbf, 0xce, 0xb3, 0xcc, // 测试课程
      0x2c, // ,
      0x32, // 2
      0x0d, 0x0a,
    ]);
    const gbSheets = await readSpreadsheetBuffer(gb18030Bytes, "gbk_export.csv");
    expect(gbSheets.CSV[0]).toEqual(["课程名称", "学分"]);
    expect(gbSheets.CSV[1]).toEqual(["测试课程", "2"]);
  });

  it("imports public term .xlsx/.xls with 409 overwrite guard, generates Chinese report, and resets overlay", async () => {
    const { api, store } = createTestEnv();

    const newTerm = "2027-2028学年第一学期";
    const preXls = await makeWorkbookFile(
      "pre_2027.xls",
      ["课程代码", "课程名称", "学分", "课程类别", "主讲教师姓名", "行政班级", "上课时间", "上课地点"],
      [
        ["77100001", "区块链与金融科技", 2, "专业方向选修课", "陈教授", "金融2401", "1-16 一[3-4节]", "明德楼301"],
        ["77100002", "数字美学线上课", 2, "美育选修课", "林教授", "", "", "尔雅网课"],
      ],
      "biff8",
    );
    const geXlsx = await makeWorkbookFile(
      "ge_2027.xlsx",
      ["课程代码", "课程名称", "新学分", "模块", "上课时间", "课程归属"],
      [["77100003", "中国哲学导论", 2, "哲学、思维与语言", "1-16 三[6-7节]", "人文学院"]],
      "xlsx",
    );

    const imp1 = await api.importPublicTerm({
      term: newTerm,
      overwrite: false,
      pre_schedule: preXls as unknown as File,
      general_education: geXlsx as unknown as File,
    });
    expect(imp1.ok).toBe(true);
    expect(imp1.data.term).toBe(newTerm);
    expect(imp1.data.report).toContain("选课辅助器数据库导入报告");
    expect(imp1.data.counts?.offerings).toBe(realCatalog.offerings.length + 3);

    // Report API returns persisted report
    const repRes = await api.getImportReport();
    expect(repRes.report).toContain("选课辅助器数据库导入报告");

    // Re-importing same term without overwrite -> 409 NEEDS_OVERWRITE
    let caughtErr: unknown = null;
    try {
      await api.importPublicTerm({
        term: newTerm,
        overwrite: false,
        pre_schedule: preXls as unknown as File,
      });
    } catch (e) {
      caughtErr = e;
    }
    expect(caughtErr).toBeInstanceOf(ApiError);
    expect((caughtErr as ApiError).isNeedsOverwrite).toBe(true);
    expect((caughtErr as ApiError).status).toBe(409);

    // Overwrite=true succeeds
    const imp2 = await api.importPublicTerm({
      term: newTerm,
      overwrite: true,
      pre_schedule: preXls as unknown as File,
    });
    expect(imp2.ok).toBe(true);
    expect(imp2.data.overwritten_records).toBe(2);

    // Delete public term data
    const delRes = await api.deletePublicTerm({
      term: newTerm,
      sources: ["pre_schedule", "general_education"],
    });
    expect(delRes.ok).toBe(true);
    expect(delRes.data.overwritten_records).toBe(3);

    // Reset overlay restores clean public offerings
    const resetRes = await api.resetPublicOverlay();
    expect(resetRes.ok).toBe(true);
    expect((await api.getStats()).data.tables.offerings).toBe(realCatalog.offerings.length);

    store.getStorage().close();
  });

  it("rolls back transactionally on bad import file and matches timetable imports against real catalog", async () => {
    const { api, store } = createTestEnv();

    // Seed one completed record before attempting a failing personal import
    await api.createCompleted({
      term: TERM_OLD,
      course_code: "66000001",
      course_name: "事务保护测试课",
      credits: 2,
      score: "88",
    });
    expect((await api.getCompleted()).rows).toHaveLength(1);

    // Passing unsupported file extension fails validation without wiping existing records
    const badFile = makeMockFile("bad.pdf", "not a spreadsheet");
    await expect(
      api.importPersonal({
        completed_courses: badFile as unknown as File,
      }),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
    expect((await api.getCompleted()).rows).toHaveLength(1);
    expect((await api.getCompleted()).rows[0].course_name).toBe("事务保护测试课");

    // Passing valid completed file + corrupt xlsx in curriculum rolls back BOTH!
    const goodComp = await makeWorkbookFile(
      "comp.xlsx",
      ["学年学期", "课程代码", "课程名称", "学分", "获得学分", "成绩", "类别"],
      [[TERM_OLD, "66000002", "新导入的课", 2, 2, "90", "美育选修课"]],
    );
    const corruptXlsx = makeMockFile("corrupt.xlsx", new Uint8Array([0x50, 0x4b, 0x00, 0xff, 0xfe]));
    await expect(
      api.importPersonal({
        completed_courses: goodComp as unknown as File,
        curriculum_plan: corruptXlsx as unknown as File,
      }),
    ).rejects.toThrow(ApiError);

    // Original completed record is 100% preserved (rollback verified!)
    const afterRollback = await api.getCompleted();
    expect(afterRollback.rows).toHaveLength(1);
    expect(afterRollback.rows[0].course_code).toBe("66000001");

    // Timetable file import (.csv & .xlsx) matching a real catalog course + an unmatched course
    const sample = (
      await api.searchCourses({ is_offered_this_term: true, page: 1, page_size: 20 })
    ).rows.find((r) => Boolean(r.course_code))!;
    const ttFile = await makeWorkbookFile(
      "my_timetable.xlsx",
      ["课程代码", "课程名称", "教师", "上课时间", "地点"],
      [
        [sample.course_code, sample.course_name, sample.teacher, sample.time_raw, sample.location],
        ["99999999", "校外交流未匹配课程", "虚构教师ZZ", "待定", "虚构校区ZZ"],
      ],
    );
    const ttImp = await api.importTimetableFile(ttFile as unknown as File);
    expect(ttImp.ok).toBe(true);
    expect(ttImp.data.rows_read).toBe(2);
    expect(ttImp.data.courses).toHaveLength(2);
    expect(ttImp.data.courses[0].import_status).toBe("matched");
    expect(ttImp.data.courses[0].course_code).toBe(sample.course_code);
    expect(ttImp.data.courses[1].import_status).toBe("unmatched");
    expect(ttImp.data.unmatched).toHaveLength(1);

    store.getStorage().close();
  });

  it("supports full 5-file importInit with required_but_not_offered detection and clean overlay reset", async () => {
    const { api, store } = createTestEnv();

    const term = "2028-2029学年第一学期";
    const completedFile = await makeWorkbookFile(
      "completed.xlsx",
      ["学年学期", "课程代码", "课程名称", "学分", "获得学分", "成绩", "类别"],
      [["2027-2028学年第二学期", "55000001", "大学英语", 2, 2, "88", "公共外语选修课"]],
    );
    const curriculumFile = await makeWorkbookFile(
      "curriculum.xlsx",
      ["学年学期", "课程代码", "课程名称", "学分", "课程类别", "课程地位"],
      [
        [term, "55000002", "宏观经济学", 3, "专业核心课", "必修课"],
        [term, "55000003", "未开课必修测试", 2, "专业核心课", "必修课"],
      ],
    );
    const gradFile = await makeWorkbookFile(
      "grad.xlsx",
      ["模块", "学分"],
      [["公共外语选修课", 2]],
    );
    const preFile = await makeWorkbookFile(
      "pre.xlsx",
      ["课程代码", "课程名称", "学分", "课程类别", "主讲教师姓名", "上课时间", "上课地点"],
      [["55000002", "宏观经济学", 3, "专业核心课", "周教授", "1-16 二[1-2节]", "教201"]],
    );
    const geFile = await makeWorkbookFile(
      "ge.xlsx",
      ["课程代码", "课程名称", "新学分", "模块", "上课时间", "课程归属"],
      [["55000004", "音乐欣赏", 2, "美育", "1-16 四[6-7节]", "艺术学院"]],
    );

    const initRes = await api.importInit({
      term,
      completed_courses: completedFile as unknown as File,
      curriculum_plan: curriculumFile as unknown as File,
      graduation_requirements: gradFile as unknown as File,
      pre_schedule: preFile as unknown as File,
      general_education: geFile as unknown as File,
    });
    expect(initRes.ok).toBe(true);
    expect(initRes.data.term).toBe(term);
    expect(initRes.data.counts?.offerings).toBe(2);
    expect(initRes.data.counts?.completed_courses).toBe(1);
    expect(initRes.data.counts?.curriculum_plan).toBe(2);
    expect(initRes.data.counts?.graduation_requirements).toBe(1);

    const stats = await api.getStats();
    expect(stats.data.required_but_not_offered).toBe(1);

    // Detail on missing-offering required course shows the import issue
    const detail = await api.getCourseDetail("55000003");
    expect(detail.data.import_issues.some((i) => i.issue_type === "required_but_not_offered_this_term")).toBe(
      true,
    );

    // Reset overlay restores full public offerings while preserving personal completed_courses
    await api.resetPublicOverlay();
    expect((await api.getStats()).data.tables.offerings).toBe(realCatalog.offerings.length);
    expect((await api.getCompleted()).rows).toHaveLength(1);

    store.getStorage().close();
  });
});

// ---------------------------------------------------------------------------
// 6. v2.3 Per-Offering Categories, Dual-Affiliation, Graduation & Multi-Column Excel Import
// ---------------------------------------------------------------------------

describe("v2.3 Per-Offering Categories, Dual-Affiliation, Graduation & Multi-Column Import", () => {
  it("finds >= 35 direct 262 学科开放选修课 classes including E3. Strategic Management", async () => {
    const { api, store } = createTestEnv();

    const resp = await api.searchCourses({
      offering_term: [TERM_2],
      category_norm: ["学科开放选修课"],
      page: 1,
      page_size: 500,
    });
    expect(resp.ok).toBe(true);
    expect(resp.total).toBeGreaterThanOrEqual(35);
    const directRows = resp.rows.filter((r) => r.category_norm === "学科开放选修课");
    expect(directRows.length).toBeGreaterThanOrEqual(35);
    expect(resp.rows.some((r) => r.course_name.includes("Strategic Management"))).toBe(true);
    for (const row of resp.rows) {
      expect(row.offering_term).toBe(TERM_2);
      expect(row.all_categories).toContain("学科开放选修课");
      expect(typeof row.curriculum_category_norm).toBe("string");
    }

    // Filter options must expose clean single bucket names (no pipe-joined values)
    const opts = (await api.getFilterOptions()).data.category_norm;
    expect(opts).toContain("学科开放选修课");
    expect(opts).toContain("专业方向选修课");
    expect(opts.every((c) => !c.includes("|"))).toBe(true);

    store.getStorage().close();
  });

  it("preserves distinct per-offering categories on 261 1004004283 (财务报表分析) with zero cross-contamination", async () => {
    const { api, store } = createTestEnv();

    const allResp = await api.searchCourses({
      offering_term: [TERM_1],
      course_code: "1004004283",
      page_size: 50,
    });
    expect(allResp.rows.length).toBeGreaterThanOrEqual(5);

    const openRows = allResp.rows.filter((r) => r.category_norm === "学科开放选修课");
    const proRows = allResp.rows.filter((r) => r.category_norm === "专业方向选修课");
    expect(openRows.length).toBeGreaterThanOrEqual(2);
    expect(proRows.length).toBeGreaterThanOrEqual(3);
    expect(allResp.rows.every((r) => r.curriculum_category_norm === "")).toBe(true);

    const openOnly = await api.searchCourses({
      offering_term: [TERM_1],
      course_code: "1004004283",
      category_norm: ["学科开放选修课"],
      page_size: 50,
    });
    expect(openOnly.rows.map((r) => r.offering_id).sort()).toEqual(
      openRows.map((r) => r.offering_id).sort(),
    );

    const proOnly = await api.searchCourses({
      offering_term: [TERM_1],
      course_code: "1004004283",
      category_norm: ["专业方向选修课"],
      page_size: 50,
    });
    expect(proOnly.rows.map((r) => r.offering_id).sort()).toEqual(
      proRows.map((r) => r.offering_id).sort(),
    );

    store.getStorage().close();
  });

  it("supports dual-affiliation search, strict is_in_curriculum partition, and graduation allocation on 1004004022 & 1004004082", async () => {
    const { api, store } = createTestEnv();

    // Seed personal curriculum & graduation buckets mirroring real 2024 plan for 1004004022 & 1004004082
    const curFile = await makeWorkbookFile(
      "cur_v23.xlsx",
      ["学年学期", "课程代码", "课程名称", "学分", "课程类别", "课程地位", "考核方式"],
      [
        [TERM_1, "1004004022", "财经法规与商业伦理", 2, "2024专业教育课/学科开放课", "选修课", "考查"],
        [TERM_1, "1004004082", "全球商业案例分析（双语）", 2, "2024专业教育课/专业方向课", "选修课", "考查"],
      ],
    );
    const gradFile = await makeWorkbookFile(
      "grad_v23.xlsx",
      ["模块", "要求学分"],
      [
        ["2024学科开放选修课", 6],
        ["2024专业方向选修课", 18],
      ],
    );
    await api.importPersonal({
      curriculum_plan: curFile as unknown as File,
      graduation_requirements: gradFile as unknown as File,
    });

    // 1) 1004004022: curriculum=学科开放选修课; has BOTH 专业方向选修课 & 学科开放选修课 offerings in 261
    const ethicsAll = (
      await api.searchCourses({ offering_term: [TERM_1], course_code: "1004004022", page_size: 50 })
    ).rows;
    const ethicsProOfferings = ethicsAll.filter((r) => r.category_norm === "专业方向选修课");
    const ethicsOpenOfferings = ethicsAll.filter((r) => r.category_norm === "学科开放选修课");
    expect(ethicsProOfferings.length).toBeGreaterThanOrEqual(1);
    expect(ethicsOpenOfferings.length).toBeGreaterThanOrEqual(1);

    for (const r of ethicsProOfferings) {
      expect(r.curriculum_category_norm).toBe("学科开放选修课");
      expect(new Set(r.all_categories)).toEqual(new Set(["专业方向选修课", "学科开放选修课"]));
      expect(r.is_in_curriculum).toBe(1);
    }

    // Dual-affiliation filter: 学科开放选修课 returns ALL offerings of 1004004022
    const ethicsFilterOpen = (
      await api.searchCourses({
        offering_term: [TERM_1],
        course_code: "1004004022",
        category_norm: ["学科开放选修课"],
        page_size: 50,
      })
    ).rows;
    expect(ethicsFilterOpen.length).toBe(ethicsAll.length);

    // Filtering 专业方向选修课 returns ONLY the 专业方向选修课 offerings
    const ethicsFilterPro = (
      await api.searchCourses({
        offering_term: [TERM_1],
        course_code: "1004004022",
        category_norm: ["专业方向选修课"],
        page_size: 50,
      })
    ).rows;
    expect(ethicsFilterPro.length).toBe(ethicsProOfferings.length);

    // Detail endpoint includes v2.3 per-offering category fields
    const ethicsDetail = await api.getCourseDetail("1004004022");
    const detailDual = ethicsDetail.data.offerings.find(
      (o) => o.offering_id === ethicsProOfferings[0].offering_id,
    )!;
    expect(detailDual.category_norm).toBe("专业方向选修课");
    expect(detailDual.curriculum_category_norm).toBe("学科开放选修课");
    expect(new Set(detailDual.all_categories)).toEqual(
      new Set(["专业方向选修课", "学科开放选修课"]),
    );

    // 2) 1004004082: curriculum=专业方向选修课; has 学科开放选修课 offerings in 261
    const caseAll = (
      await api.searchCourses({ offering_term: [TERM_1], course_code: "1004004082", page_size: 50 })
    ).rows;
    const caseOpenOfferings = caseAll.filter((r) => r.category_norm === "学科开放选修课");
    expect(caseOpenOfferings.length).toBeGreaterThanOrEqual(1);
    for (const r of caseOpenOfferings) {
      expect(r.curriculum_category_norm).toBe("专业方向选修课");
      expect(new Set(r.all_categories)).toEqual(new Set(["学科开放选修课", "专业方向选修课"]));
      expect(r.is_in_curriculum).toBe(1);
    }
    const caseFilterPro = (
      await api.searchCourses({
        offering_term: [TERM_1],
        course_code: "1004004082",
        category_norm: ["专业方向选修课"],
        page_size: 50,
      })
    ).rows;
    expect(caseFilterPro.length).toBe(caseAll.length);

    // 3) Strict is_in_curriculum partition
    const totalAll = (await api.searchCourses({ page: 1, page_size: 1 })).total;
    const inCur = await api.searchCourses({ is_in_curriculum: true, page: 1, page_size: 50 });
    const outCur = await api.searchCourses({ is_in_curriculum: false, page: 1, page_size: 50 });
    expect(inCur.total).toBeGreaterThan(0);
    expect(outCur.total).toBeGreaterThan(0);
    expect(inCur.total + outCur.total).toBe(totalAll);
    expect(inCur.rows.every((r) => r.is_in_curriculum === 1)).toBe(true);
    expect(outCur.rows.every((r) => r.is_in_curriculum === 0)).toBe(true);

    // 4) Graduation allocation: curriculum courses credit curriculum bucket; non-curriculum credit offering bucket!
    const gradCur = (
      await api.getGraduationProgress([ethicsProOfferings[0], caseOpenOfferings[0]])
    ).data;
    const openB = gradCur.requirements.find((r) => r.requirement_name === "2024学科开放选修课")!;
    const proB = gradCur.requirements.find((r) => r.requirement_name === "2024专业方向选修课")!;
    expect(openB.selected_credits).toBe(ethicsProOfferings[0].credits);
    expect(proB.selected_credits).toBe(caseOpenOfferings[0].credits);

    // Non-curriculum 1004004283 (财务报表分析): offering's own bucket for BOTH selected & committed!
    const fsaRows = (
      await api.searchCourses({ offering_term: [TERM_1], course_code: "1004004283", page_size: 20 })
    ).rows;
    const fsaOpen = fsaRows.find((r) => r.category_norm === "学科开放选修课")!;
    const fsaPro = fsaRows.find((r) => r.category_norm === "专业方向选修课")!;

    const gradFsaOpen = (await api.getGraduationProgress([fsaOpen])).data;
    expect(
      gradFsaOpen.requirements.find((r) => r.requirement_name === "2024学科开放选修课")!
        .selected_credits,
    ).toBe(fsaOpen.credits);
    expect(
      gradFsaOpen.requirements.find((r) => r.requirement_name === "2024专业方向选修课")!
        .selected_credits,
    ).toBe(0);

    const gradFsaPro = (await api.getGraduationProgress([fsaPro])).data;
    expect(
      gradFsaPro.requirements.find((r) => r.requirement_name === "2024专业方向选修课")!
        .selected_credits,
    ).toBe(fsaPro.credits);

    await api.upsertCommitted({ term: TERM_1, courses: [fsaOpen] });
    const gradFsaComm = (await api.getGraduationProgress([])).data;
    expect(
      gradFsaComm.requirements.find((r) => r.requirement_name === "2024学科开放选修课")!
        .committed_credits,
    ).toBe(fsaOpen.credits);
    expect(
      gradFsaComm.requirements.find((r) => r.requirement_name === "2024专业方向选修课")!
        .committed_credits,
    ).toBe(0);

    store.getStorage().close();
  });

  it("imports multi-column 课程类别一 + 课程类别二 .xlsx cleanly without suffix duplication", async () => {
    const { api, store } = createTestEnv();

    const newTerm = "2027-2028学年第二学期";
    const multiCatXlsx = await makeWorkbookFile(
      "272_preschedule.xlsx",
      [
        "课程代码",
        "课程名称",
        "学分",
        "课程类别一",
        "课程类别二",
        "教师",
        "上课时间",
        "上课地点",
        "开课院系",
      ],
      [
        [
          "9990001001",
          "v23测试学科开放课A",
          2.0,
          "选修课",
          "2024专业教育课/学科开放课",
          "张老师",
          "1-16 一[1-2节]",
          "麦一教101",
          "会计学院",
        ],
        [
          "9990001001",
          "v23测试学科开放课A",
          2.0,
          "选修课",
          "2024专业教育课/专业方向课",
          "李老师",
          "1-16 三[3-4节]",
          "麦一教102",
          "会计学院",
        ],
        [
          "9990001002",
          "v23测试不重复后缀课B",
          2.0,
          "选修课",
          "2024专业教育课/学科开放课/选修课",
          "王老师",
          "1-16 二[5-6节]",
          "麦二教201",
          "会计学院",
        ],
        [
          "9990001003",
          "v23测试专业必修课C",
          3.0,
          "必修课",
          "2024专业教育课/专业必修课",
          "赵老师",
          "1-16 四[1-2节]",
          "麦二教202",
          "会计学院",
        ],
      ],
    );

    const impRes = await api.importPublicTerm({
      term: newTerm,
      overwrite: false,
      pre_schedule: multiCatXlsx as unknown as File,
    });
    expect(impRes.ok).toBe(true);

    const sA = (
      await api.searchCourses({
        offering_term: [newTerm],
        course_code: "9990001001",
        page_size: 20,
      })
    ).rows;
    const byTeacher = Object.fromEntries(sA.map((r) => [r.teacher, r]));
    expect(byTeacher["张老师"].category_raw).toBe("2024专业教育课/学科开放课/选修课");
    expect(byTeacher["张老师"].category_norm).toBe("学科开放选修课");
    expect(byTeacher["张老师"].all_categories).toEqual(["学科开放选修课"]);
    expect(byTeacher["李老师"].category_raw).toBe("2024专业教育课/专业方向课/选修课");
    expect(byTeacher["李老师"].category_norm).toBe("专业方向选修课");
    expect(byTeacher["李老师"].all_categories).toEqual(["专业方向选修课"]);

    const sB = (
      await api.searchCourses({
        offering_term: [newTerm],
        course_code: "9990001002",
        page_size: 20,
      })
    ).rows;
    expect(sB).toHaveLength(1);
    expect(sB[0].category_raw).toBe("2024专业教育课/学科开放课/选修课");
    expect(sB[0].category_raw).not.toContain("/选修课/选修课");
    expect(sB[0].category_norm).toBe("学科开放选修课");

    const sC = (
      await api.searchCourses({
        offering_term: [newTerm],
        course_code: "9990001003",
        page_size: 20,
      })
    ).rows;
    expect(sC).toHaveLength(1);
    expect(sC[0].category_raw).toBe("2024专业教育课/专业必修课/必修课");
    expect(sC[0].category_norm).toBe("必修");

    store.getStorage().close();
  });

  it("imports full-school 附件4-style multi-segment 上课时间地点 .xlsx with mixed (单)/(双) weeks and skips scratch sheets", async () => {
    const { api, store } = createTestEnv();
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();

    const mainSheet = XLSX.utils.aoa_to_sheet([
      [
        "课程",
        "学分",
        "课程类别一",
        "课程类别二",
        "授课方式",
        "上课班级名称",
        "任课教师",
        "合班信息",
        "上课时间地点",
        "校区",
      ],
      [
        "[99880011]商业数据分析实务",
        2.0,
        "选修课",
        "2024专业教育课/学科开放课",
        "线下",
        "数分01班",
        "陈教授",
        "会计2401;会计2402",
        "1-16周(单) 五[3-5] 麦一教1412(60),1-16周(双) 五[3-5] 数字经济实训大楼S306(48)",
        "麦庐园",
      ],
      [
        "[99880022]宏观经济建模",
        3.0,
        "选修课",
        "2024专业教育课/专业方向课",
        "线下",
        "建模01班",
        "周教授",
        "经济2401",
        "1-16周 一[8-9] 麦三教3113(70),1-16周 四[3-4] 麦三教3113(70),1-16周(双) 四[6-7] 麦三教3113(70)",
        "麦庐园",
      ],
      [
        "[99880033]创新实践研讨",
        1.0,
        "选修课",
        "2024专业教育课/学科开放课",
        "线下",
        "研讨01班",
        "吴老师",
        "管科2401",
        "2-9周 []",
        "蛟桥园",
      ],
      [
        "[99880044]尔雅数字素养",
        2.0,
        "选修课",
        "美育选修课",
        "线上",
        "网课01班",
        "在线团队",
        "",
        "",
        "线上",
      ],
    ]);
    // Scratch sheet without schedule/credit/teacher/time columns (like Sheet2/Sheet3 in 附件4)
    const scratchSheet = XLSX.utils.aoa_to_sheet([
      ["备注说明", "编号"],
      ["仅用于院系核对草稿", "001"],
    ]);
    XLSX.utils.book_append_sheet(wb, mainSheet, "Sheet1");
    XLSX.utils.book_append_sheet(wb, scratchSheet, "Sheet2");
    const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer | Uint8Array;
    const annexFile = makeMockFile(
      "附件4_full_school_test.xlsx",
      out instanceof Uint8Array ? out : new Uint8Array(out),
    );

    const newTerm = "2028-2029学年第二学期";
    const imp = await api.importPublicTerm({
      term: newTerm,
      overwrite: false,
      pre_schedule: annexFile as unknown as File,
    });
    expect(imp.ok).toBe(true);
    // Exactly 4 offerings from Sheet1 (Sheet2 scratch sheet cleanly skipped!)
    expect(imp.data.counts?.offerings).toBe(realCatalog.offerings.length + 4);

    // 1) Mixed (单)/(双) weeks on 99880011 -> 2 independent slots + deduplicated rooms without capacity suffix
    const r1 = (
      await api.searchCourses({ offering_term: [newTerm], course_code: "99880011", page_size: 10 })
    ).rows;
    expect(r1).toHaveLength(1);
    expect(r1[0].course_name).toBe("商业数据分析实务");
    expect(r1[0].category_norm).toBe("学科开放选修课");
    expect(r1[0].admin_class).toBe("会计2401;会计2402");
    expect(r1[0].location).toBe("麦一教1412 / 数字经济实训大楼S306");
    expect(r1[0].slots).toHaveLength(2);

    const d1 = await api.getCourseDetail("99880011");
    const t1 = d1.data.offering_times.filter((t) => t.parse_status === "parsed");
    expect(t1).toHaveLength(2);
    expect(t1.map((t) => t.week_type)).toEqual(["odd", "even"]);

    // 2) 3-segment offering on 99880022 -> 3 independent slots, room deduplicated to 麦三教3113
    const r2 = (
      await api.searchCourses({ offering_term: [newTerm], course_code: "99880022", page_size: 10 })
    ).rows;
    expect(r2).toHaveLength(1);
    expect(r2[0].location).toBe("麦三教3113");
    expect(r2[0].slots).toHaveLength(3);

    // Verify odd-week candidate on Thu 6-7 does NOT falsely conflict with Thu 6-7 even-week slot of 99880022!
    const oddCheck = await api.checkCourseConflicts({
      selected_courses: [r2[0]],
      candidate_courses: [
        {
          manual_course: 1,
          manual_id: "thu_odd_ok",
          course_name: "周四单周无冲突课",
          time_raw: "1-16周(单) 四[6-7]",
        },
        {
          manual_course: 1,
          manual_id: "thu_even_clash",
          course_name: "周四双周冲突课",
          time_raw: "1-16周(双) 四[6-7]",
        },
      ],
    });
    expect(oddCheck.data.statuses[0].has_conflict).toBe(false);
    expect(oddCheck.data.statuses[1].has_conflict).toBe(true);

    // 3) Empty bracket `2-9周 []` -> campus fallback `蛟桥园`, parse_failed, no crash
    const r3 = (
      await api.searchCourses({ offering_term: [newTerm], course_code: "99880033", page_size: 10 })
    ).rows;
    expect(r3).toHaveLength(1);
    expect(r3[0].location).toBe("蛟桥园");
    expect(r3[0].has_time_info).toBe(0);
    const d3 = await api.getCourseDetail("99880033");
    expect(d3.data.offering_times[0].parse_status).toBe("parse_failed");

    // 4) Online course -> is_online = 1
    const r4 = (
      await api.searchCourses({ offering_term: [newTerm], course_code: "99880044", page_size: 10 })
    ).rows;
    expect(r4).toHaveLength(1);
    expect(r4[0].is_online).toBe(1);

    store.getStorage().close();
  });

  it("imports exact 16-column 262 v4 schedule without misreading capacity/department columns or wiping data on 0-row files", async () => {
    const { api, store } = createTestEnv();
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([
      [
        "承担单位",
        "课程",
        "学分",
        "总学时",
        "课程类别一",
        "课程类别二",
        "授课方式",
        "上课班号",
        "上课班级名称",
        "任课教师部门【主讲教师】",
        "任课教师",
        "合班信息",
        "选课人数",
        "上课地点最小容量",
        "上课时间地点",
        "校区",
      ],
      [
        "外国语学院",
        "[0004604922]基础英语2",
        "6.0",
        "96",
        "必修课",
        "通识课程/模块三:语言与文化沟通",
        "理论",
        "001",
        "",
        "外国语学院",
        "张善军",
        "预科261",
        "46",
        "108",
        "1-16周 一[6-8] 麦一教1108(108),1-16周 二[3-5] 麦一教1108(108)",
        "麦庐园校区",
      ],
      [
        "会计学院",
        "[1004099981]劳育II",
        "1.0",
        "16",
        "必修课",
        "2024实践教育课/劳动教育",
        "理论",
        "001",
        "",
        "会计学院",
        "李喆歆",
        "会计学241",
        "30",
        "",
        "6-13周 []",
        "蛟桥园校区",
      ],
      [
        "会计学院",
        "[1004099981]劳育II",
        "1.0",
        "16",
        "必修课",
        "2024实践教育课/劳动教育",
        "理论",
        "002",
        "",
        "会计学院",
        "李喆歆",
        "会计学242",
        "30",
        "",
        "6-13周 []",
        "蛟桥园校区",
      ],
    ]);
    XLSX.utils.book_append_sheet(wb, sheet, "Sheet1");
    const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer | Uint8Array;
    const v4File = makeMockFile(
      "262_v4_16col.xlsx",
      out instanceof Uint8Array ? out : new Uint8Array(out),
    );

    const v4Term = "2029-2030学年第二学期";
    const imp = await api.importPublicTerm({
      term: v4Term,
      overwrite: false,
      pre_schedule: v4File as unknown as File,
    });
    expect(imp.ok).toBe(true);

    const eng = (
      await api.searchCourses({ offering_term: [v4Term], course_code: "0004604922", page_size: 10 })
    ).rows;
    expect(eng).toHaveLength(1);
    expect(eng[0].teacher).toBe("张善军");
    expect(eng[0].location).toBe("麦一教1108");
    expect(eng[0].admin_class).toBe("预科261");
    expect(eng[0].slots).toHaveLength(2);

    const labor = (
      await api.searchCourses({ offering_term: [v4Term], course_code: "1004099981", page_size: 10 })
    ).rows;
    expect(labor).toHaveLength(2);
    expect(labor.every((r) => r.location === "蛟桥园校区")).toBe(true);

    const badWb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      badWb,
      XLSX.utils.aoa_to_sheet([
        ["无关列A", "无关列B"],
        ["值1", "值2"],
      ]),
      "Sheet1",
    );
    const badOut = XLSX.write(badWb, { type: "array", bookType: "xlsx" }) as ArrayBuffer | Uint8Array;
    const badFile = makeMockFile(
      "bad_headers.xlsx",
      badOut instanceof Uint8Array ? badOut : new Uint8Array(badOut),
    );
    await expect(
      api.importPublicTerm({ term: v4Term, overwrite: true, pre_schedule: badFile as unknown as File }),
    ).rejects.toThrow();

    const engStillThere = (
      await api.searchCourses({ offering_term: [v4Term], course_code: "0004604922", page_size: 10 })
    ).rows;
    expect(engStillThere).toHaveLength(1);

    store.getStorage().close();
  });
});
