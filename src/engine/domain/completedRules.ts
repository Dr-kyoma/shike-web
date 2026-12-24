import type { CompletedCourseStatus } from "@/api/types";
import { cleanText, normalizeCode, toFloat } from "./normalize";

export const FAIL_SCORE_TOKENS: ReadonlySet<string> = new Set([
  "不及格",
  "不通过",
  "挂科",
  "缺考",
  "f",
]);

export interface CompletedEntryInput {
  id?: number | null;
  term?: unknown;
  course_code?: unknown;
  course_name?: unknown;
  credits?: unknown;
  earned_credits?: unknown;
  score?: unknown;
  category_raw?: unknown;
  source_row_id?: number | null;
  is_manual?: boolean;
}

export interface CompletedOverrideInput {
  term?: unknown;
  course_code?: unknown;
  course_name?: unknown;
  is_failed?: boolean | number | null;
  score_override?: string | null;
  credits_override?: number | null;
  earned_credits_override?: number | null;
  category_raw_override?: string | null;
}

export interface ResolvedCompletedEntry {
  id: number;
  term: string;
  course_code: string;
  course_name: string;
  credits: number;
  earned_credits: number | null;
  effective_credits: number;
  score: string;
  category_raw: string;
  is_failed: boolean;
  auto_is_failed: boolean;
  status: CompletedCourseStatus;
  has_manual_override: boolean;
  has_category_override: boolean;
  is_manual: boolean;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function completedOverrideTuple(
  term: unknown,
  courseCode: unknown,
  courseName: unknown,
): [string, string, string] {
  return [cleanText(term), normalizeCode(courseCode), cleanText(courseName)];
}

export function completedOverrideKey(
  term: unknown,
  courseCode: unknown,
  courseName: unknown,
): string {
  const [t, c, n] = completedOverrideTuple(term, courseCode, courseName);
  return `${t}\u0000${c}\u0000${n}`;
}

export function detectAutoFailed(
  score: unknown,
  credits: number | null | undefined,
  earnedCredits: number | null | undefined,
): boolean {
  const scoreStr = cleanText(score);
  if (scoreStr) {
    const low = scoreStr.toLowerCase();
    if (FAIL_SCORE_TOKENS.has(low)) {
      return true;
    }
    const num = toFloat(scoreStr, null);
    if (num !== null && num < 60.0) {
      return true;
    }
  }

  const cr = credits !== null && credits !== undefined ? Number(credits) : 0.0;
  if (
    earnedCredits !== null &&
    earnedCredits !== undefined &&
    Number(earnedCredits) <= 0.0 &&
    cr > 0.0
  ) {
    return true;
  }

  return false;
}

export function computeEffectiveCredits(
  isFailed: boolean,
  credits: number,
  earnedCredits: number | null | undefined,
): number {
  if (isFailed) {
    return 0.0;
  }
  if (earnedCredits !== null && earnedCredits !== undefined && Number(earnedCredits) > 0.0) {
    return round2(Number(earnedCredits));
  }
  return round2(Math.max(0.0, Number(credits)));
}

export function computeCompletedStatus(
  isFailed: boolean,
  score: string,
  earnedCredits: number | null | undefined,
): CompletedCourseStatus {
  if (isFailed) {
    return "failed";
  }
  if (!score && (earnedCredits === null || earnedCredits === undefined || earnedCredits <= 0.0)) {
    return "pending";
  }
  return "passed";
}

export function resolveCompletedEntry(
  row: CompletedEntryInput,
  override: CompletedOverrideInput | null | undefined = null,
): ResolvedCompletedEntry {
  const recId = row.id !== null && row.id !== undefined ? Math.trunc(Number(row.id)) : 0;
  const term = cleanText(row.term);
  const courseCode = normalizeCode(row.course_code);
  const courseName = cleanText(row.course_name);

  const rawCredits = toFloat(row.credits, null);
  const rawEarned = toFloat(row.earned_credits, null);
  const rawScore = cleanText(row.score);
  const rawCat = cleanText(row.category_raw);

  let ovIsFailed: boolean | null = null;
  let hasManualOverride = false;
  let hasCategoryOverride = false;

  let credits = rawCredits !== null ? rawCredits : rawEarned !== null ? rawEarned : 0.0;
  let earnedCredits: number | null = rawEarned;
  let score = rawScore;
  let categoryRaw = rawCat;

  if (override !== null && override !== undefined) {
    if (override.is_failed !== null && override.is_failed !== undefined) {
      ovIsFailed =
        typeof override.is_failed === "boolean"
          ? override.is_failed
          : Number(override.is_failed) !== 0;
      hasManualOverride = true;
    }
    if (override.score_override !== null && override.score_override !== undefined) {
      score = cleanText(override.score_override);
      hasManualOverride = true;
    }
    if (override.credits_override !== null && override.credits_override !== undefined) {
      credits = Number(override.credits_override);
      hasManualOverride = true;
    }
    if (
      override.earned_credits_override !== null &&
      override.earned_credits_override !== undefined
    ) {
      earnedCredits = Number(override.earned_credits_override);
      hasManualOverride = true;
    }
    if (override.category_raw_override !== null && override.category_raw_override !== undefined) {
      categoryRaw = cleanText(override.category_raw_override);
      hasManualOverride = true;
      hasCategoryOverride = true;
    }
  }

  const autoFailed = detectAutoFailed(score, credits, earnedCredits);
  const isFailed = ovIsFailed !== null ? ovIsFailed : autoFailed;
  const effectiveCredits = computeEffectiveCredits(isFailed, credits, earnedCredits);
  const status = computeCompletedStatus(isFailed, score, earnedCredits);
  const isManual =
    typeof row.is_manual === "boolean" ? row.is_manual : row.source_row_id == null;

  return {
    id: recId,
    term,
    course_code: courseCode,
    course_name: courseName,
    credits: round2(Math.max(0.0, Number(credits))),
    earned_credits: earnedCredits !== null ? round2(Number(earnedCredits)) : null,
    effective_credits: effectiveCredits,
    score,
    category_raw: categoryRaw,
    is_failed: isFailed,
    auto_is_failed: autoFailed,
    status,
    has_manual_override: hasManualOverride,
    has_category_override: hasCategoryOverride,
    is_manual: isManual,
  };
}
