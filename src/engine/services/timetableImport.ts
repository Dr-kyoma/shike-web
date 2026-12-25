import type { ImportedTimetableCourse, TimetableImportResponse } from "@/api/types";
import {
  cleanText,
  extractLocationsFromTimeLocation,
  extractTimeOnlyFromTimeLocation,
  selectionKey,
  tableFromRows,
} from "../domain";
import { ApiError } from "./apiError";
import {
  type CatalogRow,
  type CatalogSnapshot,
  catalogRowToResponseDict,
} from "./catalogModels";
import { lookupCommittedTerms } from "./committedCache";
import {
  type SpreadsheetFileLike,
  getFileExtension,
  readSpreadsheetFile,
} from "./excelReader";

const CODE_PATTERNS = [
  /\[(\d{6,})\]/,
  /(?:原课程代码|原代码|课程代码|代码)[:：]?\s*(\d{6,})/i,
  /\b(\d{8,13})\b/,
] as const;

const BRACKET_NAME_RE = /\[\d{6,}\]\s*([^\s,，;；]+)/;
const STRIP_BRACKET_RE = /^\s*\[\d{6,}\]\s*/;
const IMPORT_NAME_BRACKET_RE = /\[[^\]]+\]/g;
const WS_RE = /\s+/g;

interface ExtractedImportCourse {
  course_code: string;
  course_name: string;
  teacher: string;
  admin_class: string;
  time_raw: string;
  location: string;
  source: string;
  sheet_name: string;
  row_index: number;
  raw_text: string;
}

function normalizeImportName(value: unknown): string {
  return cleanText(value)
    .replace(IMPORT_NAME_BRACKET_RE, "")
    .replace(WS_RE, "")
    .trim();
}

function rowLookup(
  row: Record<string, string | number>,
  keywords: readonly string[],
  exclude: readonly string[] = [],
): string {
  for (const [key, value] of Object.entries(row)) {
    if (key === "_raw_row_index") continue;
    const keyText = cleanText(key);
    if (exclude.length > 0 && exclude.some((ex) => keyText.includes(ex))) continue;
    if (keywords.some((kw) => keyText.includes(kw))) {
      const val = cleanText(value);
      if (val) return val;
    }
  }
  return "";
}

function extractCode(text: string): string {
  for (const pat of CODE_PATTERNS) {
    const m = pat.exec(text);
    if (m) return m[1];
  }
  return "";
}

function extractImportCourse(
  row: Record<string, string | number>,
  sheetName: string,
  rowIndex: number,
): ExtractedImportCourse {
  const values: string[] = [];
  for (const [k, v] of Object.entries(row)) {
    if (k === "_raw_row_index") continue;
    const c = cleanText(v);
    if (c) values.push(c);
  }
  const joined = values.join(" ");
  const code = extractCode(joined);
  let name = rowLookup(row, ["课程名称", "课程名", "课程"]);
  if (!name) {
    const bm = BRACKET_NAME_RE.exec(joined);
    if (bm) name = bm[1];
  }
  name = name.replace(STRIP_BRACKET_RE, "").trim();

  const timeLoc = rowLookup(row, ["上课时间地点", "时间地点"]);
  const timeRaw = timeLoc
    ? extractTimeOnlyFromTimeLocation(timeLoc)
    : rowLookup(row, ["上课时间", "时间", "周次", "节次", "星期"], ["地点"]);
  let location = rowLookup(row, ["上课地点", "地点", "教室"], ["时间地点", "容量", "人数", "数量"]);
  if (!location && timeLoc) {
    location = extractLocationsFromTimeLocation(timeLoc);
  }
  if (!location) {
    location = rowLookup(row, ["校区", "学区"]);
  }

  return {
    course_code: code,
    course_name: name,
    teacher: rowLookup(row, ["任课教师", "教师", "任课"], ["部门", "学院", "单位", "工号"]),
    admin_class: rowLookup(row, ["合班信息", "行政班", "班级构成", "班级"]),
    time_raw: timeRaw,
    location,
    source: "timetable_import",
    sheet_name: sheetName,
    row_index: rowIndex,
    raw_text: joined,
  };
}

function scoreMatch(
  imported: ExtractedImportCourse,
  cand: CatalogRow,
  currentTerm: string,
): number {
  let score = 0;
  const code = imported.course_code;
  const name = normalizeImportName(imported.course_name);
  const candName = normalizeImportName(cand.course_name);
  if (code && code === cand.course_code) score += 100;
  if (name && candName) {
    if (name === candName) score += 80;
    else if (name.includes(candName) || candName.includes(name)) score += 35;
  }

  const pairs: readonly [string, string, number][] = [
    [imported.teacher, cand.teacher, 12],
    [imported.time_raw, cand.time_raw, 10],
    [imported.location, cand.location, 8],
    [imported.admin_class, cand.admin_class, 6],
  ];
  for (const [left, candVal, weight] of pairs) {
    if (
      left &&
      candVal &&
      (left === candVal || left.includes(candVal) || candVal.includes(left))
    ) {
      score += weight;
    }
  }
  if (score > 0 && currentTerm && cand.offering_term === currentTerm) {
    score += 5;
  }
  return score;
}

export async function importTimetableFromFile(
  snapshot: CatalogSnapshot,
  file: SpreadsheetFileLike,
): Promise<TimetableImportResponse["data"]> {
  if (!file || !file.name) {
    throw new ApiError("请先选择课表文件", 400, "VALIDATION_ERROR");
  }
  const suffix = getFileExtension(file.name);
  if (![".xlsx", ".xls", ".csv"].includes(suffix)) {
    throw new ApiError("仅支持 .xlsx、.xls、.csv 课表文件", 400, "VALIDATION_ERROR");
  }

  let sheets: Record<string, string[][]>;
  try {
    sheets = await readSpreadsheetFile(file);
  } catch (err) {
    throw new ApiError(
      err instanceof Error ? err.message : "读取课表文件失败",
      400,
      "VALIDATION_ERROR",
    );
  }

  const importedRows: ExtractedImportCourse[] = [];
  for (const [sheetName, rawRows] of Object.entries(sheets)) {
    if (rawRows.length === 0) continue;
    const [, records] = tableFromRows(rawRows);
    for (const rec of records) {
      const hasAny = Object.entries(rec).some(
        ([k, v]) => k !== "_raw_row_index" && Boolean(cleanText(v)),
      );
      if (!hasAny) continue;
      const item = extractImportCourse(rec, sheetName, rec._raw_row_index);
      if (item.course_code || item.course_name) {
        importedRows.push(item);
      }
    }
  }

  const currentTerm = snapshot.current_term;
  const courses: ImportedTimetableCourse[] = [];
  const unmatched: ExtractedImportCourse[] = [];
  const seen = new Set<string>();

  for (const imported of importedRows) {
    let bestScore = 0;
    let bestCand: CatalogRow | null = null;
    for (let i = 0; i < snapshot.rows.length; i += 1) {
      const cand = snapshot.rows[i];
      const sc = scoreMatch(imported, cand, currentTerm);
      if (sc > bestScore) {
        bestScore = sc;
        bestCand = cand;
      }
    }

    let matched: ImportedTimetableCourse;
    if (bestCand !== null) {
      const [isComm, commTerms] = lookupCommittedTerms(
        snapshot,
        bestCand.course_code,
        bestCand.course_name,
      );
      const baseRow = catalogRowToResponseDict(bestCand, null, isComm, commTerms);
      if (imported.teacher && !cleanText(baseRow.teacher)) baseRow.teacher = imported.teacher;
      if (imported.admin_class && !cleanText(baseRow.admin_class)) {
        baseRow.admin_class = imported.admin_class;
      }
      if (imported.time_raw && !cleanText(baseRow.time_raw)) baseRow.time_raw = imported.time_raw;
      if (imported.location && !cleanText(baseRow.location)) baseRow.location = imported.location;
      matched = {
        ...baseRow,
        import_status: "matched",
      };
    } else {
      const [isComm, commTerms] = lookupCommittedTerms(
        snapshot,
        imported.course_code,
        imported.course_name,
      );
      matched = {
        course_code: imported.course_code,
        course_name: imported.course_name,
        credits: null,
        category_norm: "",
        category_raw: "",
        curriculum_category_norm: "",
        all_categories: [],
        exam_type: "",
        term: "",
        curriculum_term: "",
        offering_term: "",
        completed_term: "",
        source: "timetable_import",
        is_completed: 0,
        has_failed: 0,
        is_in_curriculum: 0,
        is_required: 0,
        is_offered_this_term: 0,
        is_online: 0,
        has_time_info: 0,
        teacher: imported.teacher,
        class_name: "",
        admin_class: imported.admin_class,
        time_raw: imported.time_raw,
        location: imported.location,
        offering_id: null,
        key: selectionKey(imported),
        slots: [],
        conflict: null,
        is_committed_active: isComm,
        committed_terms: commTerms,
        import_status: "unmatched",
      };
      unmatched.push(imported);
    }

    const key = selectionKey(matched);
    if (seen.has(key)) continue;
    seen.add(key);
    courses.push(matched);
  }

  return {
    rows_read: importedRows.length,
    courses,
    unmatched,
    saved_path: `browser://memory/${file.name}`,
  };
}
