import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import type { PublicCatalogBundle } from "@/api/types";
import {
  WebStorageAdapter,
  buildPersonalSnapshot,
  createEmptyPersonalState,
  createEmptyPublicOverlay,
  parsePersonalSnapshotOrLegacyBackup,
  validatePersonalSnapshot,
} from "@/engine/storage";

function makeSampleCatalog(): PublicCatalogBundle {
  return {
    schema_version: 1,
    generated_at: "2026-09-01T00:00:00Z",
    content_hash: "abcdef0123456789",
    default_term: "2026-2027学年第一学期",
    terms: ["2026-2027学年第一学期"],
    category_mapping: [{ keyword: "美育", category_norm: "美育选修课" }],
    courses: [
      {
        course_code: "0001234567",
        course_name: "音乐鉴赏",
        credits: 2,
        category_norm: "美育选修课",
        category_raw: "美育",
        source: "offerings",
        note: "",
      },
    ],
    offerings: [
      {
        id: 1,
        term: "2026-2027学年第一学期",
        course_code: "0001234567",
        course_name: "音乐鉴赏",
        credits: 2,
        category_raw: "美育",
        teacher: "张老师",
        class_name: "01班",
        admin_class: "",
        alias_codes: [],
        time_raw: "1-16 一[1-2节]",
        location: "艺术楼101",
        source: "general_education",
        is_online: 0,
        times: [
          {
            weekday: 1,
            start_period: 1,
            end_period: 2,
            periods: [1, 2],
            week_start: 1,
            week_end: 16,
            weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
            week_type: "all",
            time_raw: "1-16 一[1-2节]",
            parse_status: "parsed",
            note: "",
          },
        ],
      },
    ],
    stats: { courses_count: 1, offerings_count: 1, terms_count: 1 },
  };
}

function makeMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe("WebStorageAdapter (IndexedDB & fallbacks)", () => {
  it("persists personal state, public overlay, and cached catalog across IndexedDB sessions", async () => {
    const idb = new IDBFactory();
    const adapter1 = new WebStorageAdapter({
      dbName: "shike_test_persist",
      indexedDB: idb,
      localStorage: null,
    });

    const initial = await adapter1.loadState();
    expect(initial.personal.completed_courses).toEqual([]);
    expect(initial.cachedCatalog).toBeNull();
    expect(adapter1.getBackendKind()).toBe("indexeddb");

    const catalog = makeSampleCatalog();
    await adapter1.saveCachedCatalog(catalog);

    const personal = createEmptyPersonalState("2026-2027学年第一学期");
    personal.completed_courses.push({
      id: 1,
      term: "2025-2026学年第二学期",
      course_code: "0001234567",
      course_name: "音乐鉴赏",
      credits: 2,
      earned_credits: 2,
      score: "90",
      category_raw: "美育",
      is_manual: false,
    });
    personal.next_ids.completed_courses = 2;
    await adapter1.savePersonalState(personal);

    const overlay = createEmptyPublicOverlay();
    overlay.deleted_term_sources.push({
      term: "2025-2026学年第二学期",
      source: "pre_schedule",
    });
    await adapter1.savePublicOverlay(overlay);
    adapter1.close();

    // Open a brand new adapter against the same fake-indexeddb instance
    const adapter2 = new WebStorageAdapter({
      dbName: "shike_test_persist",
      indexedDB: idb,
      localStorage: null,
    });
    const reloaded = await adapter2.loadState();
    expect(reloaded.cachedCatalog?.content_hash).toBe("abcdef0123456789");
    expect(reloaded.personal.completed_courses).toHaveLength(1);
    expect(reloaded.personal.completed_courses[0].course_name).toBe("音乐鉴赏");
    expect(reloaded.publicOverlay.deleted_term_sources).toHaveLength(1);

    const stats = await adapter2.getStorageStats();
    expect(stats.backend).toBe("indexeddb");
    expect(stats.catalog_cached).toBe(true);
    expect(stats.has_public_overlay).toBe(true);
    expect(stats.counts.public_offerings).toBe(1);
    expect(stats.counts.completed_courses).toBe(1);
    expect(stats.estimated_bytes).toBeGreaterThan(0);

    // clearPersonalData clears personal tables while keeping cached catalog & public overlay
    await adapter2.clearPersonalData();
    const afterPersonalClear = await adapter2.loadState();
    expect(afterPersonalClear.personal.completed_courses).toHaveLength(0);
    expect(afterPersonalClear.cachedCatalog?.content_hash).toBe("abcdef0123456789");
    expect(afterPersonalClear.publicOverlay.deleted_term_sources).toHaveLength(1);

    // clearAllData wipes everything
    await adapter2.clearAllData();
    const afterFullClear = await adapter2.loadState();
    expect(afterFullClear.cachedCatalog).toBeNull();
    expect(afterFullClear.publicOverlay.deleted_term_sources).toHaveLength(0);
    adapter2.close();
  });

  it("gracefully falls back to localStorage and memory when IndexedDB is unavailable", async () => {
    const ls = makeMemoryStorage();
    const lsAdapter = new WebStorageAdapter({
      dbName: "shike_test_ls",
      indexedDB: null,
      localStorage: ls,
    });
    expect(lsAdapter.getBackendKind()).toBe("localstorage");

    const personal = createEmptyPersonalState();
    personal.graduation_requirements.push({
      id: 1,
      requirement_name: "美育选修课",
      required_credits: 2,
    });
    await lsAdapter.savePersonalState(personal);

    const lsAdapter2 = new WebStorageAdapter({
      dbName: "shike_test_ls",
      indexedDB: null,
      localStorage: ls,
    });
    const loaded = await lsAdapter2.loadState();
    expect(loaded.personal.graduation_requirements).toHaveLength(1);
    expect(loaded.personal.graduation_requirements[0].requirement_name).toBe("美育选修课");

    // Memory-only fallback when neither IDB nor localStorage exists
    const memAdapter = new WebStorageAdapter({
      indexedDB: null,
      localStorage: null,
    });
    expect(memAdapter.getBackendKind()).toBe("memory");
    await memAdapter.saveCachedCatalog(makeSampleCatalog());
    expect((await memAdapter.loadCachedCatalog())?.content_hash).toBe("abcdef0123456789");
  });
});

describe("snapshotBackup", () => {
  it("round-trips full shike_personal_snapshot including all 6 tables and client_state", () => {
    const personal = createEmptyPersonalState("2026-2027学年第一学期");
    personal.completed_courses.push({
      id: 10,
      term: "2025-2026学年第一学期",
      course_code: "0001112223",
      course_name: "微观经济学",
      credits: 3,
      earned_credits: 3,
      score: "88",
      category_raw: "专业必修",
      is_manual: false,
    });
    personal.completed_course_overrides.push({
      id: 1,
      term: "2025-2026学年第一学期",
      course_code: "0001112223",
      course_name: "微观经济学",
      is_failed: false,
      score_override: "92",
      credits_override: null,
      earned_credits_override: 3,
      category_raw_override: null,
      updated_at: "2026-09-01T00:00:00Z",
    });
    personal.curriculum_plan.push({
      id: 1,
      term: "2026-2027学年第一学期",
      course_code: "0003334445",
      course_name: "计量经济学",
      credits: 3,
      category_raw: "专业方向",
      course_status: "必修",
      is_required: 1,
      exam_type: "考试",
      hours_total: "48",
      hours_weekly: "3",
    });
    personal.graduation_requirements.push({
      id: 1,
      requirement_name: "专业方向选修课",
      required_credits: 12,
    });
    personal.graduation_adjustments.push({
      id: 1,
      requirement_name: "专业方向选修课",
      category_norm: null,
      required_credits_override: 14,
      completed_credits_delta: 2,
      is_custom: 0,
      is_deleted: 0,
      updated_at: "2026-09-01T00:00:00Z",
    });
    personal.committed_courses.push({
      id: 1,
      term: "2026-2027学年第一学期",
      course_key: "offering:101",
      offering_id: 101,
      course_code: "0003334445",
      course_name: "计量经济学",
      credits: 3,
      category_raw: "专业方向",
      category_norm: "专业方向选修课",
      teacher: "李老师",
      class_name: "01班",
      time_raw: "1-16 二[3-4节]",
      location: "教102",
      source: "pre_schedule",
      is_online: 0,
      is_required: 1,
      created_at: "2026-09-01T00:00:00Z",
      updated_at: "2026-09-01T00:00:00Z",
    });

    const snapshot = buildPersonalSnapshot(personal, {
      sourceApp: "shike-web",
      clientState: {
        version: 2,
        active_plan_id: "plan_main",
        plans: [
          {
            id: "plan_main",
            name: "主方案",
            creditLimit: 28,
            selectedCourses: [],
            timetableCourses: [],
            createdAt: "2026-09-01T00:00:00Z",
            updatedAt: "2026-09-01T00:00:00Z",
          },
        ],
        selected_week: 3,
        theme: "dark",
      },
    });

    expect(validatePersonalSnapshot(snapshot)).toEqual({
      valid: true,
      errors: [],
      format: "personal_snapshot",
    });

    const parsed = parsePersonalSnapshotOrLegacyBackup(JSON.stringify(snapshot));
    expect(parsed.mode).toBe("personal_snapshot");
    if (parsed.mode === "personal_snapshot") {
      expect(parsed.counts).toEqual({
        completed_courses: 1,
        completed_course_overrides: 1,
        curriculum_plan: 1,
        graduation_requirements: 1,
        graduation_adjustments: 1,
        committed_courses: 1,
        plans: 1,
      });
      expect(parsed.personal_state.next_ids.completed_courses).toBe(11);
      expect(parsed.personal_state.graduation_adjustments[0].required_credits_override).toBe(14);
      expect(parsed.client_state?.selected_week).toBe(3);
      expect(parsed.client_state?.theme).toBe("dark");
    }
  });

  it("unwraps desktop API response wrapper and imports legacy v2 & v1 backups", () => {
    const desktopEnvelope = {
      ok: true,
      data: {
        format: "shike_personal_snapshot",
        schema_version: 1,
        exported_at: "2026-09-01T00:00:00Z",
        source_app: "shike-v2-desktop",
        current_term: "2026-2027学年第一学期",
        personal_tables: {
          completed_courses: [],
          completed_course_overrides: [],
          curriculum_plan: [],
          graduation_requirements: [{ requirement_name: "美育", required_credits: 2 }],
          graduation_adjustments: [],
          committed_courses: [],
        },
      },
    };
    const unwrapped = parsePersonalSnapshotOrLegacyBackup(desktopEnvelope);
    expect(unwrapped.mode).toBe("personal_snapshot");
    if (unwrapped.mode === "personal_snapshot") {
      expect(unwrapped.source_app).toBe("shike-v2-desktop");
      expect(unwrapped.personal_state.graduation_requirements).toHaveLength(1);
    }

    const legacyV2 = parsePersonalSnapshotOrLegacyBackup({
      version: 2,
      active_plan_id: "p2",
      plans: [
        {
          id: "p1",
          name: "保底",
          creditLimit: 25,
          selectedCourses: [{ offering_id: 1, course_code: "100001", course_name: "课程A" }],
          timetableCourses: [],
        },
        {
          id: "p2",
          name: "冲刺",
          creditLimit: 32,
          selectedCourses: [
            { offering_id: 1, course_code: "100001", course_name: "课程A" },
            { offering_id: 2, course_code: "100002", course_name: "课程B" },
          ],
          timetableCourses: [],
        },
      ],
    });
    expect(legacyV2.mode).toBe("legacy_v2_plans");
    if (legacyV2.mode === "legacy_v2_plans") {
      expect(legacyV2.activePlanId).toBe("p2");
      expect(legacyV2.count).toBe(2);
    }

    const legacyV1 = parsePersonalSnapshotOrLegacyBackup({
      selected_courses: [{ offering_id: 1, course_code: "100001", course_name: "课程A" }],
      timetable_courses: [{ offering_id: 2, course_code: "100002", course_name: "课程B" }],
      credit_limit: 26,
      selected_week: 4,
    });
    expect(legacyV1.mode).toBe("legacy_v1_plans");
    if (legacyV1.mode === "legacy_v1_plans") {
      expect(legacyV1.count).toBe(2);
      expect(legacyV1.creditLimit).toBe(26);
      expect(legacyV1.selectedWeek).toBe(4);
    }

    expect(validatePersonalSnapshot({ random: 123 }).valid).toBe(false);
    expect(() => parsePersonalSnapshotOrLegacyBackup("{broken")).toThrow();
  });
});
