import type {
  CoursePlan,
  CourseSelectionInput,
  SelectedCourseItem,
  ShikePersonalSnapshot,
  ShikeSnapshotClientState,
  ShikeSnapshotTermPlanBucket,
} from "@/api/types";
import { selectionKey } from "@/engine/domain/categories";
import { DEFAULT_TERM } from "@/engine/domain/constants";
import { cleanText, intOrNone, normalizeCode, toFloat, toNum } from "@/engine/domain/normalize";
import {
  type CommittedCourseStoreRow,
  type CompletedCourseStoreRow,
  type CompletedOverrideStoreRow,
  type CurriculumPlanStoreRow,
  type GraduationAdjustmentStoreRow,
  type GraduationRequirementStoreRow,
  type PersonalStoreState,
  createEmptyPersonalState,
} from "./types";

const DEFAULT_CREDIT_LIMIT = 30;

export interface BuildPersonalSnapshotOptions {
  clientState?: ShikeSnapshotClientState;
  sourceApp?: string;
  currentTerm?: string;
  exportedAt?: string;
}

export interface SnapshotValidationResult {
  valid: boolean;
  errors: string[];
  format: "personal_snapshot" | "legacy_v2_plans" | "legacy_v1_plans" | "unknown";
}

export type ParsedSnapshotOrBackup =
  | {
      mode: "personal_snapshot";
      current_term: string;
      source_app: string;
      exported_at: string;
      personal_state: PersonalStoreState;
      client_state: ShikeSnapshotClientState | null;
      counts: {
        completed_courses: number;
        completed_course_overrides: number;
        curriculum_plan: number;
        graduation_requirements: number;
        graduation_adjustments: number;
        committed_courses: number;
        plans: number;
      };
    }
  | {
      mode: "legacy_v2_plans";
      plans: CoursePlan[];
      activePlanId: string;
      termPlans?: Record<string, ShikeSnapshotTermPlanBucket>;
      activeTerm?: string;
      selectedWeek: number | null;
      theme: string | null;
      count: number;
    }
  | {
      mode: "legacy_v1_plans";
      selectedCourses: SelectedCourseItem[];
      timetableCourses: SelectedCourseItem[];
      creditLimit: number | null;
      selectedWeek: number | null;
      count: number;
    };

function normalizeSelectedItem(raw: CourseSelectionInput): SelectedCourseItem {
  const courseCode = cleanText(raw.course_code);
  const courseName = cleanText(raw.course_name);
  const offeringId = intOrNone(raw.offering_id);
  const manualId = cleanText(raw.manual_id);
  const teacher = cleanText(raw.teacher);
  const timeRaw = cleanText(raw.time_raw);
  const key =
    cleanText(raw.key) ||
    selectionKey({
      manual_id: manualId,
      offering_id: offeringId,
      course_code: courseCode,
      course_name: courseName,
      teacher,
      time_raw: timeRaw,
    });
  const catNorm = cleanText(raw.category_norm);
  const catRaw = cleanText(raw.category_raw);

  return {
    key,
    offering_id: offeringId,
    course_code: courseCode,
    course_name: courseName,
    credits: toFloat(raw.credits, null),
    category_norm: catNorm,
    category_raw: catRaw,
    category: cleanText(raw.category) || catNorm || catRaw || "未分类",
    exam_type: cleanText(raw.exam_type),
    term: cleanText(raw.term),
    curriculum_term: cleanText(raw.curriculum_term),
    offering_term: cleanText(raw.offering_term),
    completed_term: cleanText(raw.completed_term),
    source: cleanText(raw.source),
    is_completed: Number(raw.is_completed) === 1 ? 1 : 0,
    has_failed: Number(raw.has_failed) === 1 ? 1 : 0,
    is_in_curriculum: Number(raw.is_in_curriculum) === 1 ? 1 : 0,
    is_required: Number(raw.is_required) === 1 ? 1 : 0,
    is_offered_this_term: Number(raw.is_offered_this_term) === 1 ? 1 : 0,
    is_online: Number(raw.is_online) === 1 ? 1 : 0,
    has_time_info: Number(raw.has_time_info) === 1 ? 1 : 0,
    teacher,
    class_name: cleanText(raw.class_name),
    admin_class: cleanText(raw.admin_class),
    time_raw: timeRaw,
    location: cleanText(raw.location),
    actual_selected: Number(raw.actual_selected) === 1 ? 1 : 0,
    manual_course: Number(raw.manual_course) === 1 ? 1 : 0,
    manual_id: manualId,
    slots: Array.isArray(raw.slots) ? raw.slots : undefined,
  };
}

function normalizePlanList(rawPlans: unknown[], now: string): CoursePlan[] {
  return rawPlans
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
    .map((p, idx) => {
      const limit = Number(p.creditLimit);
      return {
        id: cleanText(p.id) || `plan_${idx + 1}`,
        name: cleanText(p.name) || `方案 ${idx + 1}`,
        creditLimit: Number.isFinite(limit) && limit > 0 ? limit : DEFAULT_CREDIT_LIMIT,
        selectedCourses: Array.isArray(p.selectedCourses)
          ? (p.selectedCourses as CourseSelectionInput[]).map(normalizeSelectedItem)
          : [],
        timetableCourses: Array.isArray(p.timetableCourses)
          ? (p.timetableCourses as CourseSelectionInput[]).map(normalizeSelectedItem)
          : [],
        createdAt: cleanText(p.createdAt) || now,
        updatedAt: now,
      };
    });
}

function parseClientState(raw: unknown, now: string): ShikeSnapshotClientState | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const plans = Array.isArray(obj.plans) ? normalizePlanList(obj.plans, now) : [];
  const rawActiveId = cleanText(obj.active_plan_id) || cleanText(obj.activePlanId);
  const activePlanId =
    rawActiveId && plans.some((p) => p.id === rawActiveId)
      ? rawActiveId
      : plans[0]?.id ?? "";

  let termPlans: Record<string, ShikeSnapshotTermPlanBucket> | undefined;
  const rawTermPlans = obj.term_plans ?? obj.termPlans;
  if (rawTermPlans && typeof rawTermPlans === "object" && !Array.isArray(rawTermPlans)) {
    const out: Record<string, ShikeSnapshotTermPlanBucket> = {};
    for (const [termKey, bucketVal] of Object.entries(rawTermPlans as Record<string, unknown>)) {
      if (!bucketVal || typeof bucketVal !== "object") continue;
      const b = bucketVal as Record<string, unknown>;
      if (!Array.isArray(b.plans) || b.plans.length === 0) continue;
      const bPlans = normalizePlanList(b.plans, now);
      if (!bPlans.length) continue;
      const bActive = cleanText(b.activePlanId) || cleanText(b.active_plan_id);
      out[termKey] = {
        plans: bPlans,
        activePlanId: bPlans.some((p) => p.id === bActive) ? bActive : bPlans[0].id,
      };
    }
    if (Object.keys(out).length > 0) {
      termPlans = out;
    }
  }

  const weekNum = intOrNone(obj.selected_week ?? obj.selectedWeek);
  const theme = cleanText(obj.theme) || undefined;
  const activeTerm = cleanText(obj.active_term ?? obj.activeTerm) || undefined;
  const version = intOrNone(obj.version) ?? 2;

  return {
    version,
    active_plan_id: activePlanId,
    plans,
    ...(weekNum !== null ? { selected_week: weekNum } : {}),
    ...(theme ? { theme } : {}),
    ...(activeTerm ? { active_term: activeTerm } : {}),
    ...(termPlans ? { term_plans: termPlans } : {}),
  };
}

function unwrapPayload(payload: unknown): unknown {
  let current = payload;
  if (typeof current === "string") {
    current = JSON.parse(current);
  }
  if (current && typeof current === "object" && !Array.isArray(current)) {
    const rec = current as Record<string, unknown>;
    if (
      rec.ok === true &&
      rec.data &&
      typeof rec.data === "object" &&
      (rec.data as Record<string, unknown>).format === "shike_personal_snapshot"
    ) {
      return rec.data;
    }
  }
  return current;
}

export function buildPersonalSnapshot(
  personal: PersonalStoreState,
  options: BuildPersonalSnapshotOptions = {},
): ShikePersonalSnapshot {
  const exportedAt = options.exportedAt ?? new Date().toISOString();
  const snapshot: ShikePersonalSnapshot = {
    format: "shike_personal_snapshot",
    schema_version: 1,
    exported_at: exportedAt,
    source_app: options.sourceApp ?? "shike-web",
    current_term: options.currentTerm ?? personal.current_term ?? DEFAULT_TERM,
    personal_tables: {
      completed_courses: personal.completed_courses.map((row) => ({
        id: row.id,
        term: row.term,
        course_code: row.course_code,
        course_name: row.course_name,
        credits: row.credits,
        earned_credits: row.earned_credits,
        score: row.score,
        category_raw: row.category_raw,
        is_manual: Boolean(row.is_manual),
      })),
      completed_course_overrides: personal.completed_course_overrides.map((row) => ({
        term: row.term,
        course_code: row.course_code,
        course_name: row.course_name,
        is_failed: row.is_failed,
        score_override: row.score_override,
        credits_override: row.credits_override,
        earned_credits_override: row.earned_credits_override,
        category_raw_override: row.category_raw_override,
        updated_at: row.updated_at,
      })),
      curriculum_plan: personal.curriculum_plan.map((row) => ({
        term: row.term,
        course_code: row.course_code,
        course_name: row.course_name,
        credits: row.credits,
        category_raw: row.category_raw,
        course_status: row.course_status,
        is_required: row.is_required ? 1 : 0,
        exam_type: row.exam_type,
        hours_total: row.hours_total,
        hours_weekly: row.hours_weekly,
      })),
      graduation_requirements: personal.graduation_requirements.map((row) => ({
        requirement_name: row.requirement_name,
        required_credits: row.required_credits,
      })),
      graduation_adjustments: personal.graduation_adjustments.map((row) => ({
        requirement_name: row.requirement_name,
        category_norm: row.category_norm,
        required_credits_override: row.required_credits_override,
        completed_credits_delta: row.completed_credits_delta,
        is_custom: row.is_custom ? 1 : 0,
        is_deleted: row.is_deleted ? 1 : 0,
        updated_at: row.updated_at,
      })),
      committed_courses: personal.committed_courses.map((row) => ({
        term: row.term,
        course_key: row.course_key,
        offering_id: row.offering_id,
        course_code: row.course_code,
        course_name: row.course_name,
        credits: row.credits,
        category_raw: row.category_raw,
        category_norm: row.category_norm,
        teacher: row.teacher,
        class_name: row.class_name,
        time_raw: row.time_raw,
        location: row.location,
        source: row.source,
        is_online: row.is_online ? 1 : 0,
        is_required: row.is_required ? 1 : 0,
        created_at: row.created_at,
        updated_at: row.updated_at,
      })),
    },
  };
  if (options.clientState) {
    snapshot.client_state = options.clientState;
  }
  return snapshot;
}

export function validatePersonalSnapshot(payload: unknown): SnapshotValidationResult {
  let raw: unknown;
  try {
    raw = unwrapPayload(payload);
  } catch {
    return { valid: false, errors: ["JSON 解析失败，文件格式无效"], format: "unknown" };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { valid: false, errors: ["备份文件内容必须是 JSON 对象"], format: "unknown" };
  }
  const data = raw as Record<string, unknown>;

  if (data.format === "shike_personal_snapshot") {
    const errors: string[] = [];
    const schemaVer = Number(data.schema_version);
    if (!Number.isFinite(schemaVer) || schemaVer < 1) {
      errors.push("缺少有效的 schema_version");
    }
    const tables = data.personal_tables;
    if (!tables || typeof tables !== "object" || Array.isArray(tables)) {
      errors.push("缺少 personal_tables 对象");
    } else {
      const t = tables as Record<string, unknown>;
      for (const key of [
        "completed_courses",
        "completed_course_overrides",
        "curriculum_plan",
        "graduation_requirements",
        "graduation_adjustments",
        "committed_courses",
      ]) {
        if (t[key] !== undefined && !Array.isArray(t[key])) {
          errors.push(`personal_tables.${key} 必须是数组`);
        }
      }
    }
    return { valid: errors.length === 0, errors, format: "personal_snapshot" };
  }

  if (
    (data.version === 2 || data.version === 3) &&
    (Array.isArray(data.plans) || (data.term_plans && typeof data.term_plans === "object"))
  ) {
    const hasPlans = Array.isArray(data.plans) && data.plans.length > 0;
    const hasTermPlans =
      data.term_plans &&
      typeof data.term_plans === "object" &&
      Object.keys(data.term_plans as Record<string, unknown>).length > 0;
    if (!hasPlans && !hasTermPlans) {
      return { valid: false, errors: ["方案备份中不包含任何方案数据"], format: "legacy_v2_plans" };
    }
    return { valid: true, errors: [], format: "legacy_v2_plans" };
  }

  if (Array.isArray(data.selected_courses) || Array.isArray(data.timetable_courses)) {
    return { valid: true, errors: [], format: "legacy_v1_plans" };
  }

  return {
    valid: false,
    errors: ["无法识别的快照或备份格式（需要 shike_personal_snapshot 或 v1/v2 选课方案备份）"],
    format: "unknown",
  };
}

export function parsePersonalSnapshotOrLegacyBackup(payload: unknown): ParsedSnapshotOrBackup {
  const validation = validatePersonalSnapshot(payload);
  if (!validation.valid) {
    throw new Error(validation.errors[0] || "快照文件格式无效");
  }
  const data = unwrapPayload(payload) as Record<string, unknown>;
  const now = new Date().toISOString();

  if (validation.format === "personal_snapshot") {
    const tables = (data.personal_tables ?? {}) as Record<string, unknown[]>;
    const currentTerm = cleanText(data.current_term) || DEFAULT_TERM;

    const completed: CompletedCourseStoreRow[] = (tables.completed_courses ?? []).map(
      (rawRow, idx) => {
        const r = (rawRow ?? {}) as Record<string, unknown>;
        return {
          id: intOrNone(r.id) ?? idx + 1,
          term: cleanText(r.term),
          course_code: normalizeCode(r.course_code) || cleanText(r.course_code),
          course_name: cleanText(r.course_name),
          credits: toFloat(r.credits, null),
          earned_credits: toFloat(r.earned_credits, null),
          score: cleanText(r.score),
          category_raw: cleanText(r.category_raw),
          is_manual: Boolean(r.is_manual),
        };
      },
    );

    const overrides: CompletedOverrideStoreRow[] = (tables.completed_course_overrides ?? []).map(
      (rawRow, idx) => {
        const r = (rawRow ?? {}) as Record<string, unknown>;
        const isFailedRaw = r.is_failed;
        const isFailed =
          isFailedRaw === null || isFailedRaw === undefined
            ? null
            : typeof isFailedRaw === "boolean"
              ? isFailedRaw
              : Number(isFailedRaw) !== 0;
        return {
          id: idx + 1,
          term: cleanText(r.term),
          course_code: normalizeCode(r.course_code) || cleanText(r.course_code),
          course_name: cleanText(r.course_name),
          is_failed: isFailed,
          score_override:
            r.score_override === null || r.score_override === undefined
              ? null
              : cleanText(r.score_override),
          credits_override: toFloat(r.credits_override, null),
          earned_credits_override: toFloat(r.earned_credits_override, null),
          category_raw_override:
            r.category_raw_override === null || r.category_raw_override === undefined
              ? null
              : cleanText(r.category_raw_override),
          updated_at: cleanText(r.updated_at) || now,
        };
      },
    );

    const curriculum: CurriculumPlanStoreRow[] = (tables.curriculum_plan ?? []).map(
      (rawRow, idx) => {
        const r = (rawRow ?? {}) as Record<string, unknown>;
        return {
          id: idx + 1,
          term: cleanText(r.term),
          course_code: normalizeCode(r.course_code) || cleanText(r.course_code),
          course_name: cleanText(r.course_name),
          credits: toFloat(r.credits, null),
          category_raw: cleanText(r.category_raw),
          course_status: cleanText(r.course_status),
          is_required: toNum(r.is_required) === 1 ? 1 : 0,
          exam_type: cleanText(r.exam_type),
          hours_total: cleanText(r.hours_total),
          hours_weekly: cleanText(r.hours_weekly),
        };
      },
    );

    const gradReqs: GraduationRequirementStoreRow[] = (tables.graduation_requirements ?? []).map(
      (rawRow, idx) => {
        const r = (rawRow ?? {}) as Record<string, unknown>;
        return {
          id: idx + 1,
          requirement_name: cleanText(r.requirement_name),
          required_credits: toNum(r.required_credits),
        };
      },
    );

    const gradAdjs: GraduationAdjustmentStoreRow[] = (tables.graduation_adjustments ?? []).map(
      (rawRow, idx) => {
        const r = (rawRow ?? {}) as Record<string, unknown>;
        return {
          id: idx + 1,
          requirement_name: cleanText(r.requirement_name),
          category_norm:
            r.category_norm === null || r.category_norm === undefined
              ? null
              : cleanText(r.category_norm) || null,
          required_credits_override: toFloat(r.required_credits_override, null),
          completed_credits_delta: toNum(r.completed_credits_delta),
          is_custom: toNum(r.is_custom) === 1 ? 1 : 0,
          is_deleted: toNum(r.is_deleted) === 1 ? 1 : 0,
          updated_at: cleanText(r.updated_at) || now,
        };
      },
    );

    const committed: CommittedCourseStoreRow[] = (tables.committed_courses ?? []).map(
      (rawRow, idx) => {
        const r = (rawRow ?? {}) as Record<string, unknown>;
        return {
          id: idx + 1,
          term: cleanText(r.term) || currentTerm,
          course_key: cleanText(r.course_key) || selectionKey(r),
          offering_id: intOrNone(r.offering_id),
          course_code: normalizeCode(r.course_code) || cleanText(r.course_code),
          course_name: cleanText(r.course_name),
          credits: toFloat(r.credits, null),
          category_raw: cleanText(r.category_raw),
          category_norm: cleanText(r.category_norm),
          teacher: cleanText(r.teacher),
          class_name: cleanText(r.class_name),
          time_raw: cleanText(r.time_raw),
          location: cleanText(r.location),
          source: cleanText(r.source),
          is_online: toNum(r.is_online) === 1 ? 1 : 0,
          is_required: toNum(r.is_required) === 1 ? 1 : 0,
          created_at: cleanText(r.created_at) || now,
          updated_at: cleanText(r.updated_at) || now,
        };
      },
    );

    const base = createEmptyPersonalState(currentTerm);
    const maxCompletedId = completed.reduce((acc, r) => Math.max(acc, r.id), 0);
    const personalState: PersonalStoreState = {
      ...base,
      current_term: currentTerm,
      completed_courses: completed,
      completed_course_overrides: overrides,
      curriculum_plan: curriculum,
      graduation_requirements: gradReqs,
      graduation_adjustments: gradAdjs,
      committed_courses: committed,
      next_ids: {
        completed_courses: maxCompletedId + 1,
        completed_course_overrides: overrides.length + 1,
        curriculum_plan: curriculum.length + 1,
        graduation_requirements: gradReqs.length + 1,
        graduation_adjustments: gradAdjs.length + 1,
        committed_courses: committed.length + 1,
        import_issues: 1,
      },
      updated_at: now,
    };

    const clientState = parseClientState(data.client_state, now);
    return {
      mode: "personal_snapshot",
      current_term: currentTerm,
      source_app: cleanText(data.source_app) || "unknown",
      exported_at: cleanText(data.exported_at) || now,
      personal_state: personalState,
      client_state: clientState,
      counts: {
        completed_courses: completed.length,
        completed_course_overrides: overrides.length,
        curriculum_plan: curriculum.length,
        graduation_requirements: gradReqs.length,
        graduation_adjustments: gradAdjs.length,
        committed_courses: committed.length,
        plans: clientState?.plans.length ?? 0,
      },
    };
  }

  if (validation.format === "legacy_v2_plans") {
    const parsedClient = parseClientState(data, now);
    const plans = parsedClient?.plans ?? [];
    const activePlanId = parsedClient?.active_plan_id ?? plans[0]?.id ?? "";
    const active = plans.find((p) => p.id === activePlanId) ?? plans[0];
    return {
      mode: "legacy_v2_plans",
      plans,
      activePlanId,
      termPlans: parsedClient?.term_plans,
      activeTerm: parsedClient?.active_term,
      selectedWeek: parsedClient?.selected_week ?? null,
      theme: parsedClient?.theme ?? null,
      count: active?.selectedCourses.length ?? 0,
    };
  }

  // legacy_v1_plans
  const sList = Array.isArray(data.selected_courses)
    ? (data.selected_courses as CourseSelectionInput[]).map(normalizeSelectedItem)
    : [];
  const tList = Array.isArray(data.timetable_courses)
    ? (data.timetable_courses as CourseSelectionInput[]).map(normalizeSelectedItem)
    : [];
  const selectedMap = new Map(sList.map((c) => [c.key, c]));
  for (const c of tList) {
    if (!selectedMap.has(c.key)) selectedMap.set(c.key, c);
  }
  const nextLimit = Number(data.credit_limit);
  const nextWeek = Number(data.selected_week);
  return {
    mode: "legacy_v1_plans",
    selectedCourses: Array.from(selectedMap.values()),
    timetableCourses: tList,
    creditLimit: Number.isFinite(nextLimit) && nextLimit > 0 ? nextLimit : null,
    selectedWeek: Number.isFinite(nextWeek) ? nextWeek : null,
    count: selectedMap.size,
  };
}
