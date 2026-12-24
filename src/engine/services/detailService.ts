import type {
  CourseDetailData,
  CourseDetailOffering,
  CourseDetailSummary,
} from "@/api/types";
import { cleanText, intOrNone, mapCategory, toFloat } from "../domain";
import type { CatalogStore } from "./catalogStore";
import { compareTerms, findMatchingCommittedCourses } from "./committedCache";

const DIGIT_CODE_RE = /\d{6,}/g;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function cmpStr(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function getCourseDetail(
  store: CatalogStore,
  courseCode: string,
): [CourseDetailData, number] {
  const t0 = performance.now();
  const code = cleanText(courseCode);
  const empty: CourseDetailData = {
    summary: null,
    courses: [],
    completed_courses: [],
    curriculum_plan: [],
    offerings: [],
    offering_times: [],
    import_issues: [],
    committed_courses: [],
  };
  const snapshot = store.getSnapshot();
  if (!code || !snapshot.catalog_ready) {
    return [empty, round2(performance.now() - t0)];
  }

  const currentTerm = snapshot.current_term;
  const nameSet = new Set<string>();
  const addName = (v: string): void => {
    const t = cleanText(v);
    if (t) nameSet.add(t);
  };

  for (const c of snapshot.courses) {
    if (c.course_code === code) addName(c.course_name);
  }
  for (const c of snapshot.completed_courses) {
    if (c.course_code === code) addName(c.course_name);
  }
  for (const c of snapshot.curriculum_plan) {
    if (c.course_code === code) addName(c.course_name);
  }
  for (const o of snapshot.offerings) {
    if (o.course_code === code) addName(o.course_name);
  }
  const names = Array.from(nameSet).sort();

  const matchesCourse = (cCode: string, cName: string): boolean =>
    cCode === code || (nameSet.size > 0 && nameSet.has(cleanText(cName)));

  // Exam types map from curriculum_plan
  const examByCode = new Map<string, Set<string>>();
  const examByName = new Map<string, Set<string>>();
  for (const cp of snapshot.curriculum_plan) {
    const et = cleanText(cp.exam_type);
    if (!et) continue;
    if (cp.course_code) {
      let s = examByCode.get(cp.course_code);
      if (!s) {
        s = new Set<string>();
        examByCode.set(cp.course_code, s);
      }
      s.add(et);
    }
    if (cp.course_name) {
      let s = examByName.get(cp.course_name);
      if (!s) {
        s = new Set<string>();
        examByName.set(cp.course_name, s);
      }
      s.add(et);
    }
  }

  const courses: CourseDetailData["courses"] = [];
  for (const c of snapshot.courses) {
    if (!matchesCourse(c.course_code, c.course_name)) continue;
    const exams = new Set<string>();
    for (const et of examByCode.get(c.course_code) ?? []) exams.add(et);
    for (const et of examByName.get(c.course_name) ?? []) exams.add(et);
    courses.push({
      course_code: c.course_code,
      course_name: c.course_name,
      credits: c.credits,
      category_norm: c.category_norm,
      category_raw: c.category_raw,
      exam_type: exams.size > 0 ? Array.from(exams).join(",") : c.exam_type ?? null,
      note: c.note ?? null,
    });
  }

  const completed: CourseDetailData["completed_courses"] = snapshot.completed_courses
    .filter((c) => matchesCourse(c.course_code, c.course_name))
    .sort((a, b) => cmpStr(a.term, b.term) || a.id - b.id)
    .map((res) => ({
      id: res.id,
      term: res.term,
      course_code: res.course_code,
      course_name: res.course_name,
      credits: res.credits,
      earned_credits: res.earned_credits,
      effective_credits: res.effective_credits,
      score: res.score,
      category_raw: res.category_raw,
      is_failed: res.is_failed,
      status: res.status,
      has_manual_override: res.has_manual_override,
    }));

  const curriculum: CourseDetailData["curriculum_plan"] = snapshot.curriculum_plan
    .filter((cp) => matchesCourse(cp.course_code, cp.course_name))
    .sort((a, b) => cmpStr(a.term, b.term))
    .map((cp) => ({
      term: cp.term,
      credits: cp.credits,
      category_raw: cp.category_raw,
      course_status: cp.course_status,
      is_required: cp.is_required,
      exam_type: cp.exam_type,
      hours_total: cp.hours_total,
      hours_weekly: cp.hours_weekly,
    }));

  const rawOfferings = snapshot.offerings
    .filter((o) => matchesCourse(o.course_code, o.course_name))
    .sort(
      (a, b) =>
        cmpStr(a.term, b.term) ||
        cmpStr(a.source, b.source) ||
        cmpStr(a.teacher, b.teacher) ||
        a.id - b.id,
    );

  const offerings: CourseDetailOffering[] = [];
  const offeringTimes: CourseDetailData["offering_times"] = [];

  for (const r of rawOfferings) {
    const oid = r.id;
    const crow = snapshot.by_offering_id.get(oid);
    const termStr = cleanText(r.term);
    offerings.push({
      offering_id: oid,
      key: `offering:${oid}`,
      course_code: cleanText(r.course_code),
      course_name: cleanText(r.course_name),
      term: termStr,
      credits: toFloat(r.credits, null),
      category_raw: crow ? crow.category_raw : cleanText(r.category_raw),
      category_norm: crow
        ? crow.category_norm
        : mapCategory(cleanText(r.category_raw), snapshot.category_rules),
      curriculum_category_norm: crow ? crow.curriculum_category_norm : "",
      all_categories: crow ? [...crow.all_categories] : [],
      teacher: cleanText(r.teacher),
      class_name: cleanText(r.class_name),
      admin_class: crow ? crow.admin_class : cleanText(r.admin_class || r.class_name),
      time_raw: cleanText(r.time_raw),
      location: cleanText(r.location),
      source: cleanText(r.source),
      is_online: r.is_online ? 1 : 0,
      has_time_info: crow ? crow.has_time_info : 0,
      is_current_term: termStr === currentTerm ? 1 : 0,
      slots: crow ? crow.compact_slots : [],
    });

    const sortedTimes = [...(r.times ?? [])].sort((a, b) => {
      const wd = (a.weekday ?? 99) - (b.weekday ?? 99);
      if (wd !== 0) return wd;
      return (a.start_period ?? 99) - (b.start_period ?? 99);
    });
    for (const t of sortedTimes) {
      offeringTimes.push({
        offering_id: oid,
        weekday: t.weekday,
        start_period: t.start_period,
        end_period: t.end_period,
        periods_json: JSON.stringify(t.periods ?? []),
        week_start: t.week_start,
        week_end: t.week_end,
        weeks_json: JSON.stringify(t.weeks ?? []),
        week_type: t.week_type || "unknown",
        time_raw: t.time_raw || "",
        parse_status: t.parse_status || "",
        note: t.note || "",
      });
    }
  }

  // Filter import_issues mentioning course_code
  const issuesSeen = new Set<string>();
  const importIssues: CourseDetailData["import_issues"] = [];
  for (const issue of store.getPersonalState().import_issues) {
    const codes = new Set<string>();
    if (issue.message) {
      for (const m of issue.message.matchAll(DIGIT_CODE_RE)) codes.add(m[0]);
    }
    if (issue.row_json) {
      for (const m of issue.row_json.matchAll(DIGIT_CODE_RE)) codes.add(m[0]);
    }
    if (!codes.has(code)) continue;
    const dedupe = `${issue.issue_type}\u0000${issue.message}\u0000${issue.sheet_name}\u0000${issue.row_index}\u0000${issue.file_key}`;
    if (issuesSeen.has(dedupe)) continue;
    issuesSeen.add(dedupe);
    importIssues.push({
      issue_type: issue.issue_type,
      message: issue.message,
      sheet_name: issue.sheet_name || null,
      row_index: issue.row_index,
      file_key: issue.file_key || null,
    });
  }
  importIssues.sort(
    (a, b) => cmpStr(a.issue_type || "", b.issue_type || "") || (a.row_index ?? 0) - (b.row_index ?? 0),
  );

  let summary: CourseDetailSummary | null = null;
  const cands = snapshot.by_course_code.get(code) ?? [];
  if (cands.length > 0) {
    const rep = cands.find((c) => c.offering_term === currentTerm) ?? cands[0];
    summary = {
      course_code: rep.course_code,
      course_name: rep.course_name,
      credits: rep.credits,
      category_norm: rep.category_norm,
      category_raw: rep.category_raw,
      exam_type: rep.exam_type,
      is_completed: rep.is_completed,
      has_failed: rep.has_failed,
      is_in_curriculum: rep.is_in_curriculum,
      is_required: rep.is_required,
      is_offered_this_term: rep.is_offered_this_term,
      is_online: rep.is_online,
      is_committed_active: 0,
      committed_terms: "",
    };
  } else if (courses.length > 0) {
    const c0 = courses[0];
    const hasPassed = completed.some((x) => !x.is_failed);
    const hasFailed = completed.some((x) => x.is_failed);
    summary = {
      course_code: cleanText(c0.course_code) || code,
      course_name: cleanText(c0.course_name),
      credits: toFloat(c0.credits, null),
      category_norm: cleanText(c0.category_norm),
      category_raw: cleanText(c0.category_raw),
      exam_type: cleanText(c0.exam_type),
      is_completed: hasPassed ? 1 : 0,
      has_failed: hasFailed && !hasPassed ? 1 : 0,
      is_in_curriculum: curriculum.length > 0 ? 1 : 0,
      is_required: curriculum.some((x) => intOrNone(x.is_required) === 1) ? 1 : 0,
      is_offered_this_term: offerings.some((o) => o.is_current_term === 1) ? 1 : 0,
      is_online: offerings.length > 0 && offerings.every((o) => o.is_online === 1) ? 1 : 0,
      is_committed_active: 0,
      committed_terms: "",
    };
  }

  const allNames = [...names];
  if (summary && summary.course_name && !allNames.includes(summary.course_name)) {
    allNames.push(summary.course_name);
  }
  const committedCourses = findMatchingCommittedCourses(snapshot, code, allNames);
  const isCommittedActive: 0 | 1 = committedCourses.length > 0 ? 1 : 0;
  const committedTerms = Array.from(
    new Set(committedCourses.map((c) => c.term).filter(Boolean)),
  )
    .sort(compareTerms)
    .join("、");
  if (summary !== null) {
    summary.is_committed_active = isCommittedActive;
    summary.committed_terms = committedTerms;
  }

  const data: CourseDetailData = {
    summary,
    courses,
    completed_courses: completed,
    curriculum_plan: curriculum,
    offerings,
    offering_times: offeringTimes,
    import_issues: importIssues,
    committed_courses: committedCourses,
  };
  return [data, round2(performance.now() - t0)];
}
