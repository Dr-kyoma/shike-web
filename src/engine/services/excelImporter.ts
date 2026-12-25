import type {
  DeletePublicTermRequest,
  ImportStatusData,
  PublicCatalogTimeSlot,
} from "@/api/types";
import {
  CATEGORY_FIELD_ALIASES,
  COURSE_FIELD_ALIASES,
  type CategoryMappingRule,
  DEFAULT_TERM,
  FILE_KEYS,
  PUBLIC_KEYS,
  TERM_FIELD_ALIASES,
  cleanText,
  combineCategoryParts,
  combineTime,
  containsOnlineKeyword,
  extractCombinedCategory,
  extractCourseCodeName,
  extractLocationsFromTimeLocation,
  findCategoryColumns,
  findColumn,
  findFirstColumn,
  looksLikeTermTitle,
  mapCategory,
  normalizeCode,
  parseTimeEntries,
  rowHasContent,
  rowToJson,
  tableFromRows,
  toFloat,
} from "../domain";
import {
  type CompletedCourseStoreRow,
  type CurriculumPlanStoreRow,
  type GraduationRequirementStoreRow,
  type ImportIssueStoreRow,
  type PersonalStoreState,
  type PublicOverlayState,
  type UserOfferingStoreRow,
  createEmptyPublicOverlay,
} from "../storage";
import { ApiError } from "./apiError";
import {
  buildEffectiveCourses,
  getEffectiveCategoryRules,
  getEffectiveOfferings,
} from "./catalogBuilder";
import type { CatalogStore } from "./catalogStore";
import { compareTerms } from "./committedCache";
import {
  type SheetMatrixMap,
  type SpreadsheetFileLike,
  getFileExtension,
  nonEmptySheets,
  readSpreadsheetFile,
} from "./excelReader";
import { type RawFileRecord, generateImportReport } from "./reportService";

const DIGIT_CODE_RE = /\d{6,}/g;

const ALLOWED_EXTENSIONS = new Set([".xlsx", ".xls", ".csv"]);

function cloneState<T>(value: T): T {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function validateUploadFile(file: SpreadsheetFileLike | null | undefined): SpreadsheetFileLike | null {
  if (!file || !file.name) return null;
  const ext = getFileExtension(file.name);
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new ApiError(
      `${file.name} 不是支持的表格文件（仅支持 .xlsx/.xls/.csv）`,
      400,
      "VALIDATION_ERROR",
    );
  }
  return file;
}

function extractAliasCodes(courseCode: string, rowJsonStr: string): string[] {
  if (!rowJsonStr) return [];
  const seen = new Set<string>();
  const aliases: string[] = [];
  for (const m of rowJsonStr.matchAll(DIGIT_CODE_RE)) {
    const tok = m[0];
    if (tok !== courseCode && !seen.has(tok)) {
      seen.add(tok);
      aliases.push(tok);
    }
  }
  return aliases;
}

function dupKey(params: {
  term: string;
  code: string;
  name: string;
  credits: number | null;
  category_raw: string;
  teacher: string;
  class_name: string;
  admin_class?: string;
  ban_no?: string;
  time_raw: string;
  location: string;
  source: string;
  row_json: Record<string, string>;
}): string {
  return [
    cleanText(params.term),
    cleanText(params.code),
    cleanText(params.name),
    params.credits === null ? "" : String(params.credits),
    cleanText(params.category_raw),
    cleanText(params.teacher),
    cleanText(params.class_name),
    cleanText(params.admin_class ?? "") || cleanText(params.row_json["21"] ?? ""),
    cleanText(params.ban_no ?? "") || cleanText(params.row_json["12"] ?? ""),
    cleanText(params.time_raw),
    cleanText(params.location),
    cleanText(params.source),
  ].join("\u0000");
}

function sortedTermsFromOfferings(offerings: readonly UserOfferingStoreRow[]): string[] {
  const set = new Set<string>();
  for (const o of offerings) {
    const t = cleanText(o.term);
    if (t) set.add(t);
  }
  return Array.from(set).sort((a, b) => compareTerms(b, a));
}

interface CourseUpsertTracker {
  byCode: Map<string, { credits: number | null }>;
  byNameSource: Map<string, { credits: number | null }>;
}

class WorkingImporter {
  readonly personal: PersonalStoreState;
  readonly overlay: PublicOverlayState;
  readonly currentTerm: string;
  readonly rules: readonly CategoryMappingRule[];
  readonly rawFiles: RawFileRecord[] = [];
  rawRowsCount = 0;

  private readonly offeringKeys = new Map<string, [string, number]>();
  private readonly courseTracker: CourseUpsertTracker = {
    byCode: new Map(),
    byNameSource: new Map(),
  };

  constructor(
    personal: PersonalStoreState,
    overlay: PublicOverlayState,
    currentTerm: string,
    rules: readonly CategoryMappingRule[],
  ) {
    this.personal = personal;
    this.overlay = overlay;
    this.currentTerm = currentTerm;
    this.rules = rules;
  }

  private addIssue(
    fileKey: string,
    sheetName: string | null,
    rowIndex: number | null,
    issueType: string,
    message: string,
    rowJson: Record<string, string> | string = {},
  ): void {
    const row: ImportIssueStoreRow = {
      id: this.personal.next_ids.import_issues++,
      file_key: fileKey,
      sheet_name: sheetName ?? "",
      row_index: rowIndex,
      issue_type: issueType,
      message,
      row_json: typeof rowJson === "string" ? rowJson : JSON.stringify(rowJson),
    };
    this.personal.import_issues.push(row);
  }

  private trackCourseQuality(params: {
    courseCode: string;
    courseName: string;
    credits: number | null;
    categoryRaw: string;
    source: string;
    rowJson: Record<string, string>;
    fileKey: string;
    sheetName: string;
    rowIndex: number;
  }): void {
    const code = normalizeCode(params.courseCode);
    const name = cleanText(params.courseName);
    const creditValue = toFloat(params.credits, null);
    const category = cleanText(params.categoryRaw);
    const catNorm = mapCategory(category, this.rules);
    if (category && !catNorm) {
      this.addIssue(
        params.fileKey,
        params.sheetName,
        params.rowIndex,
        "unmapped_category",
        `类别未映射：${category}`,
        params.rowJson,
      );
    }

    const existing = code
      ? this.courseTracker.byCode.get(code)
      : this.courseTracker.byNameSource.get(`${name}\u0000${params.source}`);

    if (existing) {
      if (
        existing.credits !== null &&
        creditValue !== null &&
        Math.abs(existing.credits - creditValue) > 1e-9
      ) {
        this.addIssue(
          params.fileKey,
          params.sheetName,
          params.rowIndex,
          "credit_conflict",
          `课程 ${code || name} 学分冲突：已有 ${existing.credits}，新值 ${creditValue}`,
          params.rowJson,
        );
      }
      if (existing.credits === null && creditValue !== null) {
        existing.credits = creditValue;
      }
      return;
    }

    const entry = { credits: creditValue };
    if (code) {
      this.courseTracker.byCode.set(code, entry);
    } else {
      this.courseTracker.byNameSource.set(`${name}\u0000${params.source}`, entry);
    }
  }

  private buildOfferingTimes(params: {
    fileKey: string;
    sheetName: string;
    rowIndex: number;
    rowJson: Record<string, string>;
    timeRaw: string;
    weeksText: string;
    sectionsText: string;
    isOnline: 0 | 1;
  }): PublicCatalogTimeSlot[] {
    const { fileKey, sheetName, rowIndex, rowJson, timeRaw, weeksText, sectionsText, isOnline } =
      params;
    if (!cleanText(timeRaw)) {
      const parseStatus = isOnline ? "empty_online" : "empty_missing";
      const note = isOnline ? "网课无时间字段" : "非网课缺少时间字段";
      if (!isOnline) {
        this.addIssue(fileKey, sheetName, rowIndex, "missing_time", "非网课课程缺少时间字段。", rowJson);
      }
      return [
        {
          weekday: null,
          start_period: null,
          end_period: null,
          periods: [],
          week_start: null,
          week_end: null,
          weeks: [],
          week_type: "unknown",
          time_raw: "",
          parse_status: parseStatus,
          note,
        },
      ];
    }

    const entries = parseTimeEntries(timeRaw, weeksText, sectionsText);
    if (entries.length === 0) {
      if (isOnline) {
        return [
          {
            weekday: null,
            start_period: null,
            end_period: null,
            periods: [],
            week_start: null,
            week_end: null,
            weeks: [],
            week_type: "unknown",
            time_raw: timeRaw,
            parse_status: "empty_online",
            note: "网课无星期节次信息",
          },
        ];
      }
      this.addIssue(
        fileKey,
        sheetName,
        rowIndex,
        "time_parse_failed",
        `无法解析时间字段：${timeRaw}`,
        rowJson,
      );
      return [
        {
          weekday: null,
          start_period: null,
          end_period: null,
          periods: [],
          week_start: null,
          week_end: null,
          weeks: [],
          week_type: "unknown",
          time_raw: timeRaw,
          parse_status: "parse_failed",
          note: "无法解析时间文本",
        },
      ];
    }

    return entries.map((e) => ({
      weekday: e.weekday,
      start_period: e.start_period,
      end_period: e.end_period,
      periods: e.periods,
      week_start: e.week_start,
      week_end: e.week_end,
      weeks: e.weeks,
      week_type: e.week_type,
      time_raw: e.time_raw,
      parse_status: e.parse_status,
      note: e.note,
    }));
  }

  async importFile(fileKey: string, file: SpreadsheetFileLike): Promise<void> {
    const fileRecord: RawFileRecord = {
      file_key: fileKey,
      file_name: file.name,
      file_type: getFileExtension(file.name).replace(/^\./, ""),
      status: "started",
      note: "",
    };
    this.rawFiles.push(fileRecord);

    let allSheets: SheetMatrixMap;
    try {
      allSheets = await readSpreadsheetFile(file);
    } catch (err) {
      const msg = `读取工作簿失败：${err instanceof Error ? err.message : String(err)}`;
      fileRecord.status = "error";
      fileRecord.note = msg;
      this.addIssue(fileKey, null, null, "read_excel_failed", msg, {});
      throw new ApiError(msg, 400, "IMPORT_ERROR");
    }

    const [validSheets, emptyNames] = nonEmptySheets(allSheets);
    for (const sheetName of emptyNames) {
      this.addIssue(
        fileKey,
        sheetName,
        null,
        "empty_sheet",
        "空 sheet，已跳过标准化导入。",
        {},
      );
    }

    for (const rows of Object.values(validSheets)) {
      for (const row of rows) {
        if (rowHasContent(row)) this.rawRowsCount += 1;
      }
    }

    const beforeCompleted = this.personal.completed_courses.length;
    const beforeCurriculum = this.personal.curriculum_plan.length;
    const beforeGrad = this.personal.graduation_requirements.length;
    const beforeOfferings = this.overlay.user_offerings.length;

    try {
      if (fileKey === "completed_courses") {
        this.importCompleted(fileKey, validSheets);
      } else if (fileKey === "curriculum_plan") {
        this.importCurriculum(fileKey, validSheets);
      } else if (fileKey === "graduation_requirements") {
        this.importGraduationReqs(fileKey, validSheets);
      } else if (fileKey === "pre_schedule") {
        this.importPreSchedule(fileKey, validSheets);
      } else if (fileKey === "general_education") {
        this.importGeneralEd(fileKey, validSheets);
      }
      const added =
        fileKey === "completed_courses"
          ? this.personal.completed_courses.length - beforeCompleted
          : fileKey === "curriculum_plan"
            ? this.personal.curriculum_plan.length - beforeCurriculum
            : fileKey === "graduation_requirements"
              ? this.personal.graduation_requirements.length - beforeGrad
              : this.overlay.user_offerings.length - beforeOfferings;
      if (added === 0) {
        throw new ApiError(
          `文件 ${file.name} 未识别到任何有效记录，已取消本次导入以保护现有数据，请检查表头列名与文件类型是否匹配。`,
          400,
          "VALIDATION_ERROR",
        );
      }
    } catch (err) {
      const msg = `标准化导入失败：${err instanceof Error ? err.message : String(err)}`;
      fileRecord.status = "partial";
      fileRecord.note = msg;
      this.addIssue(fileKey, null, null, "standard_import_failed", msg, {});
      throw err instanceof ApiError ? err : new ApiError(msg, 400, "IMPORT_ERROR");
    }

    fileRecord.status = "ok";
  }

  private importCompleted(fileKey: string, sheets: SheetMatrixMap): void {
    for (const [sheetName, rows] of Object.entries(sheets)) {
      const [cols, records, headerRow] = tableFromRows(rows);
      if (records.length === 0) continue;

      const courseCol = findFirstColumn(cols, COURSE_FIELD_ALIASES);
      const codeCol = findColumn(cols, ["课程代码", "课程编码"], ["代码", "编码"]);
      const creditCol = findColumn(cols, ["学分"], ["学分"]);
      const earnedCol = findColumn(cols, ["获得学分"], ["获得学分"]);
      const scoreCol = findColumn(cols, ["成绩"], ["成绩"]);
      let catCols = findCategoryColumns(cols, true);
      if (catCols.length === 0) {
        const fallbackCat = findFirstColumn(cols, CATEGORY_FIELD_ALIASES);
        if (fallbackCat) catCols = [fallbackCat];
      }
      const termCol = findFirstColumn(cols, TERM_FIELD_ALIASES);

      if (!courseCol && !codeCol) {
        this.addIssue(fileKey, sheetName, headerRow, "missing_field", "未识别课程字段。", {});
        continue;
      }

      let activeTerm = "";
      for (const rec of records) {
        const rowIndex = rec._raw_row_index;
        const rjson = rowToJson(rows[rowIndex - 1] ?? []);
        const courseText = courseCol ? String(rec[courseCol] ?? "") : "";
        if (looksLikeTermTitle(courseText)) {
          activeTerm = courseText;
          continue;
        }
        const term = termCol ? String(rec[termCol] ?? "") : activeTerm;
        const [code, name] = extractCourseCodeName(
          courseText,
          codeCol ? rec[codeCol] : "",
          courseText,
        );
        if (!name && !code) continue;
        if (!code) {
          this.addIssue(
            fileKey,
            sheetName,
            rowIndex,
            "missing_course_code",
            `无法识别课程代码：${name || JSON.stringify(rjson)}`,
            rjson,
          );
        }
        const credits = toFloat(creditCol ? rec[creditCol] : "", null);
        const earned = toFloat(earnedCol ? rec[earnedCol] : "", null);
        const score = scoreCol ? String(rec[scoreCol] ?? "") : "";
        if (credits === null && earned === null) {
          this.addIssue(
            fileKey,
            sheetName,
            rowIndex,
            "missing_credit",
            `无法识别学分：${name || JSON.stringify(rjson)}`,
            rjson,
          );
        }
        const catRaw = extractCombinedCategory(rec, catCols);

        const compRow: CompletedCourseStoreRow = {
          id: this.personal.next_ids.completed_courses++,
          term: cleanText(term),
          course_code: code,
          course_name: name,
          credits,
          earned_credits: earned,
          score: cleanText(score),
          category_raw: cleanText(catRaw),
          is_manual: false,
        };
        this.personal.completed_courses.push(compRow);

        this.trackCourseQuality({
          courseCode: code,
          courseName: name,
          credits: credits !== null ? credits : earned,
          categoryRaw: catRaw,
          source: "completed_courses",
          rowJson: rjson,
          fileKey,
          sheetName,
          rowIndex,
        });
      }
    }
  }

  private importCurriculum(fileKey: string, sheets: SheetMatrixMap): void {
    const planEntries = Object.entries(sheets).filter(([k]) => k.includes("培养计划"));
    const targets = planEntries.length > 0 ? planEntries : Object.entries(sheets);

    for (const [sheetName, rows] of targets) {
      const [cols, records, headerRow] = tableFromRows(rows);
      if (records.length === 0) continue;

      const termCol = findFirstColumn(cols, TERM_FIELD_ALIASES);
      const courseCol = findFirstColumn(cols, COURSE_FIELD_ALIASES);
      const codeCol = findColumn(cols, ["课程代码", "课程编码"], ["代码", "编码"]);
      const creditCol = findColumn(cols, ["学分"], ["学分"]);
      const catCols = findCategoryColumns(cols, false);
      const statusCol = findColumn(cols, ["课程地位"], ["课程地位", "地位"]);
      const examCol = findColumn(cols, ["考核方式"], ["考核"]);
      const htCol = findColumn(cols, ["总学时"], ["总学时"]);
      const hwCol = findColumn(cols, ["周学时"], ["周学时"]);

      if (!courseCol && !codeCol) {
        this.addIssue(fileKey, sheetName, headerRow, "missing_field", "未识别课程字段。", {});
        continue;
      }

      let activeTerm = "";
      for (const rec of records) {
        const rowIndex = rec._raw_row_index;
        const rjson = rowToJson(rows[rowIndex - 1] ?? []);
        const tv = termCol ? String(rec[termCol] ?? "") : "";
        if (tv) activeTerm = tv;
        const courseText = courseCol ? String(rec[courseCol] ?? "") : "";
        const [code, name] = extractCourseCodeName(
          courseText,
          codeCol ? rec[codeCol] : "",
          courseText,
        );
        if (!name && !code) continue;
        if (!code) {
          this.addIssue(
            fileKey,
            sheetName,
            rowIndex,
            "missing_course_code",
            `无法识别课程代码：${name || JSON.stringify(rjson)}`,
            rjson,
          );
        }
        const credits = toFloat(creditCol ? rec[creditCol] : "", null);
        if (credits === null) {
          this.addIssue(
            fileKey,
            sheetName,
            rowIndex,
            "missing_credit",
            `无法识别学分：${name || JSON.stringify(rjson)}`,
            rjson,
          );
        }
        const catRaw = extractCombinedCategory(rec, catCols);
        const cStatus = statusCol ? String(rec[statusCol] ?? "") : "";
        const isRequired: 0 | 1 = catRaw.includes("必修") || cStatus.includes("必修") ? 1 : 0;

        const curRow: CurriculumPlanStoreRow = {
          id: this.personal.next_ids.curriculum_plan++,
          term: cleanText(activeTerm),
          course_code: code,
          course_name: name,
          credits,
          category_raw: cleanText(catRaw),
          course_status: cleanText(cStatus),
          is_required: isRequired,
          exam_type: examCol ? cleanText(rec[examCol]) : "",
          hours_total: htCol ? cleanText(rec[htCol]) : "",
          hours_weekly: hwCol ? cleanText(rec[hwCol]) : "",
        };
        this.personal.curriculum_plan.push(curRow);

        this.trackCourseQuality({
          courseCode: code,
          courseName: name,
          credits,
          categoryRaw: catRaw || cStatus,
          source: "curriculum_plan",
          rowJson: rjson,
          fileKey,
          sheetName,
          rowIndex,
        });
      }
    }
  }

  private importGraduationReqs(fileKey: string, sheets: SheetMatrixMap): void {
    for (const [sheetName, rows] of Object.entries(sheets)) {
      for (let idx = 0; idx < rows.length; idx += 1) {
        const rawRow = rows[idx];
        if (!rowHasContent(rawRow)) continue;
        const rowIndex = idx + 1;
        const rjson = rowToJson(rawRow);
        const nonempty = rawRow.map((v) => cleanText(v)).filter(Boolean);
        if (nonempty.length < 2) continue;

        const reqCredits = toFloat(nonempty[nonempty.length - 1], null);
        if (reqCredits === null) continue;
        const names = nonempty
          .slice(0, -1)
          .filter((v) => toFloat(v, null) === null);
        const reqName =
          names.length > 0 ? names[names.length - 1] : nonempty[nonempty.length - 2];

        if (reqName.includes("合计")) {
          this.addIssue(
            fileKey,
            sheetName,
            rowIndex,
            "requirement_total",
            "合计行未作为普通毕业板块导入。",
            rjson,
          );
          continue;
        }

        const gradRow: GraduationRequirementStoreRow = {
          id: this.personal.next_ids.graduation_requirements++,
          requirement_name: reqName,
          required_credits: reqCredits,
        };
        this.personal.graduation_requirements.push(gradRow);
      }
    }
  }

  private importPreSchedule(fileKey: string, sheets: SheetMatrixMap): void {
    const sheetEntries = Object.entries(sheets);
    const hasMultipleSheets = sheetEntries.length > 1;
    for (const [sheetName, rows] of sheetEntries) {
      const [cols, records, headerRow] = tableFromRows(rows);
      if (records.length === 0) continue;

      const codeCol = findColumn(cols, ["课程代码", "课程编码"], ["课程代码", "课程编码"]);
      const nameCol = findColumn(cols, ["课程名称", "课程名"], ["课程名称", "课程名"]);
      const courseCol =
        !codeCol && !nameCol
          ? findFirstColumn(cols, COURSE_FIELD_ALIASES)
          : findColumn(cols, ["课程", "课程/环节"], []);
      const creditCol = findColumn(cols, ["学分"], ["学分"]);
      const catCols = findCategoryColumns(cols, true);
      const teacherCol = findColumn(
        cols,
        ["主讲教师姓名", "任课教师", "教师"],
        ["教师姓名", "任课教师", "教师"],
        ["部门", "学院", "单位", "工号"],
      );
      const classCol = findColumn(cols, ["上课班级名称", "班级名称"], ["上课班级名称"]);
      const mergeClassCol = findColumn(
        cols,
        ["行政班级", "合班信息", "上课班级构成"],
        ["行政班级", "合班信息", "班级构成"],
      );
      const banCol = findColumn(
        cols,
        ["上课班号", "上课班级代码", "教学班号", "班号"],
        ["上课班号", "班级代码", "班号"],
      );
      const timeLocCol = findColumn(cols, ["上课时间地点"], ["时间地点"]);
      const timeDirectCol = findColumn(
        cols,
        ["上课时间", "时间", "周次节次", "星期节次"],
        ["上课时间", "周次节次", "星期节次"],
        ["地点"],
      );
      const locCol = findColumn(
        cols,
        ["上课地点", "地点"],
        ["上课地点", "地点"],
        ["时间地点", "容量", "人数", "数量"],
      );
      const campusCol = findColumn(cols, ["校区"], ["校区"]);
      const teachCol = findColumn(cols, ["授课方式", "教学方式"], ["授课方式", "教学方式"]);
      const noteCol = findColumn(cols, ["备注"], ["备注"]);
      const weeksCol = findColumn(cols, ["周次"], ["周次"]);
      const secCol = findColumn(cols, ["节次"], ["节次"]);

      const hasScheduleSignal = Boolean(
        creditCol || timeLocCol || timeDirectCol || weeksCol || secCol,
      );
      if (!hasScheduleSignal) {
        // Skip scratch / auxiliary sheets (e.g. Sheet2/Sheet3 without schedule columns)
        if (!hasMultipleSheets) {
          this.addIssue(
            fileKey,
            sheetName,
            headerRow,
            "missing_field",
            "未识别课表学分/教师/时间字段。",
            {},
          );
        }
        continue;
      }

      if (!codeCol && !nameCol && !courseCol) {
        this.addIssue(
          fileKey,
          sheetName,
          headerRow,
          "missing_field",
          "未识别课程代码/名称字段。",
          {},
        );
        continue;
      }

      for (const rec of records) {
        const rowIndex = rec._raw_row_index;
        const rjson = rowToJson(rows[rowIndex - 1] ?? []);
        const combinedCourseText = courseCol ? rec[courseCol] : "";
        const [code, name] = extractCourseCodeName(
          combinedCourseText || (nameCol ? rec[nameCol] : ""),
          codeCol ? rec[codeCol] : "",
          nameCol ? rec[nameCol] : "",
        );
        if (!name && !code) continue;
        if (!code) {
          this.addIssue(
            fileKey,
            sheetName,
            rowIndex,
            "missing_course_code",
            `无法识别课程代码：${name || JSON.stringify(rjson)}`,
            rjson,
          );
        }
        const credits = toFloat(creditCol ? rec[creditCol] : "", null);
        if (credits === null) {
          this.addIssue(
            fileKey,
            sheetName,
            rowIndex,
            "missing_credit",
            `无法识别学分：${name || JSON.stringify(rjson)}`,
            rjson,
          );
        }
        const catRaw = extractCombinedCategory(rec, catCols);
        const timeLocRaw = timeLocCol ? cleanText(rec[timeLocCol]) : "";
        const timeRaw = combineTime(rec, cols);
        const teacher = teacherCol ? cleanText(rec[teacherCol]) : "";
        const rawClassName = classCol ? cleanText(rec[classCol]) : "";
        const mergeClass = mergeClassCol ? cleanText(rec[mergeClassCol]) : "";
        const banNo = banCol ? cleanText(rec[banCol]) : "";
        const className = rawClassName || mergeClass;
        const adminClass = mergeClass || rawClassName || cleanText(rjson["21"] ?? "");
        let location = locCol ? cleanText(rec[locCol]) : "";
        if (!location && timeLocRaw) {
          location = extractLocationsFromTimeLocation(timeLocRaw);
        }
        if (!location && campusCol) {
          location = cleanText(rec[campusCol]);
        }
        const isOnline = containsOnlineKeyword(
          name,
          catRaw,
          noteCol ? rec[noteCol] : "",
          teachCol ? rec[teachCol] : "",
          "pre_schedule",
        );

        const dk = dupKey({
          term: this.currentTerm,
          code,
          name,
          credits,
          category_raw: catRaw,
          teacher,
          class_name: className,
          admin_class: mergeClass || adminClass,
          ban_no: banNo,
          time_raw: timeRaw,
          location,
          source: "pre_schedule",
          row_json: rjson,
        });
        const first = this.offeringKeys.get(dk);
        if (first) {
          this.addIssue(
            fileKey,
            sheetName,
            rowIndex,
            "duplicate_offering",
            `重复开课记录，已跳过标准化导入；首次出现：${first[0]} 第 ${first[1]} 行。`,
            rjson,
          );
          continue;
        }
        this.offeringKeys.set(dk, [sheetName, rowIndex]);

        const rawJsonStr = JSON.stringify(rjson);
        const times = this.buildOfferingTimes({
          fileKey,
          sheetName,
          rowIndex,
          rowJson: rjson,
          timeRaw,
          weeksText: weeksCol ? cleanText(rec[weeksCol]) : "",
          sectionsText: secCol ? cleanText(rec[secCol]) : "",
          isOnline,
        });

        const offering: UserOfferingStoreRow = {
          id: this.overlay.next_offering_id++,
          term: this.currentTerm,
          course_code: code,
          course_name: name,
          credits,
          category_raw: catRaw,
          teacher,
          class_name: className,
          admin_class: adminClass,
          alias_codes: extractAliasCodes(code, rawJsonStr),
          time_raw: timeRaw,
          location,
          source: "pre_schedule",
          is_online: isOnline,
          times,
          raw_json: rawJsonStr,
        };
        this.overlay.user_offerings.push(offering);

        this.trackCourseQuality({
          courseCode: code,
          courseName: name,
          credits,
          categoryRaw: catRaw,
          source: "offerings",
          rowJson: rjson,
          fileKey,
          sheetName,
          rowIndex,
        });
      }
    }
  }

  private importGeneralEd(fileKey: string, sheets: SheetMatrixMap): void {
    for (const [sheetName, rows] of Object.entries(sheets)) {
      const [cols, records, headerRow] = tableFromRows(rows);
      if (records.length === 0) continue;

      const codeCol = findColumn(cols, ["课程代码", "课程编码"], ["课程代码", "课程编码"]);
      const nameCol = findColumn(cols, ["课程名称", "课程名"], ["课程名称", "课程名"]);
      const creditCol = findColumn(cols, ["新学分", "学分"], ["学分"]);
      let catCol = findColumn(cols, ["模块"], ["模块"]);
      let extraCatCols = findCategoryColumns(cols, false).filter((c) => c !== catCol);
      if (!catCol && extraCatCols.length > 0) {
        catCol = extraCatCols[0];
        extraCatCols = extraCatCols.slice(1);
      }
      const locCol = findColumn(cols, ["课程归属", "外校慕课平台"], ["课程归属", "平台"]);
      const noteCol = findColumn(cols, ["备注"], ["备注"]);
      const teachCol = findColumn(cols, ["授课方式", "教学方式"], ["授课方式", "教学方式"]);
      const weeksCol = findColumn(cols, ["周次"], ["周次"]);
      const secCol = findColumn(cols, ["节次"], ["节次"]);

      if (!codeCol && !nameCol) {
        this.addIssue(
          fileKey,
          sheetName,
          headerRow,
          "missing_field",
          "通识库未识别课程代码/名称字段。",
          {},
        );
        continue;
      }

      let lastCat = "";
      for (const rec of records) {
        const rowIndex = rec._raw_row_index;
        const rjson = rowToJson(rows[rowIndex - 1] ?? []);
        const catParts: string[] = [];
        if (catCol) {
          const val = cleanText(rec[catCol]);
          if (val) {
            lastCat = val;
            catParts.push(val);
          } else {
            catParts.push(lastCat);
          }
        }
        for (const c of extraCatCols) {
          catParts.push(cleanText(rec[c]));
        }
        const catRaw = combineCategoryParts(catParts);
        const [code, name] = extractCourseCodeName(
          nameCol ? rec[nameCol] : "",
          codeCol ? rec[codeCol] : "",
          nameCol ? rec[nameCol] : "",
        );
        if (!name && !code) continue;
        if (!code) {
          this.addIssue(
            fileKey,
            sheetName,
            rowIndex,
            "missing_course_code",
            `无法识别课程代码：${name || JSON.stringify(rjson)}`,
            rjson,
          );
        }
        const credits = toFloat(creditCol ? rec[creditCol] : "", null);
        if (credits === null) {
          this.addIssue(
            fileKey,
            sheetName,
            rowIndex,
            "missing_credit",
            `无法识别学分：${name || JSON.stringify(rjson)}`,
            rjson,
          );
        }
        const timeRaw = combineTime(rec, cols);
        const location = locCol ? cleanText(rec[locCol]) : "";
        const isOnline = containsOnlineKeyword(
          name,
          catRaw,
          noteCol ? rec[noteCol] : "",
          teachCol ? rec[teachCol] : "",
          "general_education",
          sheetName,
          location,
        );

        const dk = dupKey({
          term: this.currentTerm,
          code,
          name,
          credits,
          category_raw: catRaw,
          teacher: "",
          class_name: "",
          time_raw: timeRaw,
          location,
          source: "general_education",
          row_json: rjson,
        });
        const first = this.offeringKeys.get(dk);
        if (first) {
          this.addIssue(
            fileKey,
            sheetName,
            rowIndex,
            "duplicate_offering",
            `重复开课记录，已跳过标准化导入；首次出现：${first[0]} 第 ${first[1]} 行。`,
            rjson,
          );
          continue;
        }
        this.offeringKeys.set(dk, [sheetName, rowIndex]);

        const rawJsonStr = JSON.stringify(rjson);
        const times = this.buildOfferingTimes({
          fileKey,
          sheetName,
          rowIndex,
          rowJson: rjson,
          timeRaw,
          weeksText: weeksCol ? cleanText(rec[weeksCol]) : "",
          sectionsText: secCol ? cleanText(rec[secCol]) : "",
          isOnline,
        });

        const offering: UserOfferingStoreRow = {
          id: this.overlay.next_offering_id++,
          term: this.currentTerm,
          course_code: code,
          course_name: name,
          credits,
          category_raw: catRaw,
          teacher: "",
          class_name: "",
          admin_class: cleanText(rjson["21"] ?? ""),
          alias_codes: extractAliasCodes(code, rawJsonStr),
          time_raw: timeRaw,
          location,
          source: "general_education",
          is_online: isOnline,
          times,
          raw_json: rawJsonStr,
        };
        this.overlay.user_offerings.push(offering);

        this.trackCourseQuality({
          courseCode: code,
          courseName: name,
          credits,
          categoryRaw: catRaw,
          source: "offerings",
          rowJson: rjson,
          fileKey,
          sheetName,
          rowIndex,
        });
      }
    }
  }

  postImportChecks(allEffectiveOfferings: readonly UserOfferingStoreRow[]): void {
    const offeredCodes = new Set<string>();
    for (const o of allEffectiveOfferings) {
      if (o.term === this.currentTerm && o.course_code) {
        offeredCodes.add(o.course_code);
      }
    }
    for (const cp of this.personal.curriculum_plan) {
      if (
        cp.is_required === 1 &&
        cp.term === this.currentTerm &&
        cp.course_code &&
        !offeredCodes.has(cp.course_code)
      ) {
        this.addIssue(
          "curriculum_plan",
          null,
          null,
          "required_but_not_offered_this_term",
          `培养方案必修但当前学期未开课：${cp.course_code} ${cp.course_name}`,
          {},
        );
      }
    }
  }
}

function upsertDeletedTermSource(
  overlay: PublicOverlayState,
  term: string,
  source: string,
): void {
  const exists = overlay.deleted_term_sources.some(
    (d) => d.term === term && d.source === source,
  );
  if (!exists) {
    overlay.deleted_term_sources.push({ term, source });
  }
}

async function persistFailureStatus(
  store: CatalogStore,
  err: unknown,
): Promise<ImportStatusData> {
  const errorMsg = err instanceof Error ? err.message : String(err);
  const failedStatus: ImportStatusData = {
    ok: false,
    error: errorMsg,
    restored: true,
    imported_at: new Date().toISOString(),
  };
  const currentPersonal = store.getPersonalState();
  await store.getStorage().savePersonalState({
    ...currentPersonal,
    import_status: failedStatus,
  });
  currentPersonal.import_status = failedStatus;
  return failedStatus;
}

export async function importInitFiles(
  store: CatalogStore,
  params: {
    term: string;
    completed_courses?: SpreadsheetFileLike | null;
    curriculum_plan?: SpreadsheetFileLike | null;
    graduation_requirements?: SpreadsheetFileLike | null;
    pre_schedule?: SpreadsheetFileLike | null;
    general_education?: SpreadsheetFileLike | null;
  },
): Promise<ImportStatusData> {
  await store.ensureInitialized();
  const cleanTerm = cleanText(params.term);
  if (!cleanTerm) {
    throw new ApiError("完整初始化必须指定学期", 400, "VALIDATION_ERROR");
  }

  const files: Record<string, SpreadsheetFileLike> = {};
  const rawMap: Record<string, SpreadsheetFileLike | null | undefined> = {
    completed_courses: params.completed_courses,
    curriculum_plan: params.curriculum_plan,
    graduation_requirements: params.graduation_requirements,
    pre_schedule: params.pre_schedule,
    general_education: params.general_education,
  };
  for (const [k, f] of Object.entries(rawMap)) {
    const validated = validateUploadFile(f);
    if (validated) files[k] = validated;
  }
  const missing = Object.keys(FILE_KEYS).filter((k) => !(k in files));
  if (missing.length > 0) {
    throw new ApiError(`完整初始化缺少文件：${missing.join(", ")}`, 400, "VALIDATION_ERROR");
  }

  // Transactional in-memory working copy (preserves persistent overrides/adjustments/committed)
  const workingPersonal = cloneState(store.getPersonalState());
  workingPersonal.current_term = cleanTerm;
  workingPersonal.completed_courses = [];
  workingPersonal.curriculum_plan = [];
  workingPersonal.graduation_requirements = [];
  workingPersonal.import_issues = [];
  workingPersonal.next_ids.completed_courses = 1;
  workingPersonal.next_ids.curriculum_plan = 1;
  workingPersonal.next_ids.graduation_requirements = 1;
  workingPersonal.next_ids.import_issues = 1;

  const workingOverlay = createEmptyPublicOverlay();
  workingOverlay.replace_base_catalog = true;

  const rules = getEffectiveCategoryRules(store.getBaseCatalog());
  const importer = new WorkingImporter(workingPersonal, workingOverlay, cleanTerm, rules);

  try {
    for (const fk of Object.keys(FILE_KEYS)) {
      await importer.importFile(fk, files[fk]);
    }
    const effectiveOfferings = getEffectiveOfferings(store.getBaseCatalog(), workingOverlay);
    importer.postImportChecks(effectiveOfferings);
    const effectiveCourses = buildEffectiveCourses(
      store.getBaseCatalog(),
      workingOverlay,
      workingPersonal,
      effectiveOfferings,
      rules,
    );
    const { report, counts } = generateImportReport({
      dbPath: store.getSnapshot().db_path,
      currentTerm: cleanTerm,
      courses: effectiveCourses,
      offerings: effectiveOfferings,
      personal: workingPersonal,
      rawFiles: importer.rawFiles,
      rawRowsCount: importer.rawRowsCount,
    });
    const terms = sortedTermsFromOfferings(effectiveOfferings);
    workingPersonal.import_report = report;

    const rebuildRes = await store.saveOverlayAndRebuild(workingOverlay, workingPersonal);
    const status: ImportStatusData = {
      ok: true,
      import_type: "完整初始化",
      term: cleanTerm,
      imported_at: new Date().toISOString(),
      file_count: Object.keys(files).length,
      files: Object.fromEntries(Object.entries(files).map(([k, f]) => [k, f.name])),
      backup_path: "browser-transactional-rollback",
      report_path: "indexeddb://shike_web_v1/import_report",
      report,
      overwritten_records: 0,
      terms,
      rebuild_ms: rebuildRes.rebuild_ms,
      counts,
    };
    workingPersonal.import_status = status;
    await store.getStorage().savePersonalState(workingPersonal);
    return status;
  } catch (err) {
    const failedStatus = await persistFailureStatus(store, err);
    if (err instanceof ApiError) {
      throw new ApiError(err.message, err.status, err.code, { status: failedStatus });
    }
    throw new ApiError(
      err instanceof Error ? err.message : "完整初始化失败",
      500,
      "IMPORT_ERROR",
      { status: failedStatus },
    );
  }
}

export async function importPublicTermFiles(
  store: CatalogStore,
  params: {
    term: string;
    overwrite?: boolean;
    pre_schedule?: SpreadsheetFileLike | null;
    general_education?: SpreadsheetFileLike | null;
  },
): Promise<ImportStatusData> {
  await store.ensureInitialized();
  const cleanTerm = cleanText(params.term);
  if (!cleanTerm) {
    throw new ApiError("公共学期数据导入必须指定学期", 400, "VALIDATION_ERROR");
  }

  const files: Record<string, SpreadsheetFileLike> = {};
  const pre = validateUploadFile(params.pre_schedule);
  if (pre) files.pre_schedule = pre;
  const ge = validateUploadFile(params.general_education);
  if (ge) files.general_education = ge;

  if (Object.keys(files).length === 0) {
    throw new ApiError("请至少上传预排课表或通识课程库", 400, "VALIDATION_ERROR");
  }

  const currentOfferings = getEffectiveOfferings(store.getBaseCatalog(), store.getPublicOverlay());
  const existing: Record<string, number> = {};
  for (const fk of Object.keys(files)) {
    const src = PUBLIC_KEYS[fk as keyof typeof PUBLIC_KEYS];
    const cnt = currentOfferings.filter((o) => o.term === cleanTerm && o.source === src).length;
    if (cnt > 0) existing[src] = cnt;
  }

  if (Object.keys(existing).length > 0 && !params.overwrite) {
    const status: ImportStatusData = {
      ok: false,
      needs_overwrite: true,
      term: cleanTerm,
      existing,
      message: "该学期已有对应公共数据，请选择覆盖或取消。",
    };
    throw new ApiError(status.message!, 409, "NEEDS_OVERWRITE", {
      data: status as unknown as Record<string, unknown>,
      status,
    });
  }

  const workingPersonal = cloneState(store.getPersonalState());
  const workingOverlay = cloneState(store.getPublicOverlay());
  let overwritten = 0;

  for (const fk of Object.keys(files)) {
    const src = PUBLIC_KEYS[fk as keyof typeof PUBLIC_KEYS];
    overwritten += existing[src] ?? 0;
    workingOverlay.user_offerings = workingOverlay.user_offerings.filter(
      (o) => !(o.term === cleanTerm && o.source === src),
    );
    upsertDeletedTermSource(workingOverlay, cleanTerm, src);
    workingPersonal.import_issues = workingPersonal.import_issues.filter(
      (i) => i.file_key !== src,
    );
  }
  workingPersonal.current_term = cleanTerm;

  const rules = getEffectiveCategoryRules(store.getBaseCatalog());
  const importer = new WorkingImporter(workingPersonal, workingOverlay, cleanTerm, rules);

  try {
    for (const [fk, f] of Object.entries(files)) {
      await importer.importFile(fk, f);
    }
    const effectiveOfferings = getEffectiveOfferings(store.getBaseCatalog(), workingOverlay);
    importer.postImportChecks(effectiveOfferings);
    const effectiveCourses = buildEffectiveCourses(
      store.getBaseCatalog(),
      workingOverlay,
      workingPersonal,
      effectiveOfferings,
      rules,
    );
    const { report, counts } = generateImportReport({
      dbPath: store.getSnapshot().db_path,
      currentTerm: cleanTerm,
      courses: effectiveCourses,
      offerings: effectiveOfferings,
      personal: workingPersonal,
      rawFiles: importer.rawFiles,
      rawRowsCount: importer.rawRowsCount,
    });
    const terms = sortedTermsFromOfferings(effectiveOfferings);
    workingPersonal.import_report = report;

    const rebuildRes = await store.saveOverlayAndRebuild(workingOverlay, workingPersonal);
    const status: ImportStatusData = {
      ok: true,
      import_type: "公共学期数据导入",
      term: cleanTerm,
      imported_at: new Date().toISOString(),
      file_count: Object.keys(files).length,
      files: Object.fromEntries(Object.entries(files).map(([k, f]) => [k, f.name])),
      backup_path: "browser-transactional-rollback",
      report_path: "indexeddb://shike_web_v1/import_report",
      report,
      overwritten_records: overwritten,
      terms,
      rebuild_ms: rebuildRes.rebuild_ms,
      counts,
    };
    workingPersonal.import_status = status;
    await store.getStorage().savePersonalState(workingPersonal);
    return status;
  } catch (err) {
    const failedStatus = await persistFailureStatus(store, err);
    if (err instanceof ApiError) {
      throw new ApiError(err.message, err.status, err.code, { status: failedStatus });
    }
    throw new ApiError(
      err instanceof Error ? err.message : "公共学期数据导入失败",
      500,
      "IMPORT_ERROR",
      { status: failedStatus },
    );
  }
}

export async function importPersonalFiles(
  store: CatalogStore,
  params: {
    completed_courses?: SpreadsheetFileLike | null;
    curriculum_plan?: SpreadsheetFileLike | null;
    graduation_requirements?: SpreadsheetFileLike | null;
  },
): Promise<ImportStatusData> {
  await store.ensureInitialized();
  const files: Record<string, SpreadsheetFileLike> = {};
  const comp = validateUploadFile(params.completed_courses);
  if (comp) files.completed_courses = comp;
  const cur = validateUploadFile(params.curriculum_plan);
  if (cur) files.curriculum_plan = cur;
  const grad = validateUploadFile(params.graduation_requirements);
  if (grad) files.graduation_requirements = grad;

  if (Object.keys(files).length === 0) {
    throw new ApiError("请至少上传一种个人/专业数据", 400, "VALIDATION_ERROR");
  }

  // Transactional working copy; persistent overrides/adjustments/committed remain 100% preserved!
  const workingPersonal = cloneState(store.getPersonalState());
  const workingOverlay = cloneState(store.getPublicOverlay());
  let overwritten = 0;

  if (files.completed_courses) {
    overwritten += workingPersonal.completed_courses.length;
    workingPersonal.completed_courses = [];
    workingPersonal.next_ids.completed_courses = 1;
    workingPersonal.import_issues = workingPersonal.import_issues.filter(
      (i) => i.file_key !== "completed_courses",
    );
  }
  if (files.curriculum_plan) {
    overwritten += workingPersonal.curriculum_plan.length;
    workingPersonal.curriculum_plan = [];
    workingPersonal.next_ids.curriculum_plan = 1;
    workingPersonal.import_issues = workingPersonal.import_issues.filter(
      (i) => i.file_key !== "curriculum_plan",
    );
  }
  if (files.graduation_requirements) {
    overwritten += workingPersonal.graduation_requirements.length;
    workingPersonal.graduation_requirements = [];
    workingPersonal.next_ids.graduation_requirements = 1;
    workingPersonal.import_issues = workingPersonal.import_issues.filter(
      (i) => i.file_key !== "graduation_requirements",
    );
  }

  const effectiveTerm = workingPersonal.current_term || store.getSnapshot().current_term;
  const rules = getEffectiveCategoryRules(store.getBaseCatalog());
  const importer = new WorkingImporter(workingPersonal, workingOverlay, effectiveTerm, rules);

  try {
    for (const [fk, f] of Object.entries(files)) {
      await importer.importFile(fk, f);
    }
    const effectiveOfferings = getEffectiveOfferings(store.getBaseCatalog(), workingOverlay);
    importer.postImportChecks(effectiveOfferings);
    const effectiveCourses = buildEffectiveCourses(
      store.getBaseCatalog(),
      workingOverlay,
      workingPersonal,
      effectiveOfferings,
      rules,
    );
    const { report, counts } = generateImportReport({
      dbPath: store.getSnapshot().db_path,
      currentTerm: effectiveTerm,
      courses: effectiveCourses,
      offerings: effectiveOfferings,
      personal: workingPersonal,
      rawFiles: importer.rawFiles,
      rawRowsCount: importer.rawRowsCount,
    });
    const terms = sortedTermsFromOfferings(effectiveOfferings);
    workingPersonal.import_report = report;

    const rebuildRes = await store.savePersonalAndRebuild(workingPersonal);
    const status: ImportStatusData = {
      ok: true,
      import_type: "个人/专业数据更新",
      term: "",
      imported_at: new Date().toISOString(),
      file_count: Object.keys(files).length,
      files: Object.fromEntries(Object.entries(files).map(([k, f]) => [k, f.name])),
      backup_path: "browser-transactional-rollback",
      report_path: "indexeddb://shike_web_v1/import_report",
      report,
      overwritten_records: overwritten,
      terms,
      rebuild_ms: rebuildRes.rebuild_ms,
      counts,
    };
    workingPersonal.import_status = status;
    await store.getStorage().savePersonalState(workingPersonal);
    return status;
  } catch (err) {
    const failedStatus = await persistFailureStatus(store, err);
    if (err instanceof ApiError) {
      throw new ApiError(err.message, err.status, err.code, { status: failedStatus });
    }
    throw new ApiError(
      err instanceof Error ? err.message : "个人/专业数据导入失败",
      500,
      "IMPORT_ERROR",
      { status: failedStatus },
    );
  }
}

export async function deletePublicTermData(
  store: CatalogStore,
  payload: DeletePublicTermRequest,
): Promise<ImportStatusData> {
  await store.ensureInitialized();
  const cleanTerm = cleanText(payload.term);
  if (!cleanTerm) {
    throw new ApiError("删除公共学期数据必须指定学期", 400, "VALIDATION_ERROR");
  }
  const allowed = new Set(Object.values(PUBLIC_KEYS));
  const selected = (payload.sources ?? []).filter((s) =>
    allowed.has(s as "pre_schedule" | "general_education"),
  );
  if (selected.length === 0) {
    throw new ApiError("请至少选择预排课表或通识课程库", 400, "VALIDATION_ERROR");
  }

  const workingPersonal = cloneState(store.getPersonalState());
  const workingOverlay = cloneState(store.getPublicOverlay());
  const beforeOfferings = getEffectiveOfferings(store.getBaseCatalog(), workingOverlay);

  let overwritten = 0;
  for (const src of selected) {
    overwritten += beforeOfferings.filter((o) => o.term === cleanTerm && o.source === src).length;
    workingOverlay.user_offerings = workingOverlay.user_offerings.filter(
      (o) => !(o.term === cleanTerm && o.source === src),
    );
    upsertDeletedTermSource(workingOverlay, cleanTerm, src);
  }

  const afterOfferings = getEffectiveOfferings(store.getBaseCatalog(), workingOverlay);
  const terms = sortedTermsFromOfferings(afterOfferings);
  let curTerm = workingPersonal.current_term || store.getSnapshot().current_term;
  if (curTerm === cleanTerm && !terms.includes(cleanTerm)) {
    curTerm = terms[0] ?? DEFAULT_TERM;
    workingPersonal.current_term = curTerm;
  }

  const rules = getEffectiveCategoryRules(store.getBaseCatalog());
  const effectiveCourses = buildEffectiveCourses(
    store.getBaseCatalog(),
    workingOverlay,
    workingPersonal,
    afterOfferings,
    rules,
  );
  const { report, counts } = generateImportReport({
    dbPath: store.getSnapshot().db_path,
    currentTerm: curTerm,
    courses: effectiveCourses,
    offerings: afterOfferings,
    personal: workingPersonal,
    rawFiles: [],
    rawRowsCount: 0,
  });
  workingPersonal.import_report = report;

  const rebuildRes = await store.saveOverlayAndRebuild(workingOverlay, workingPersonal);
  const status: ImportStatusData = {
    ok: true,
    import_type: "公共学期数据删除",
    term: cleanTerm,
    deleted_sources: selected,
    imported_at: new Date().toISOString(),
    file_count: 0,
    files: {},
    backup_path: "browser-transactional-rollback",
    report_path: "indexeddb://shike_web_v1/import_report",
    report,
    overwritten_records: overwritten,
    terms,
    rebuild_ms: rebuildRes.rebuild_ms,
    counts,
  };
  workingPersonal.import_status = status;
  await store.getStorage().savePersonalState(workingPersonal);
  return status;
}
