import type { CoursePlan, SelectedCourseItem } from "@/api/types";
import { computeUniqueCredits, courseCategory, csvEscape, formatCredits } from "./course";
import { copyText, downloadJsonFile, downloadTextFile } from "./export";

export async function copyPlanSummary(plan: CoursePlan): Promise<boolean> {
  const rows = plan.selectedCourses;
  if (rows.length === 0) return false;
  const totalCredits = computeUniqueCredits(rows);
  const lines = [
    `【${plan.name}】备选课程清单（${rows.length} 门，共 ${formatCredits(totalCredits)} 学分）：`,
    ...rows.map(
      (r, i) =>
        `${i + 1}. [${r.course_code || "无代码"}] ${r.course_name} (${formatCredits(r.credits)}学分) · ${r.teacher || "待定"} · ${r.time_raw || "无固定时间"}`,
    ),
  ];
  return copyText(lines.join("\n"));
}

export function exportPlanCsv(plan: CoursePlan, timetableKeySet: Set<string>): number {
  const rows = plan.selectedCourses;
  if (rows.length === 0) return 0;
  const headers = [
    "课程代码",
    "课程名称",
    "学分",
    "板块",
    "教师",
    "时间",
    "地点",
    "正式选定",
    "已入课表",
  ];
  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(
      [
        csvEscape(r.course_code),
        csvEscape(r.course_name),
        csvEscape(formatCredits(r.credits)),
        csvEscape(r.category || courseCategory(r)),
        csvEscape(r.teacher),
        csvEscape(r.time_raw),
        csvEscape(r.location),
        r.actual_selected === 1 ? "是" : "否",
        timetableKeySet.has(r.key) ? "是" : "否",
      ].join(","),
    );
  }
  downloadTextFile(`${plan.name}_备选清单.csv`, lines.join("\n"), "text/csv;charset=utf-8");
  return rows.length;
}

export function exportPlansBackupJson(
  plans: CoursePlan[],
  activePlan: CoursePlan,
  selectedWeek: number,
): void {
  downloadJsonFile("course_planner_backup.json", {
    app: "course_planner",
    type: "selected_courses_backup",
    version: 2,
    exported_at: new Date().toISOString(),
    active_plan_id: activePlan.id,
    plans,
    // v1-compatible mirrors for active plan
    credit_limit: activePlan.creditLimit,
    selected_week: selectedWeek,
    selected_courses: activePlan.selectedCourses,
    timetable_courses: activePlan.timetableCourses,
  });
}

export function findDuplicateCourseCodes(courses: SelectedCourseItem[]): Set<string> {
  const counts = new Map<string, number>();
  for (const c of courses) {
    if (!c.course_code) continue;
    counts.set(c.course_code, (counts.get(c.course_code) || 0) + 1);
  }
  const dups = new Set<string>();
  for (const [code, count] of counts.entries()) {
    if (count > 1) dups.add(code);
  }
  return dups;
}
