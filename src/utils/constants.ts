export const STORAGE_KEYS = {
  // Legacy v1 keys (read & synced for 100% lossless migration & backward compatibility)
  SELECTED: "course_planner_selected_courses_v1",
  TIMETABLE: "course_planner_timetable_courses_v1",
  TIMETABLE_WEEK: "course_planner_timetable_week_v1",
  CREDIT_LIMIT: "course_planner_credit_limit_v1",
  HIDE_NOTICE: "course_planner_hide_notice_v1",
  WORKSPACE: "course_planner_workspace_v1",
  RESULT_VIEW: "course_planner_result_view_v1",
  SELECTED_SORT: "course_planner_selected_sort_v1",
  RECENT_SEARCHES: "course_planner_recent_searches_v1",
  RECENT_VIEWED: "course_planner_recent_viewed_courses_v1",
  SEARCH_DRAFT: "course_planner_search_draft_v1",
  THEME: "course_planner_theme_v1",

  // v2 multi-plan storage key
  PLANS_V2: "course_planner_plans_v2",

  // Web mobile timetable view mode ("day" | "grid")
  TIMETABLE_MOBILE_VIEW: "course_planner_timetable_mobile_view_v1",
} as const;

export const DEFAULT_CREDIT_LIMIT = 26;
export const TOTAL_WEEKS = 16;
export const MAX_RECENT_ITEMS = 8;
export const MAX_HISTORY_STEPS = 40;

export const WEEKDAYS: ReadonlyArray<readonly [number, string, string]> = [
  [1, "星期一", "周一"],
  [2, "星期二", "周二"],
  [3, "星期三", "周三"],
  [4, "星期四", "周四"],
  [5, "星期五", "周五"],
  [6, "星期六", "周六"],
  [7, "星期日", "周日"],
];

export const PERIOD_TIMES: ReadonlyArray<readonly [number, string, string, string]> = [
  [1, "08:00-08:45", "08:00", "08:45"],
  [2, "08:50-09:35", "08:50", "09:35"],
  [3, "09:55-10:40", "09:55", "10:40"],
  [4, "10:45-11:30", "10:45", "11:30"],
  [5, "11:35-12:20", "11:35", "12:20"],
  [6, "14:00-14:45", "14:00", "14:45"],
  [7, "14:50-15:35", "14:50", "15:35"],
  [8, "15:40-16:25", "15:40", "16:25"],
  [9, "16:30-17:15", "16:30", "17:15"],
  [10, "18:40-19:25", "18:40", "19:25"],
  [11, "19:30-20:15", "19:30", "20:15"],
  [12, "20:20-21:05", "20:20", "21:05"],
];
