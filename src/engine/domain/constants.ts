import type { PeriodTimeInfo } from "@/api/types";

export const DEFAULT_TERM = "2026-2027学年第一学期";
export const DEFAULT_TERM_CODE = "271";
export const TOTAL_WEEKS = 16;
export const MAX_PERIODS = 12;
export const CATALOG_SCHEMA_VERSION = 4;

export const PERIOD_TIMES: readonly PeriodTimeInfo[] = [
  { period: 1, time: "08:00-08:45" },
  { period: 2, time: "08:50-09:35" },
  { period: 3, time: "09:55-10:40" },
  { period: 4, time: "10:45-11:30" },
  { period: 5, time: "11:35-12:20" },
  { period: 6, time: "14:00-14:45" },
  { period: 7, time: "14:50-15:35" },
  { period: 8, time: "15:40-16:25" },
  { period: 9, time: "16:30-17:15" },
  { period: 10, time: "18:40-19:25" },
  { period: 11, time: "19:30-20:15" },
  { period: 12, time: "20:20-21:05" },
] as const;

export const PERIOD_START_END: Readonly<Record<number, readonly [string, string]>> =
  Object.fromEntries(
    PERIOD_TIMES.map((item) => {
      const [start, end] = item.time.split("-", 2);
      return [item.period, [start, end] as const];
    }),
  );

export const WEEKDAY_NAMES: Readonly<Record<number, string>> = {
  1: "星期一",
  2: "星期二",
  3: "星期三",
  4: "星期四",
  5: "星期五",
  6: "星期六",
  7: "星期日",
};

export const CATEGORY_MAPPINGS: readonly (readonly [string, string, string])[] = [
  ["专业方向", "专业方向选修课", "初始化关键词"],
  ["学科开放", "学科开放选修课", "初始化关键词"],
  ["公共外语", "公共外语选修课", "初始化关键词"],
  ["美育", "美育选修课", "初始化关键词"],
  ["科学、技术与方法", "科学、技术与方法选修课", "初始化关键词"],
  ["历史、政治与社会", "历史、政治与社会选修课", "初始化关键词"],
  ["哲学、思维与语言", "哲学、思维与语言选修课", "初始化关键词"],
] as const;

export const COURSE_FIELD_ALIASES = ["课程", "课程/环节", "课程名称", "课程名"] as const;
export const CREDIT_FIELD_ALIASES = ["学分", "获得学分", "新学分"] as const;
export const CATEGORY_FIELD_ALIASES = ["类别", "课程类别", "课程地位", "模块"] as const;
export const TERM_FIELD_ALIASES = ["学年学期", "学期"] as const;
export const TIME_FIELD_ALIASES = ["上课时间", "时间", "周次节次", "星期节次"] as const;

export const ONLINE_KEYWORDS = ["网课", "网络课程", "尔雅", "MOOC", "线上", "在线"] as const;

export const FILE_KEYS = {
  completed_courses: "completed_courses",
  curriculum_plan: "curriculum_plan",
  graduation_requirements: "graduation_requirements",
  pre_schedule: "pre_schedule",
  general_education: "general_education",
} as const;

export const PUBLIC_KEYS = {
  pre_schedule: "pre_schedule",
  general_education: "general_education",
} as const;

export const PERSONAL_TABLES = {
  completed_courses: "completed_courses",
  curriculum_plan: "curriculum_plan",
  graduation_requirements: "graduation_requirements",
} as const;
