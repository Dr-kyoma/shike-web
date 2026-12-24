import { describe, expect, it } from "vitest";
import {
  CATEGORY_MAPPINGS,
  COARSE_CATEGORY_TOKENS,
  COURSE_NAME_ALIASES,
  FAIL_SCORE_TOKENS,
  GENERIC_OFFERING_CATEGORIES,
  OccupiedScheduleMask,
  buildCategoryRules,
  buildCourseMeta,
  buildIcsCalendar,
  buildSlotMask,
  candidateNameKeys,
  categoryMatchKey,
  clampDisplayPeriods,
  cleanText,
  combineCategoryParts,
  combineTime,
  compactText,
  completedOverrideKey,
  computeCompletedStatus,
  computeEffectiveCredits,
  containsOnlineKeyword,
  courseIdentity,
  courseNameKey,
  courseTitle,
  detectAutoFailed,
  escapeIcsText,
  extractCombinedCategory,
  extractCourseCodeName,
  extractLocationsFromTimeLocation,
  extractTimeOnlyFromTimeLocation,
  findCategoryColumns,
  findColumn,
  findFirstColumn,
  findHeaderRow,
  foldIcsLine,
  formatRanges,
  inferSemesterStartDate,
  intOrNone,
  isRequiredInCurriculum,
  looksLikeTermTitle,
  mapCategory,
  maskMinMax,
  maskToBits,
  metaForCourse,
  normalizeCode,
  overlapMasks,
  parseManualSlotTuples,
  parseManualWeeks,
  parsePeriods,
  parseTimeEntries,
  parseWeeks,
  periodLabel,
  periodsToMask,
  requirementCategory,
  resolveCategory,
  resolveCompletedEntry,
  resolveGraduationCategory,
  resolvedCourseIdentity,
  rowHasContent,
  rowToJson,
  selectionKey,
  slotMaskFromTimeEntry,
  slotMaskToCompact,
  slotsOverlap,
  tableFromRows,
  toFloat,
  toNum,
  uniqueColumns,
  weekLabel,
  weekdayLabel,
  weeksToMask,
} from "@/engine/domain";

const UTF8_ENCODER = new TextEncoder();

describe("normalize", () => {
  it("cleans edge values identically to Python clean_text/compact_text", () => {
    expect(cleanText(null)).toBe("");
    expect(cleanText(undefined)).toBe("");
    expect(cleanText(Number.NaN)).toBe("");
    expect(cleanText(Number.POSITIVE_INFINITY)).toBe("");
    expect(cleanText(Number.NEGATIVE_INFINITY)).toBe("");
    expect(cleanText("nan")).toBe("");
    expect(cleanText("None")).toBe("");
    expect(cleanText("  \u3000高等数学\u3000 ")).toBe("高等数学");
    expect(compactText("高 等\n数 学")).toBe("高等数学");
  });

  it("parses numbers cleanly while rejecting booleans and non-finite values", () => {
    expect(toFloat("2.5学分")).toBe(2.5);
    expect(toFloat("1,200.5")).toBe(1200.5);
    expect(toFloat(null, null)).toBeNull();
    expect(toFloat(Number.NaN, 0.0)).toBe(0.0);
    expect(toFloat(true, 0.0)).toBe(0.0);
    expect(toNum("3.5")).toBe(3.5);
    expect(toNum("")).toBe(0);

    expect(intOrNone("42.0")).toBe(42);
    expect(intOrNone(42)).toBe(42);
    expect(intOrNone(true)).toBeNull();
    expect(intOrNone(Number.NaN)).toBeNull();
    expect(intOrNone("")).toBeNull();
    expect(intOrNone("   ")).toBeNull();
  });

  it("normalizes codes and extracts course code/name pairs", () => {
    expect(normalizeCode("0004504882.0")).toBe("0004504882");
    expect(normalizeCode("[1001000012] 创业模拟与实践")).toBe("1001000012");
    expect(normalizeCode("12345")).toBe("");
    expect(extractCourseCodeName("[0004504882] 管理学基础")).toEqual([
      "0004504882",
      "管理学基础",
    ]);
    expect(extractCourseCodeName("0004504882 管理学基础")).toEqual([
      "0004504882",
      "管理学基础",
    ]);
  });

  it("detects online keywords and term titles", () => {
    expect(containsOnlineKeyword("尔雅通识课", "")).toBe(1);
    expect(containsOnlineKeyword("MOOC线上课程")).toBe(1);
    expect(containsOnlineKeyword("多媒体教室", "麦庐园")).toBe(0);
    expect(looksLikeTermTitle("2026-2027学年第一学期预排课表")).toBe(true);
    expect(looksLikeTermTitle("普通标题")).toBe(false);
  });

  it("handles tabular header detection and column lookup", () => {
    expect(uniqueColumns(["课程", "课程", ""])).toEqual(["课程", "课程_2", "列3"]);
    expect(rowHasContent(["", null, "  "])).toBe(false);
    expect(rowHasContent(["", "有内容"])).toBe(true);
    expect(rowToJson(["", "课程", null, "2.0"])).toEqual({ "1": "课程", "3": "2.0" });

    const rows = [
      ["2026-2027学年第一学期选课表"],
      ["课程代码", "课程名称", "学分", "类别"],
      ["0004504882", "管理学基础", "3.0", "专业方向"],
    ];
    expect(findHeaderRow(rows)).toBe(1);
    const [cols, recs, headerLine] = tableFromRows(rows);
    expect(headerLine).toBe(2);
    expect(cols).toEqual(["课程代码", "课程名称", "学分", "类别"]);
    expect(recs).toHaveLength(1);
    expect(recs[0]._raw_row_index).toBe(3);
    expect(findColumn(cols, ["课程名称"])).toBe("课程名称");
    expect(findFirstColumn(cols, ["模块", "课程类别", "类别"])).toBe("类别");
  });
});

describe("timeParser", () => {
  it("parses week ranges, odd/even weeks, lists, and empty inputs", () => {
    expect(parseWeeks("1-16周")).toEqual([
      1,
      16,
      Array.from({ length: 16 }, (_, i) => i + 1),
      "all",
      "",
    ]);
    expect(parseWeeks("1-16(单)")).toEqual([1, 15, [1, 3, 5, 7, 9, 11, 13, 15], "odd", ""]);
    expect(parseWeeks("1-16双周")).toEqual([2, 16, [2, 4, 6, 8, 10, 12, 14, 16], "even", ""]);
    expect(parseWeeks("3,4,8,9")).toEqual([3, 9, [3, 4, 8, 9], "all", ""]);
    expect(parseWeeks("").slice(0, 4)).toEqual([null, null, [], "unknown"]);
  });

  it("parses periods including period 13 and time entries", () => {
    expect(parsePeriods("1-2节")).toEqual([1, 2]);
    expect(parsePeriods("10-13节")).toEqual([10, 11, 12, 13]);
    expect(parsePeriods("1,3,5-6")).toEqual([1, 3, 5, 6]);

    expect(combineTime({ 周次: "1-16周", 节次: "一[1-2节]" }, ["周次", "节次"])).toBe(
      "1-16周 一[1-2节]",
    );

    const entries = parseTimeEntries("3,4,8,9 三[10-13节]");
    expect(entries).toHaveLength(1);
    expect(entries[0].weekday).toBe(3);
    expect(entries[0].start_period).toBe(10);
    expect(entries[0].end_period).toBe(13);
    expect(entries[0].periods).toEqual([10, 11, 12, 13]);
    expect(entries[0].parse_status).toBe("parsed");

    const separated = parseTimeEntries("3,4,8,9 三[10-13节]", "3,4,8,9", "三[10-13节]");
    expect(separated).toHaveLength(1);
    expect(separated[0].weeks).toEqual([3, 4, 8, 9]);
    expect(separated[0].week_start).toBe(3);
    expect(separated[0].week_end).toBe(9);
  });

  it("does not confuse periods for weeks in manual time parsing", () => {
    expect(parseManualWeeks("星期三 第10-12节")).toEqual(
      Array.from({ length: 16 }, (_, i) => i + 1),
    );

    const slots = parseManualSlotTuples("3,4,8,9 三[10-13节]");
    expect(slots).toEqual([[3, [10, 11, 12, 13], [3, 4, 8, 9]]]);

    const oddSlots = parseManualSlotTuples("1-16周(单) 周一 第1-2节");
    expect(oddSlots).toEqual([[1, [1, 2], [1, 3, 5, 7, 9, 11, 13, 15]]]);
  });

  it("parses multi-segment time-location strings with independent per-segment weeks and extracts rooms", () => {
    const multiAllAndEven =
      "1-16周 一[8-9] 麦三教3113(70),1-16周 四[3-4] 麦三教3113(70),1-16周(双) 四[6-7] 麦三教3113(70)";
    const entriesA = parseTimeEntries(multiAllAndEven);
    expect(entriesA).toHaveLength(3);
    expect(entriesA[0]).toMatchObject({
      weekday: 1,
      periods: [8, 9],
      week_start: 1,
      week_end: 16,
      week_type: "all",
    });
    expect(entriesA[0].weeks).toHaveLength(16);
    expect(entriesA[1]).toMatchObject({
      weekday: 4,
      periods: [3, 4],
      week_start: 1,
      week_end: 16,
      week_type: "all",
    });
    expect(entriesA[2]).toMatchObject({
      weekday: 4,
      periods: [6, 7],
      week_start: 2,
      week_end: 16,
      week_type: "even",
      weeks: [2, 4, 6, 8, 10, 12, 14, 16],
    });
    expect(extractLocationsFromTimeLocation(multiAllAndEven)).toBe("麦三教3113");
    expect(extractTimeOnlyFromTimeLocation(multiAllAndEven)).toBe(
      "1-16周 一[8-9], 1-16周 四[3-4], 1-16周(双) 四[6-7]",
    );

    const oddAndEvenRooms =
      "1-16周(单) 五[3-5] 麦一教1412(60),1-16周(双) 五[3-5] 数字经济实训大楼S306(48)";
    const entriesB = parseTimeEntries(oddAndEvenRooms);
    expect(entriesB).toHaveLength(2);
    expect(entriesB[0]).toMatchObject({
      weekday: 5,
      periods: [3, 4, 5],
      week_type: "odd",
      weeks: [1, 3, 5, 7, 9, 11, 13, 15],
    });
    expect(entriesB[1]).toMatchObject({
      weekday: 5,
      periods: [3, 4, 5],
      week_type: "even",
      weeks: [2, 4, 6, 8, 10, 12, 14, 16],
    });
    expect(extractLocationsFromTimeLocation(oddAndEvenRooms)).toBe(
      "麦一教1412 / 数字经济实训大楼S306",
    );
    expect(extractTimeOnlyFromTimeLocation(oddAndEvenRooms)).toBe(
      "1-16周(单) 五[3-5], 1-16周(双) 五[3-5]",
    );
    // Roundtrip: parsing extracted time-only text produces identical schedules
    expect(parseTimeEntries(extractTimeOnlyFromTimeLocation(oddAndEvenRooms)).map((e) => [
      e.weekday,
      e.periods,
      e.weeks,
      e.week_type,
    ])).toEqual(entriesB.map((e) => [e.weekday, e.periods, e.weeks, e.week_type]));

    // Empty bracket / unscheduled format does not crash and returns []
    expect(parseTimeEntries("2-9周 []")).toEqual([]);
    expect(parseTimeEntries("1-8周 [ ]")).toEqual([]);
    expect(extractLocationsFromTimeLocation("2-9周 []")).toBe("");
    expect(extractTimeOnlyFromTimeLocation("2-9周 []")).toBe("2-9周 []");

    // Comma-separated week list without explicit weeksText stays intact
    const commaWeeks = parseTimeEntries("3,4,8,9 三[10-13节]");
    expect(commaWeeks).toHaveLength(1);
    expect(commaWeeks[0].weeks).toEqual([3, 4, 8, 9]);

    // No-location segment returns empty location string cleanly
    expect(extractLocationsFromTimeLocation("1-16周 二[1-2]")).toBe("");
    expect(combineTime({ 上课时间地点: oddAndEvenRooms }, ["上课时间地点"])).toBe(
      "1-16周(单) 五[3-5], 1-16周(双) 五[3-5]",
    );
  });
});

describe("bitmask conflict engine", () => {
  it("round-trips masks including period 13 and bit 32", () => {
    const periods = [1, 2, 10, 11, 12, 13];
    const pMask = periodsToMask(periods);
    expect(maskToBits(pMask)).toEqual(periods);
    expect(maskMinMax(pMask)).toEqual([1, 13]);

    const weeks = [1, 3, 5, 8, 16, 32];
    const wMask = weeksToMask(weeks);
    expect(maskToBits(wMask)).toEqual(weeks);
    expect(maskMinMax(wMask)).toEqual([1, 32]);
  });

  it("separates odd vs even weeks, disjoint ranges, and cross weekdays", () => {
    const odd = buildSlotMask(1, [1, 2], [1, 3, 5, 7, 9, 11, 13, 15])!;
    const even = buildSlotMask(1, [1, 2], [2, 4, 6, 8, 10, 12, 14, 16])!;
    expect(slotsOverlap(odd, even)).toBe(false);
    expect(overlapMasks(odd, even)).toBeNull();

    const occ = new OccupiedScheduleMask([odd]);
    expect(occ.isEmpty()).toBe(false);
    expect(occ.conflictsWithSlot(even)).toBe(false);
    expect(occ.conflictsWithSlot(odd)).toBe(true);

    const w1_8 = buildSlotMask(2, [3, 4], [1, 2, 3, 4, 5, 6, 7, 8])!;
    const w9_16 = buildSlotMask(2, [3, 4], [9, 10, 11, 12, 13, 14, 15, 16])!;
    const w8_16 = buildSlotMask(2, [4, 5], [8, 9, 10, 11, 12, 13, 14, 15, 16])!;
    expect(slotsOverlap(w1_8, w9_16)).toBe(false);
    expect(slotsOverlap(w1_8, w8_16)).toBe(true);
    const ov = overlapMasks(w1_8, w8_16)!;
    expect(maskToBits(ov[0])).toEqual([4]);
    expect(maskToBits(ov[1])).toEqual([8]);

    const tue = buildSlotMask(2, [1, 2], [1, 3, 5])!;
    expect(slotsOverlap(odd, tue)).toBe(false);
  });

  it("supports period 13 and both array/JSON time entries in slotMaskFromTimeEntry", () => {
    const slotJson = slotMaskFromTimeEntry({
      parse_status: "parsed",
      weekday: 3,
      start_period: 10,
      end_period: 13,
      periods_json: "[10, 11, 12, 13]",
      week_start: 3,
      week_end: 9,
      weeks_json: "[3, 4, 8, 9]",
      time_raw: "3,4,8,9 三[10-13节]",
    })!;
    expect(maskToBits(slotJson.periods_mask)).toEqual([10, 11, 12, 13]);

    const slotArr = slotMaskFromTimeEntry({
      parse_status: "parsed",
      weekday: 3,
      periods: [13],
      weeks: [],
      time_raw: "三[13节]",
    })!;
    expect(slotArr.week_unknown).toBe(true);
    expect(maskToBits(slotArr.weeks_mask)).toHaveLength(16);
    expect(slotsOverlap(slotJson, slotArr)).toBe(true);
    expect(new OccupiedScheduleMask([slotJson]).conflictsWithAny([slotArr])).toBe(true);

    const compact = slotMaskToCompact(slotJson);
    expect(compact.weekday).toBe(3);
    expect(compact.end_period).toBe(13);
  });

  it("formats ranges, labels, and clamps display periods", () => {
    expect(formatRanges([1, 2, 3, 5, 7, 8])).toBe("1-3,5,7-8");
    expect(periodLabel([1, 2])).toBe("第1-2节");
    expect(weekLabel([1, 3, 5])).toBe("第1,3,5周");
    expect(weekdayLabel(1)).toBe("星期一");
    expect(weekdayLabel(7)).toBe("星期日");
    expect(clampDisplayPeriods([10, 11, 12, 13])).toEqual([[10, 11, 12], 13]);
    expect(clampDisplayPeriods([13])).toEqual([[12], 13]);
  });
});

describe("completedRules", () => {
  it("auto-detects failed courses by score token, <60 score, or 0 earned credits", () => {
    expect(FAIL_SCORE_TOKENS.has("不及格")).toBe(true);
    expect(detectAutoFailed("不及格", 2, 2)).toBe(true);
    expect(detectAutoFailed("59.5", 2, 2)).toBe(true);
    expect(detectAutoFailed("60", 2, 2)).toBe(false);
    expect(detectAutoFailed("优秀", 2, 0)).toBe(true);
    expect(detectAutoFailed("", 2, null)).toBe(false);
  });

  it("computes effective credits, statuses, and applies manual overrides", () => {
    expect(computeEffectiveCredits(true, 3, 3)).toBe(0);
    expect(computeEffectiveCredits(false, 3, 2.5)).toBe(2.5);
    expect(computeCompletedStatus(false, "", null)).toBe("pending");
    expect(computeCompletedStatus(false, "88", 2)).toBe("passed");
    expect(computeCompletedStatus(true, "55", 0)).toBe("failed");

    const key = completedOverrideKey("2025-2026学年第一学期", "0001234567.0", "数据结构");
    expect(key).toBe("2025-2026学年第一学期\u00000001234567\u0000数据结构");

    const resolved = resolveCompletedEntry(
      {
        id: 9,
        term: "2025-2026学年第一学期",
        course_code: "0001234567",
        course_name: "数据结构",
        credits: 3,
        earned_credits: 0,
        score: "54",
        category_raw: "专业必修",
        is_manual: false,
      },
      {
        is_failed: false,
        score_override: "75",
        earned_credits_override: 3,
        category_raw_override: "专业方向选修",
      },
    );
    expect(resolved.is_failed).toBe(false);
    expect(resolved.auto_is_failed).toBe(false);
    expect(resolved.effective_credits).toBe(3);
    expect(resolved.status).toBe("passed");
    expect(resolved.has_manual_override).toBe(true);
    expect(resolved.has_category_override).toBe(true);
    expect(resolved.category_raw).toBe("专业方向选修");
  });
});

describe("categories & courseMeta", () => {
  const rules = buildCategoryRules(CATEGORY_MAPPINGS);

  it("maps categories and resolves name aliases", () => {
    expect(categoryMatchKey("历史、政治与社会（选修）")).toBe("历史政治与社会选修");
    expect(mapCategory("通识课-科学、技术与方法模块", rules)).toBe("科学、技术与方法选修课");
    expect(requirementCategory("美育", rules)).toBe("美育选修课");
    expect(courseNameKey("[00123456] 大学生安全教育（必修）")).toBe("大学生安全教育");
    expect(COURSE_NAME_ALIASES[courseNameKey("大学生安全教育")]).toContain(
      courseNameKey("当代大学生国家安全教育"),
    );
    expect(candidateNameKeys("军事训练")).toEqual([
      courseNameKey("军事训练"),
      courseNameKey("军事理论"),
    ]);
  });

  it("links new offering codes to old curriculum/completed codes via O(1) alias_codes", () => {
    const meta = buildCourseMeta({
      rules,
      curriculumPlan: [
        {
          course_code: "100001",
          course_name: "宏观经济学",
          credits: 3,
          category_raw: "专业方向",
          is_required: 1,
        },
      ],
      completedCourses: [
        {
          id: 1,
          term: "2024-2025学年第二学期",
          course_code: "100002",
          course_name: "大学美育导论",
          credits: 2,
          earned_credits: 0,
          score: "45",
          category_raw: "美育",
          is_manual: false,
        },
      ],
      completedOverrides: [
        {
          term: "2024-2025学年第二学期",
          course_code: "100002",
          course_name: "大学美育导论",
          category_raw_override: "历史、政治与社会",
          is_failed: true,
        },
      ],
      courses: [
        {
          course_code: "200001",
          course_name: "Python程序设计",
          credits: 2,
          category_raw: "学科开放",
          category_norm: "",
        },
      ],
      offerings: [
        {
          course_code: "900001",
          course_name: "宏观经济学(新)",
          credits: 3,
          category_raw: "公选",
          alias_codes: ["100001"],
        },
      ],
    });

    // Offering code 900001 inherited curriculum entry of 100001 via alias_codes
    const aliased = metaForCourse(meta, { course_code: "900001", course_name: "宏观经济学(新)" });
    expect(aliased).not.toBeNull();
    expect(aliased?.has_curriculum).toBe(true);
    expect(isRequiredInCurriculum({ course_code: "900001" }, meta)).toBe(true);
    expect(resolveCategory({ course_code: "900001" }, meta, rules)).toEqual([
      "专业方向选修课",
      "专业方向",
    ]);

    // Override on completed course wins for category_raw/category_norm and tracks failure
    const failedEntry = meta.get("100002");
    expect(failedEntry?.has_failed).toBe(true);
    expect(failedEntry?.has_completed).toBe(false);
    expect(failedEntry?.completed_norm).toBe("历史、政治与社会选修课");

    expect(courseIdentity({ course_code: "100001", course_name: "宏观经济学" })).toBe(
      "code:100001",
    );
    expect(resolvedCourseIdentity({ course_code: "900001" }, meta)).toBe("name:宏观经济学");
    expect(selectionKey({ offering_id: 55 })).toBe("offering:55");
    expect(selectionKey({ manual_id: "m1" })).toBe("manual:m1");
    expect(courseTitle({ course_code: "100001", course_name: "宏观经济学" })).toBe(
      "100001 宏观经济学",
    );
  });

  it("detects & combines multi-column spreadsheet categories without duplicating suffixes (v2.3)", () => {
    expect(COARSE_CATEGORY_TOKENS.has("选修课")).toBe(true);
    expect(GENERIC_OFFERING_CATEGORIES.has("公共课/任选课")).toBe(true);

    const cols = ["课程代码", "课程类别一", "课程地位", "课程类别二", "备注类别"];
    expect(findCategoryColumns(cols)).toEqual([
      "课程类别二",
      "课程类别一",
      "课程地位",
      "备注类别",
    ]);
    expect(findCategoryColumns(cols, false)).toEqual([
      "课程类别二",
      "课程类别一",
      "备注类别",
    ]);
    expect(findCategoryColumns(cols, { includeStatus: false })).toEqual([
      "课程类别二",
      "课程类别一",
      "备注类别",
    ]);

    expect(combineCategoryParts(["选修课", "2024专业教育课/学科开放课"])).toBe(
      "2024专业教育课/学科开放课/选修课",
    );
    expect(combineCategoryParts(["2024专业教育课/学科开放课/选修课", "选修课"])).toBe(
      "2024专业教育课/学科开放课/选修课",
    );
    expect(combineCategoryParts(["必修课", "2024专业教育课/专业必修课"])).toBe(
      "2024专业教育课/专业必修课/必修课",
    );
    expect(combineCategoryParts(["2024专业教育课/学科开放课", "学科开放课"])).toBe(
      "2024专业教育课/学科开放课",
    );
    expect(combineCategoryParts(["", null, "  "])).toBe("");
    expect(combineCategoryParts(["美育"])).toBe("美育");

    const catCols = findCategoryColumns(["课程类别一", "课程类别二"]);
    expect(
      extractCombinedCategory(
        { 课程类别一: "选修课", 课程类别二: "2024专业教育课/学科开放课" },
        catCols,
      ),
    ).toBe("2024专业教育课/学科开放课/选修课");
  });

  it("tracks gen_ed_norm in courseMeta and resolves graduation categories with curriculum priority (v2.3)", () => {
    const meta = buildCourseMeta({
      rules,
      curriculumPlan: [
        {
          course_code: "1004004022",
          course_name: "财经法规与商业伦理",
          credits: 2,
          category_raw: "2024专业教育课/学科开放课",
          is_required: 0,
        },
      ],
      offerings: [
        {
          course_code: "1004004022",
          course_name: "财经法规与商业伦理",
          credits: 2,
          category_raw: "2024专业教育课/专业方向课/选修课",
          source: "pre_schedule",
        },
        {
          course_code: "1004004283",
          course_name: "财务报表分析",
          credits: 2,
          category_raw: "2024专业教育课/专业方向课/选修课",
          source: "pre_schedule",
        },
        {
          course_code: "1004004283",
          course_name: "财务报表分析",
          credits: 2,
          category_raw: "2024专业教育课/学科开放课/选修课",
          source: "pre_schedule",
        },
        {
          course_code: "300001",
          course_name: "哲学导论",
          credits: 2,
          category_raw: "公共课/任选课",
          source: "pre_schedule",
        },
        {
          course_code: "300001",
          course_name: "哲学导论",
          credits: 2,
          category_raw: "哲学、思维与语言",
          source: "general_education",
        },
      ],
    });

    // general_education offering populates gen_ed_norm/gen_ed_raw and wins over generic pre_schedule offering
    const genEd = meta.get("300001");
    expect(genEd?.gen_ed_norm).toBe("哲学、思维与语言选修课");
    expect(genEd?.gen_ed_raw).toBe("哲学、思维与语言");
    expect(resolveCategory({ course_code: "300001" }, meta, rules)).toEqual([
      "哲学、思维与语言选修课",
      "哲学、思维与语言",
    ]);

    // Curriculum course ALWAYS credits curriculum bucket even when offering is 专业方向
    expect(
      resolveGraduationCategory(
        {
          course_code: "1004004022",
          course_name: "财经法规与商业伦理",
          category_raw: "2024专业教育课/专业方向课/选修课",
          category_norm: "专业方向选修课",
        },
        meta,
        rules,
      ),
    ).toEqual(["学科开放选修课", "2024专业教育课/学科开放课"]);

    // Non-curriculum course uses each offering's own category without cross-contamination
    expect(
      resolveGraduationCategory(
        {
          course_code: "1004004283",
          course_name: "财务报表分析",
          category_raw: "2024专业教育课/学科开放课/选修课",
        },
        meta,
        rules,
      ),
    ).toEqual(["学科开放选修课", "2024专业教育课/学科开放课/选修课"]);
    expect(
      resolveGraduationCategory(
        {
          course_code: "1004004283",
          course_name: "财务报表分析",
          category_raw: "2024专业教育课/专业方向课/选修课",
        },
        meta,
        rules,
      ),
    ).toEqual(["专业方向选修课", "2024专业教育课/专业方向课/选修课"]);

    // Non-curriculum generic offering falls back to gen_ed_norm
    expect(
      resolveGraduationCategory(
        {
          course_code: "300001",
          course_name: "哲学导论",
          category_raw: "公共课/任选课",
          category_norm: "公共课/任选课",
        },
        meta,
        rules,
      ),
    ).toEqual(["哲学、思维与语言选修课", "哲学、思维与语言"]);

    // Non-curriculum required offering maps to 必修
    expect(
      resolveGraduationCategory(
        {
          course_code: "999999",
          course_name: "未知专业必修",
          category_raw: "2024专业教育课/专业必修课",
        },
        meta,
        rules,
      ),
    ).toEqual(["必修", "2024专业教育课/专业必修课"]);
  });
});

describe("icsBuilder", () => {
  it("infers Week-1 Monday for fall and spring terms", () => {
    expect(inferSemesterStartDate("2026-2027学年第一学期")).toBe("2026-09-07");
    expect(inferSemesterStartDate("2026-2027学年第二学期")).toBe("2027-03-01");
  });

  it("builds valid RFC 5545 CRLF ICS with Asia/Shanghai VTIMEZONE, RRULE, period 13, and 75-octet folding", () => {
    const cells = [
      {
        course_code: "0004504882",
        course_name:
          "管理学基础（超长课程名称测试：含逗号,分号;反斜杠\\与中文字符折叠边界检验测试课程）",
        teacher: "刘克春",
        location: "麦二教2405[多媒体教室43],北区;一楼",
        time_raw: "1-10 一[6-7节]",
        weekday: 1,
        periods: [6, 7],
        weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        week_label: "第1-10周",
        period_label: "第6-7节",
      },
      {
        course_code: "1001000061",
        course_name: "企业运营沙盘模拟",
        teacher: "吴志斌",
        location: "蛟南区0504",
        time_raw: "1-15(单) 三[10-13节]",
        weekday: 3,
        periods: [10, 11, 12],
        raw_end_period: 13,
        weeks: [1, 3, 5, 7, 9, 11, 13, 15],
        week_label: "第1,3,5,7,9,11,13,15周",
        period_label: "第10-13节",
      },
    ];

    const [ics, eventsCount] = buildIcsCalendar(cells, {
      termStartDate: "2026-09-07",
      calendarName: "拾课课表 - 2026-2027学年第一学期",
    });

    expect(eventsCount).toBe(2);
    expect(ics.endsWith("\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");

    const physicalLines = ics.split("\r\n").slice(0, -1);
    for (const line of physicalLines) {
      expect(UTF8_ENCODER.encode(line).length).toBeLessThanOrEqual(75);
    }

    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("BEGIN:VCALENDAR\r\n");
    expect(unfolded).toContain("BEGIN:VTIMEZONE\r\n");
    expect(unfolded).toContain("TZID:Asia/Shanghai\r\n");
    expect(unfolded).toContain("\\,");
    expect(unfolded).toContain("\\;");
    expect(unfolded).toContain("\\\\");
    expect(unfolded).toContain("RRULE:FREQ=WEEKLY;COUNT=10");
    expect(unfolded).toContain("RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=8");
    expect(unfolded).toContain("DTSTART;TZID=Asia/Shanghai:20260907T140000");
    expect(unfolded).toContain("DTEND;TZID=Asia/Shanghai:20260907T153500");
    expect(unfolded).toContain("DTSTART;TZID=Asia/Shanghai:20260909T184000");
    expect(unfolded).toContain("DTEND;TZID=Asia/Shanghai:20260909T215500");

    const uids = unfolded
      .split("\r\n")
      .filter((line) => line.startsWith("UID:"))
      .map((line) => line.slice(4));
    expect(uids).toHaveLength(2);
    expect(new Set(uids).size).toBe(2);
  });

  it("folds multibyte UTF-8 & emoji lines without splitting codepoints", () => {
    const line = `SUMMARY:${"中文课程📘".repeat(12)}`;
    const folded = foldIcsLine(line);
    for (const part of folded.split("\r\n")) {
      expect(UTF8_ENCODER.encode(part).length).toBeLessThanOrEqual(75);
    }
    expect(folded.replace(/\r\n /g, "")).toBe(line);
    expect(escapeIcsText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
  });

  it("produces valid empty calendar and rejects malformed start date", () => {
    const [ics, count] = buildIcsCalendar([], { termStartDate: "2026-09-07" });
    expect(count).toBe(0);
    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).not.toContain("BEGIN:VEVENT");
    expect(() =>
      buildIcsCalendar([], { termStartDate: "2026-02-30" }),
    ).toThrow(/开学日期格式无效/);
  });
});
