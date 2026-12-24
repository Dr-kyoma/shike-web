import type { ImportTableCounts, PublicCatalogCourse, PublicCatalogOffering } from "@/api/types";
import type { ImportIssueStoreRow, PersonalStoreState } from "../storage";

export const ISSUE_TYPES = [
  "missing_course_code",
  "missing_credit",
  "missing_time",
  "time_parse_failed",
  "unmapped_category",
  "credit_conflict",
  "required_but_not_offered_this_term",
  "empty_sheet",
  "xls_convert_failed",
  "read_excel_failed",
  "read_sheet_failed",
  "missing_field",
] as const;

export interface RawFileRecord {
  file_key: string;
  file_name: string;
  file_type: string;
  status: string;
  note: string;
}

export interface ImportReportInput {
  dbPath: string;
  currentTerm: string;
  courses: readonly PublicCatalogCourse[];
  offerings: readonly PublicCatalogOffering[];
  personal: PersonalStoreState;
  rawFiles: readonly RawFileRecord[];
  rawRowsCount: number;
}

export interface GeneratedReportResult {
  report: string;
  counts: ImportTableCounts;
}

export function generateImportReport(input: ImportReportInput): GeneratedReportResult {
  const { dbPath, currentTerm, courses, offerings, personal, rawFiles, rawRowsCount } = input;
  const issues: readonly ImportIssueStoreRow[] = personal.import_issues;

  let offeringTimesCount = 0;
  let currentTermOfferings = 0;
  let currentTermOnline = 0;
  let currentTermOffline = 0;
  let onlineNoTime = 0;
  let offlineMissingTime = 0;
  let timeParseSuccess = 0;
  let timeParseFailed = 0;

  for (const off of offerings) {
    const isCurrent = off.term === currentTerm;
    const isOnline = off.is_online === 1;
    if (isCurrent) {
      currentTermOfferings += 1;
      if (isOnline) currentTermOnline += 1;
      else currentTermOffline += 1;
    }
    const times = off.times ?? [];
    offeringTimesCount += times.length;
    for (const t of times) {
      if (t.parse_status === "parsed") timeParseSuccess += 1;
      if (t.parse_status === "parse_failed") timeParseFailed += 1;
      if (isCurrent && isOnline && t.parse_status === "empty_online") onlineNoTime += 1;
      if (isCurrent && !isOnline && t.parse_status === "empty_missing") offlineMissingTime += 1;
    }
  }

  const issueCounts: Record<string, number> = {};
  for (const it of ISSUE_TYPES) issueCounts[it] = 0;
  for (const issue of issues) {
    issueCounts[issue.issue_type] = (issueCounts[issue.issue_type] ?? 0) + 1;
  }

  const counts: ImportTableCounts = {
    courses: courses.length,
    completed_courses: personal.completed_courses.length,
    curriculum_plan: personal.curriculum_plan.length,
    offerings: offerings.length,
    offering_times: offeringTimesCount,
    graduation_requirements: personal.graduation_requirements.length,
    import_issues: issues.length,
  };

  const lines: string[] = [
    "选课辅助器数据库导入报告",
    "=".repeat(60),
    `数据库存储：${dbPath}`,
    "",
    `当前学期：${currentTerm}`,
    "",
    "表数量：",
    `- raw_files: ${rawFiles.length}`,
    `- raw_rows: ${rawRowsCount}`,
    `- courses: ${counts.courses}`,
    `- completed_courses: ${counts.completed_courses}`,
    `- curriculum_plan: ${counts.curriculum_plan}`,
    `- offerings: ${counts.offerings}`,
    `- offering_times: ${counts.offering_times}`,
    `- graduation_requirements: ${counts.graduation_requirements}`,
    `- import_issues: ${counts.import_issues}`,
    "",
    "当前学期与时间质量统计：",
    `- 当前学期 offerings 数量: ${currentTermOfferings}`,
    `- 当前学期非网课 offerings 数量: ${currentTermOffline}`,
    `- 当前学期网课 offerings 数量: ${currentTermOnline}`,
    `- 非网课缺少时间数量: ${offlineMissingTime}`,
    `- 网课无时间数量: ${onlineNoTime}`,
    `- 时间解析成功数量: ${timeParseSuccess}`,
    `- 时间解析失败数量: ${timeParseFailed}`,
    `- 培养方案必修但当前学期未开课数量: ${issueCounts.required_but_not_offered_this_term ?? 0}`,
    "",
    "问题统计：",
  ];

  for (const it of ISSUE_TYPES) {
    lines.push(`- ${it}: ${issueCounts[it] ?? 0}`);
  }

  lines.push("", "导入文件：");
  for (const rf of rawFiles) {
    lines.push(
      `- ${rf.file_key} | ${rf.file_name} | ${rf.file_type} | ${rf.status} | ${rf.note || ""}`,
    );
  }

  lines.push("", "主要问题示例（前 80 条）：");
  const sampleIssues = issues.slice(0, 80);
  for (const issue of sampleIssues) {
    lines.push(
      `- [${issue.issue_type}] ${issue.file_key} / ${issue.sheet_name} / row ${issue.row_index ?? ""}: ${issue.message}`,
    );
  }

  return { report: lines.join("\n"), counts };
}
