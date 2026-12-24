import type {
  CommittedCourseItem,
  CompactTimeSlot,
  PublicCatalogBundle,
  PublicCatalogCourse,
  PublicCatalogOffering,
} from "@/api/types";
import {
  CATEGORY_MAPPINGS,
  type CategoryMappingRule,
  type CourseMetaEntry,
  type CourseMetaMap,
  GENERIC_OFFERING_CATEGORIES,
  MAX_BITMASK_PERIODS,
  type ResolvedCompletedEntry,
  type SlotMask,
  TOTAL_WEEKS,
  buildCategoryRules,
  buildSlotMask,
  cleanText,
  completedOverrideKey,
  courseNameKey,
  mapCategory,
  maskMinMax,
  metaForCourse,
  normalizeCode,
  parseManualSlotTuples,
  periodsToMask,
  rangeList,
  resolveCompletedEntry,
  slotMaskToCompact,
  toFloat,
  toNum,
  weeksToMask,
} from "../domain";
import type {
  CompletedOverrideStoreRow,
  PersonalStoreState,
  PublicOverlayState,
  UserOfferingStoreRow,
} from "../storage";
import {
  type CatalogRow,
  type CatalogSnapshot,
  buildFilterOptions,
  computeDistinctStats,
} from "./catalogModels";
import { buildCommittedIndexes } from "./committedCache";

const DIGIT_CODE_FULL_RE = /^\d{6,}$/;
const DIGIT_CODE_GLOBAL_RE = /\d{6,}/g;
const ALL_WEEKS_MASK = ((1 << TOTAL_WEEKS) - 1) >>> 0;

interface PrecomputedOffering {
  readonly slots: readonly SlotMask[];
  readonly compactSlots: CompactTimeSlot[];
  readonly hasTime: 0 | 1;
  readonly timeStatus: string;
  readonly primaryWd: number;
  readonly primarySp: number;
  readonly codeL: string;
  readonly nameL: string;
  readonly teacherL: string;
  readonly classNameL: string;
  readonly adminClassL: string;
  readonly timeRawL: string;
  readonly sourceL: string;
  readonly locationL: string;
  readonly offTermL: string;
  readonly nameKey: string;
}

const offeringPrecomputeCache = new WeakMap<PublicCatalogOffering, PrecomputedOffering>();

function addUniq(bucket: string[], value: string): void {
  if (value && !bucket.includes(value)) {
    bucket.push(value);
  }
}

function dedupeTokens(values: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < values.length; i += 1) {
    const val = values[i];
    if (val && !out.includes(val)) {
      out.push(val);
    }
  }
  return out;
}

function getPrecomputedOffering(off: PublicCatalogOffering): PrecomputedOffering {
  const hit = offeringPrecomputeCache.get(off);
  if (hit !== undefined) return hit;

  const times = off.times;
  let slots: SlotMask[] = [];
  let hasTime: 0 | 1 = 0;
  let statuses: string[] | undefined;

  if (times && times.length > 0) {
    for (let j = 0; j < times.length; j += 1) {
      const t = times[j];
      const st = t.parse_status ? t.parse_status.trim() : "";
      if (st) {
        if (!statuses) statuses = [st];
        else if (!statuses.includes(st)) statuses.push(st);
      }
      if (st !== "parsed" || t.weekday === null || t.weekday === undefined) {
        continue;
      }
      hasTime = 1;
      const wd = Math.trunc(t.weekday);
      if (wd < 1 || wd > 7) continue;

      const pMask =
        t.periods && t.periods.length > 0
          ? periodsToMask(t.periods, MAX_BITMASK_PERIODS)
          : periodsToMask(
              rangeList(t.start_period, t.end_period, 1, MAX_BITMASK_PERIODS),
              MAX_BITMASK_PERIODS,
            );
      if (!pMask) continue;
      const [sp, ep] = maskMinMax(pMask);

      let wMask = 0;
      let ws = 1;
      let we = TOTAL_WEEKS;
      let weekUnknown = false;
      if (t.weeks && t.weeks.length > 0) {
        wMask = weeksToMask(t.weeks, TOTAL_WEEKS);
        if (wMask) [ws, we] = maskMinMax(wMask);
      } else {
        const wList = rangeList(t.week_start, t.week_end, 1, TOTAL_WEEKS);
        if (wList.length > 0) {
          wMask = weeksToMask(wList, TOTAL_WEEKS);
          if (wMask) [ws, we] = maskMinMax(wMask);
        } else {
          wMask = ALL_WEEKS_MASK;
          weekUnknown = true;
        }
      }
      if (!wMask) continue;

      slots.push({
        weekday: wd,
        periods_mask: pMask,
        weeks_mask: wMask,
        start_period: sp,
        end_period: ep,
        week_start: ws,
        week_end: we,
        week_unknown: weekUnknown,
        time_raw: t.time_raw ? t.time_raw.trim() : "",
      });
    }
  }

  if (off.is_online) {
    slots = [];
  } else if (slots.length === 0 && off.time_raw) {
    for (const [wd, ps, ws] of parseManualSlotTuples(off.time_raw)) {
      const sm = buildSlotMask(wd, ps, ws, { timeRaw: off.time_raw });
      if (sm !== null) slots.push(sm);
    }
  }

  const compactSlots = slots.length > 0 ? slots.map(slotMaskToCompact) : [];
  const adminClass = off.admin_class || off.class_name || "";
  const computed: PrecomputedOffering = {
    slots,
    compactSlots,
    hasTime,
    timeStatus: statuses ? statuses.join(",") : "",
    primaryWd: slots.length > 0 ? slots[0].weekday : 99,
    primarySp: slots.length > 0 ? slots[0].start_period : 99,
    codeL: (off.course_code || "").toLowerCase(),
    nameL: (off.course_name || "").toLowerCase(),
    teacherL: (off.teacher || "").toLowerCase(),
    classNameL: (off.class_name || "").toLowerCase(),
    adminClassL: adminClass.toLowerCase(),
    timeRawL: (off.time_raw || "").toLowerCase(),
    sourceL: (off.source || "").toLowerCase(),
    locationL: (off.location || "").toLowerCase(),
    offTermL: (off.term || "").toLowerCase(),
    nameKey: courseNameKey(off.course_name),
  };
  offeringPrecomputeCache.set(off, computed);
  return computed;
}

function emptyCourseMeta(): CourseMetaEntry {
  return {
    has_curriculum: false,
    has_completed: false,
    has_failed: false,
    curriculum_norm: "",
    curriculum_raw: "",
    course_norm: "",
    course_raw: "",
    completed_norm: "",
    completed_raw: "",
    completed_terms: "",
    gen_ed_norm: "",
    gen_ed_raw: "",
    offering_norm: "",
    offering_raw: "",
    course_name: "",
    credits: 0.0,
    is_required: false,
  };
}

function resolveRowCategories(params: {
  oid: number | null;
  oCatRaw: string;
  csCatNorm: string;
  fallbackRaw: string;
  isReq: 0 | 1;
  item: CourseMetaEntry | null;
  fastMapCat: (raw: string) => string;
}): [string, string, string, string[], string] {
  const { oid, oCatRaw, csCatNorm, fallbackRaw, isReq, item, fastMapCat } = params;
  let curNorm = "";
  let curRawM = "";
  if (item !== null && item.has_curriculum) {
    curRawM = item.curriculum_raw;
    curNorm = item.curriculum_norm || fastMapCat(curRawM);
    if (item.is_required && !curNorm) {
      curNorm = "必修";
    }
  }

  if (oid !== null) {
    const offNorm = fastMapCat(oCatRaw);
    let catNorm = "";
    let catRaw = "";
    if (offNorm) {
      catNorm = offNorm;
      catRaw = oCatRaw;
    } else if (oCatRaw && oCatRaw.includes("必修")) {
      catNorm = "必修";
      catRaw = oCatRaw;
    } else if (GENERIC_OFFERING_CATEGORIES.has(oCatRaw)) {
      const genNorm = item !== null ? item.gen_ed_norm : "";
      const compNorm = item !== null ? item.completed_norm : "";
      catNorm = curNorm || genNorm || compNorm || oCatRaw;
      if (oCatRaw) {
        catRaw = oCatRaw;
      } else {
        const genRaw = item !== null ? item.gen_ed_raw : "";
        const compRaw = item !== null ? item.completed_raw : "";
        catRaw = curRawM || genRaw || compRaw || fallbackRaw;
        if (!catNorm && catRaw) {
          catNorm = fastMapCat(catRaw) || (catRaw.includes("必修") ? "必修" : catRaw);
        }
      }
    } else {
      catNorm = curNorm || oCatRaw;
      catRaw = oCatRaw;
    }
    if (isReq && !catNorm) catNorm = "必修";
    return [catNorm, catRaw, curNorm, dedupeTokens([catNorm, curNorm]), offNorm];
  }

  let catRaw = "";
  let catNorm = "";
  if (item !== null && item.has_curriculum) {
    catRaw = curRawM || fallbackRaw;
    catNorm = curNorm || fastMapCat(catRaw) || (catRaw.includes("必修") ? "必修" : catRaw);
  } else if (item !== null) {
    catRaw =
      fallbackRaw ||
      item.completed_raw ||
      item.gen_ed_raw ||
      item.course_raw ||
      item.offering_raw;
    catNorm =
      item.completed_norm ||
      item.gen_ed_norm ||
      item.course_norm ||
      item.offering_norm ||
      fastMapCat(catRaw) ||
      (catRaw.includes("必修") ? "必修" : catRaw);
  } else {
    catRaw = fallbackRaw;
    catNorm = csCatNorm || fastMapCat(catRaw) || (catRaw.includes("必修") ? "必修" : catRaw);
  }

  if (isReq && !catNorm) catNorm = "必修";
  return [catNorm, catRaw, curNorm, dedupeTokens([catNorm, curNorm]), ""];
}

function buildSearchText(parts: {
  codeL: string;
  nameL: string;
  catNormL: string;
  curCatNormL: string;
  catRawL: string;
  examL: string;
  teacherL: string;
  classNameL: string;
  adminClassL: string;
  timeRawL: string;
  sourceL: string;
  locationL: string;
  curTermL: string;
  offTermL: string;
}): string {
  let s = parts.codeL;
  if (parts.nameL) s = s ? `${s} ${parts.nameL}` : parts.nameL;
  if (parts.catNormL) s = s ? `${s} ${parts.catNormL}` : parts.catNormL;
  if (parts.curCatNormL) s = s ? `${s} ${parts.curCatNormL}` : parts.curCatNormL;
  if (parts.catRawL) s = s ? `${s} ${parts.catRawL}` : parts.catRawL;
  if (parts.examL) s = s ? `${s} ${parts.examL}` : parts.examL;
  if (parts.teacherL) s = s ? `${s} ${parts.teacherL}` : parts.teacherL;
  if (parts.classNameL) s = s ? `${s} ${parts.classNameL}` : parts.classNameL;
  if (parts.adminClassL) s = s ? `${s} ${parts.adminClassL}` : parts.adminClassL;
  if (parts.timeRawL) s = s ? `${s} ${parts.timeRawL}` : parts.timeRawL;
  if (parts.sourceL) s = s ? `${s} ${parts.sourceL}` : parts.sourceL;
  if (parts.locationL) s = s ? `${s} ${parts.locationL}` : parts.locationL;
  if (parts.curTermL) s = s ? `${s} ${parts.curTermL}` : parts.curTermL;
  if (parts.offTermL) s = s ? `${s} ${parts.offTermL}` : parts.offTermL;
  return s;
}

export function getEffectiveOfferings(
  publicCatalog: PublicCatalogBundle | null,
  publicOverlay: PublicOverlayState,
): readonly UserOfferingStoreRow[] {
  if (
    publicCatalog &&
    !publicOverlay.replace_base_catalog &&
    publicOverlay.deleted_term_sources.length === 0 &&
    publicOverlay.user_offerings.length === 0
  ) {
    return publicCatalog.offerings;
  }

  const deletedSet = new Set<string>();
  for (const d of publicOverlay.deleted_term_sources) {
    deletedSet.add(`${d.term}\u0000${d.source}`);
  }

  const offerings: UserOfferingStoreRow[] = [];
  if (publicCatalog && !publicOverlay.replace_base_catalog) {
    for (let i = 0; i < publicCatalog.offerings.length; i += 1) {
      const o = publicCatalog.offerings[i];
      if (deletedSet.size > 0 && deletedSet.has(`${o.term}\u0000${o.source}`)) {
        continue;
      }
      offerings.push(o);
    }
  }
  for (let i = 0; i < publicOverlay.user_offerings.length; i += 1) {
    offerings.push(publicOverlay.user_offerings[i]);
  }
  return offerings;
}

export function getEffectiveCategoryRules(
  publicCatalog: PublicCatalogBundle | null,
): CategoryMappingRule[] {
  if (publicCatalog && publicCatalog.category_mapping.length > 0) {
    return buildCategoryRules(publicCatalog.category_mapping);
  }
  return buildCategoryRules(CATEGORY_MAPPINGS);
}

export function buildEffectiveCourses(
  publicCatalog: PublicCatalogBundle | null,
  publicOverlay: PublicOverlayState,
  personal: PersonalStoreState,
  effectiveOfferings: readonly UserOfferingStoreRow[],
  rules: readonly CategoryMappingRule[],
): readonly PublicCatalogCourse[] {
  const isPureBase =
    publicCatalog !== null &&
    !publicOverlay.replace_base_catalog &&
    publicOverlay.user_offerings.length === 0 &&
    publicOverlay.deleted_term_sources.length === 0 &&
    personal.completed_courses.length === 0 &&
    personal.curriculum_plan.length === 0;

  if (isPureBase) {
    return publicCatalog.courses;
  }

  const courses: PublicCatalogCourse[] = [];
  const byCode = new Map<string, PublicCatalogCourse>();
  const byNameSource = new Map<string, PublicCatalogCourse>();
  const catCache = new Map<string, string>();

  const fastMap = (raw: string): string => {
    if (!raw) return "";
    const hit = catCache.get(raw);
    if (hit !== undefined) return hit;
    const mapped = mapCategory(raw, rules);
    catCache.set(raw, mapped);
    return mapped;
  };

  const upsert = (
    rawCode: string,
    rawName: string,
    rawCredits: number | null,
    rawCat: string,
    source: string,
  ): void => {
    const code = DIGIT_CODE_FULL_RE.test(rawCode) ? rawCode : normalizeCode(rawCode);
    const name = rawName ? rawName.trim() : "";
    const creditValue =
      typeof rawCredits === "number" && Number.isFinite(rawCredits)
        ? rawCredits
        : toFloat(rawCredits, null);
    const category = rawCat ? rawCat.trim() : "";
    const categoryNorm = fastMap(category);

    const existing = code
      ? byCode.get(code)
      : byNameSource.get(`${name}\u0000${source}`);

    if (existing) {
      if (!existing.course_name && name) existing.course_name = name;
      if (existing.credits === null && creditValue !== null) existing.credits = creditValue;
      if (!existing.category_raw && category) existing.category_raw = category;
      if (!existing.category_norm && categoryNorm) existing.category_norm = categoryNorm;
      return;
    }

    const entry: PublicCatalogCourse = {
      course_code: code,
      course_name: name,
      credits: creditValue,
      category_raw: category,
      category_norm: categoryNorm,
      source,
      note: code ? "course_code 去重" : "course_name + source 去重",
    };
    courses.push(entry);
    if (code) {
      byCode.set(code, entry);
    } else {
      byNameSource.set(`${name}\u0000${source}`, entry);
    }
  };

  for (const row of personal.completed_courses) {
    upsert(
      row.course_code,
      row.course_name,
      row.credits !== null ? row.credits : row.earned_credits,
      row.category_raw,
      "completed_courses",
    );
  }
  for (const row of personal.curriculum_plan) {
    upsert(
      row.course_code,
      row.course_name,
      row.credits,
      row.category_raw || row.course_status,
      "curriculum_plan",
    );
  }
  for (let i = 0; i < effectiveOfferings.length; i += 1) {
    const row = effectiveOfferings[i];
    upsert(row.course_code, row.course_name, row.credits, row.category_raw, "offerings");
  }

  return courses;
}

interface CurriculumSummary {
  isReq: 0 | 1;
  cred: number | null;
  terms: string[];
  cats: string[];
  exams: string[];
}

interface CompletedSummaryAgg {
  cred: number | null;
  terms: string[];
  cats: string[];
  hasPassed: boolean;
  hasFailed: boolean;
}

interface CourseSummaryAgg {
  name: string;
  cred: number | null;
  catsRaw: string[];
  catsNorm: string[];
  sources: string[];
}

interface ExpandedRow {
  code: string;
  name: string;
  term: string;
  teacher: string;
  ck: string;
  cred: number | null;
  cs_cat_norm: string;
  o_cat_raw: string;
  fallback_raw: string;
  exam_type: string;
  cur_term: string;
  off_term: string;
  comp_term: string;
  src: string;
  is_comp: 0 | 1;
  row_failed: 0 | 1;
  is_cur: 0 | 1;
  is_req: 0 | 1;
  is_off: 0 | 1;
  is_onl: 0 | 1;
  has_time: 0 | 1;
  class_name: string;
  admin_class: string;
  time_raw: string;
  location: string;
  time_status: string;
  oid: number | null;
  pre: PrecomputedOffering | null;
  offHasCode: boolean;
  offHasName: boolean;
  offHasSource: boolean;
}

export interface BuildCatalogSnapshotInput {
  publicCatalog: PublicCatalogBundle | null;
  publicOverlay: PublicOverlayState;
  personal: PersonalStoreState;
  currentTerm: string;
  dbPath?: string;
}

export function buildCatalogSnapshot(input: BuildCatalogSnapshotInput): CatalogSnapshot {
  const t0 = performance.now();
  const {
    publicCatalog,
    publicOverlay,
    personal,
    currentTerm,
    dbPath = "indexeddb://shike_web_v1",
  } = input;

  const rules = getEffectiveCategoryRules(publicCatalog);
  const effectiveOfferings = getEffectiveOfferings(publicCatalog, publicOverlay);
  const effectiveCourses = buildEffectiveCourses(
    publicCatalog,
    publicOverlay,
    personal,
    effectiveOfferings,
    rules,
  );

  const catCache = new Map<string, string>();
  const fastMapCat = (raw: string): string => {
    if (!raw) return "";
    const hit = catCache.get(raw);
    if (hit !== undefined) return hit;
    const mapped = mapCategory(raw, rules);
    catCache.set(raw, mapped);
    return mapped;
  };

  const meta: CourseMetaMap = new Map();
  const baseCode = new Map<string, string>();
  const baseName = new Map<string, string>();

  const regBase = (code: string, name: string): string => {
    const ck = code ? code : `__name__:${name}`;
    const prevC = baseCode.get(ck);
    if (prevC === undefined) {
      baseCode.set(ck, code);
    } else if (code && (!prevC || code > prevC)) {
      baseCode.set(ck, code);
    }
    const prevN = baseName.get(ck);
    if (prevN === undefined) {
      baseName.set(ck, name);
    } else if (name && (!prevN || name > prevN)) {
      baseName.set(ck, name);
    }
    return ck;
  };

  const ensureMeta = (code: string, name: string, knownNameKey?: string): CourseMetaEntry => {
    const nKey = knownNameKey !== undefined ? knownNameKey : courseNameKey(name);
    let item = code ? meta.get(code) : undefined;
    if (item === undefined && nKey) {
      item = meta.get(`name:${nKey}`);
    }
    if (item === undefined) {
      item = emptyCourseMeta();
    }
    if (code) {
      meta.set(code, item);
    }
    if (nKey && !meta.has(`name:${nKey}`)) {
      meta.set(`name:${nKey}`, item);
    }
    return item;
  };

  // 1. Curriculum plan
  const curSummary = new Map<string, CurriculumSummary>();
  for (const row of personal.curriculum_plan) {
    const code = cleanText(row.course_code);
    const name = cleanText(row.course_name);
    const ck = regBase(code, name);
    const cred = toFloat(row.credits, null);
    const catRaw = cleanText(row.category_raw);
    const term = cleanText(row.term);
    const exam = cleanText(row.exam_type);
    const isReq: 0 | 1 = toNum(row.is_required) === 1 ? 1 : 0;

    let cs = curSummary.get(ck);
    if (!cs) {
      cs = { isReq, cred, terms: [], cats: [], exams: [] };
      curSummary.set(ck, cs);
    } else {
      if (isReq) cs.isReq = 1;
      if (cred !== null && (cs.cred === null || cred > cs.cred)) cs.cred = cred;
    }
    addUniq(cs.terms, term);
    addUniq(cs.cats, catRaw);
    addUniq(cs.exams, exam);

    if (code) {
      const item = ensureMeta(code, name);
      item.has_curriculum = true;
      if (!item.course_name) item.course_name = name;
      if (!item.credits && cred) item.credits = cred;
      if (catRaw && !item.curriculum_raw) item.curriculum_raw = catRaw;
      const mapped = fastMapCat(catRaw);
      if (mapped && !item.curriculum_norm) item.curriculum_norm = mapped;
      if (isReq) item.is_required = true;
    }
  }

  // 2. Completed courses + overrides
  const overridesMap = new Map<string, CompletedOverrideStoreRow>();
  for (const ov of personal.completed_course_overrides) {
    overridesMap.set(completedOverrideKey(ov.term, ov.course_code, ov.course_name), ov);
  }

  const resolvedCompleted: ResolvedCompletedEntry[] = [];
  const compSummary = new Map<string, CompletedSummaryAgg>();
  for (const row of personal.completed_courses) {
    const ov = overridesMap.get(completedOverrideKey(row.term, row.course_code, row.course_name));
    const res = resolveCompletedEntry(row, ov);
    resolvedCompleted.push(res);

    const {
      course_code: code,
      course_name: name,
      credits: cred,
      category_raw: catRaw,
      term,
      is_failed: isFailed,
    } = res;
    const ck = regBase(code, name);
    let cs = compSummary.get(ck);
    if (!cs) {
      cs = { cred, terms: [], cats: [], hasPassed: false, hasFailed: false };
      compSummary.set(ck, cs);
    } else if (cs.cred === null || cred > cs.cred) {
      cs.cred = cred;
    }
    if (isFailed) {
      cs.hasFailed = true;
    } else {
      cs.hasPassed = true;
      addUniq(cs.terms, term);
    }
    addUniq(cs.cats, catRaw);

    if (code || name) {
      const item = ensureMeta(code, name);
      if (!item.course_name) item.course_name = name;
      if (!item.credits && cred) item.credits = cred;
      if (catRaw && (res.has_category_override || !item.completed_raw)) {
        item.completed_raw = catRaw;
      }
      const mapped = fastMapCat(catRaw);
      if (mapped && (res.has_category_override || !item.completed_norm)) {
        item.completed_norm = mapped;
      }
      if (isFailed) {
        item.has_failed = true;
      } else {
        item.has_completed = true;
        if (term) {
          const terms = item.completed_terms ? item.completed_terms.split("|").filter(Boolean) : [];
          if (!terms.includes(term)) {
            terms.push(term);
            item.completed_terms = terms.join("|");
          }
        }
      }
    }
  }

  // 3. Courses table
  const courseSummary = new Map<string, CourseSummaryAgg>();
  for (let i = 0; i < effectiveCourses.length; i += 1) {
    const row = effectiveCourses[i];
    const code = row.course_code || "";
    const name = row.course_name || "";
    const ck = regBase(code, name);
    const cred = row.credits;
    const catNorm = row.category_norm || "";
    const catRaw = row.category_raw || "";
    const src = row.source || "";

    let cs = courseSummary.get(ck);
    if (!cs) {
      cs = { name, cred, catsRaw: [], catsNorm: [], sources: [] };
      courseSummary.set(ck, cs);
    } else {
      if (name && (!cs.name || name > cs.name)) cs.name = name;
      if (cred !== null && (cs.cred === null || cred > cs.cred)) cs.cred = cred;
    }
    addUniq(cs.catsRaw, catRaw);
    addUniq(cs.catsNorm, catNorm);
    addUniq(cs.sources, src);

    if (code) {
      const item = ensureMeta(code, name);
      if (!item.course_name) item.course_name = name;
      if (!item.credits && cred) item.credits = cred;
      const norm = catNorm || fastMapCat(catRaw);
      if (norm && !item.course_norm) item.course_norm = norm;
      if (catRaw && !item.course_raw) item.course_raw = catRaw;
    }
  }

  // Build O(1) old-to-new code alias rank index
  const digitRanks = new Map<string, [number, CourseMetaEntry]>();
  const otherItems: Array<[number, string, CourseMetaEntry]> = [];
  let rank = 0;
  for (const [code, item] of meta.entries()) {
    if (code.startsWith("name:")) continue;
    if (
      !(
        item.has_curriculum ||
        item.has_completed ||
        item.curriculum_norm ||
        item.curriculum_raw ||
        item.course_norm ||
        item.course_raw ||
        item.completed_norm ||
        item.completed_raw
      )
    ) {
      continue;
    }
    if (DIGIT_CODE_FULL_RE.test(code)) {
      digitRanks.set(code, [rank, item]);
    } else {
      otherItems.push([rank, code, item]);
    }
    rank += 1;
  }

  // 4. Offerings (single pass: precompute slots/lowercases + group by ck + alias meta linking + gen_ed)
  const offeringsByCk = new Map<string, Array<[UserOfferingStoreRow, PrecomputedOffering]>>();
  const curOffCount = new Map<string, number>();
  const curOffOnline = new Map<string, 0 | 1>();
  const aliasChecked = new Set<string>();

  for (let i = 0; i < effectiveOfferings.length; i += 1) {
    const off = effectiveOfferings[i];
    const pre = getPrecomputedOffering(off);
    const term = off.term || "";
    const code = off.course_code || "";
    const name = off.course_name || "";
    const cred = off.credits;
    const catRaw = off.category_raw || "";
    const src = off.source || "";
    const isOnline: 0 | 1 = off.is_online ? 1 : 0;

    const ck = regBase(code, name);
    let offList = offeringsByCk.get(ck);
    if (!offList) {
      offList = [[off, pre]];
      offeringsByCk.set(ck, offList);
    } else {
      offList.push([off, pre]);
    }

    if (term === currentTerm) {
      curOffCount.set(ck, (curOffCount.get(ck) ?? 0) + 1);
      if (isOnline) {
        curOffOnline.set(ck, 1);
      } else if (!curOffOnline.has(ck)) {
        curOffOnline.set(ck, 0);
      }
    }

    if (code) {
      const currentM = meta.get(code);
      let item: CourseMetaEntry | null = currentM && currentM.has_curriculum ? currentM : null;
      const aliasCodes = off.alias_codes;
      const rawJsonStr = off.raw_json ?? "";
      const hasAliasSource =
        (Array.isArray(aliasCodes) && aliasCodes.length > 0) || Boolean(rawJsonStr);

      if (item === null && hasAliasSource && !aliasChecked.has(code)) {
        aliasChecked.add(code);
        let bestRank = rank + 1;
        let bestItem: CourseMetaEntry | null = null;

        if (Array.isArray(aliasCodes)) {
          for (let a = 0; a < aliasCodes.length; a += 1) {
            const token = aliasCodes[a];
            if (token && token !== code) {
              const found = digitRanks.get(token);
              if (found && found[0] < bestRank) {
                bestRank = found[0];
                bestItem = found[1];
              }
            }
          }
        }
        if (rawJsonStr) {
          for (const match of rawJsonStr.matchAll(DIGIT_CODE_GLOBAL_RE)) {
            const token = match[0];
            if (token !== code) {
              const found = digitRanks.get(token);
              if (found && found[0] < bestRank) {
                bestRank = found[0];
                bestItem = found[1];
              }
            }
          }
          for (const [oRank, oldCode, oItem] of otherItems) {
            if (oRank >= bestRank) break;
            if (oldCode !== code && rawJsonStr.includes(oldCode)) {
              bestRank = oRank;
              bestItem = oItem;
              break;
            }
          }
        }

        if (bestItem !== null) {
          meta.set(code, bestItem);
          if (pre.nameKey && !meta.has(`name:${pre.nameKey}`)) {
            meta.set(`name:${pre.nameKey}`, bestItem);
          }
          item = bestItem;
        }
      }

      if (item === null) {
        item = ensureMeta(code, name, pre.nameKey);
      }
      if (!item.course_name) item.course_name = name;
      if (!item.credits && cred) item.credits = cred;
      const mapped = fastMapCat(catRaw);
      if (src === "general_education") {
        if (mapped && !item.gen_ed_norm) item.gen_ed_norm = mapped;
        if (catRaw && !item.gen_ed_raw) item.gen_ed_raw = catRaw;
      }
      if (mapped && !item.offering_norm) item.offering_norm = mapped;
      if (catRaw && !item.offering_raw) item.offering_raw = catRaw;
    }
  }

  // 5. Expand rows
  const expanded: ExpandedRow[] = [];
  for (const [ck, bCode] of baseCode.entries()) {
    const bName = baseName.get(ck) ?? "";
    const cs = courseSummary.get(ck);
    const comp = compSummary.get(ck);
    const curS = curSummary.get(ck);

    const csName = cs ? cs.name : "";
    const csCred = cs ? cs.cred : null;
    const csCatRaw = cs ? cs.catsRaw.join(",") : "";
    const csCatNorm = cs ? cs.catsNorm.join(",") : "";
    const csSrc = cs ? cs.sources.join(",") : "";

    const compIs: 0 | 1 = comp && comp.hasPassed ? 1 : 0;
    const compFailed: 0 | 1 = comp && comp.hasFailed ? 1 : 0;
    const compCred = comp ? comp.cred : null;
    const compTerms = comp ? comp.terms.join(",") : "";
    const compCatRaw = comp ? comp.cats.join(",") : "";

    const curIs: 0 | 1 = curS ? 1 : 0;
    const curReq: 0 | 1 = curS ? curS.isReq : 0;
    const curCred = curS ? curS.cred : null;
    const curTerms = curS ? curS.terms.join(",") : "";
    const curCatRaw = curS ? curS.cats.join(",") : "";
    const curExam = curS ? curS.exams.join(",") : "";
    const fallbackRaw = curCatRaw || compCatRaw || csCatRaw;

    const isOffered: 0 | 1 = (curOffCount.get(ck) ?? 0) > 0 ? 1 : 0;
    const anyOnline: 0 | 1 = curOffOnline.get(ck) ?? 0;

    const offs = offeringsByCk.get(ck);
    if (!offs || offs.length === 0) {
      const cName = csName || bName;
      const cred = csCred !== null ? csCred : curCred !== null ? curCred : compCred;
      const term = curTerms || compTerms;
      expanded.push({
        code: bCode,
        name: cName,
        term,
        teacher: "",
        ck,
        cred,
        cs_cat_norm: csCatNorm,
        o_cat_raw: "",
        fallback_raw: fallbackRaw,
        exam_type: curExam,
        cur_term: curTerms,
        off_term: "",
        comp_term: compTerms,
        src: csSrc,
        is_comp: compIs,
        row_failed: compFailed,
        is_cur: curIs,
        is_req: curReq,
        is_off: isOffered,
        is_onl: anyOnline,
        has_time: 0,
        class_name: "",
        admin_class: "",
        time_raw: "",
        location: "",
        time_status: "",
        oid: null,
        pre: null,
        offHasCode: false,
        offHasName: false,
        offHasSource: false,
      });
      continue;
    }

    for (let i = 0; i < offs.length; i += 1) {
      const [off, pre] = offs[i];
      const oName = off.course_name || "";
      const cName = oName || csName || bName;
      const cred =
        off.credits !== null
          ? off.credits
          : csCred !== null
            ? csCred
            : curCred !== null
              ? curCred
              : compCred;
      const oTerm = off.term || "";
      const term = oTerm || curTerms || compTerms;
      const adminClass = off.admin_class || off.class_name || "";

      expanded.push({
        code: bCode,
        name: cName,
        term,
        teacher: off.teacher || "",
        ck,
        cred,
        cs_cat_norm: csCatNorm,
        o_cat_raw: off.category_raw || "",
        fallback_raw: fallbackRaw,
        exam_type: curExam,
        cur_term: curTerms,
        off_term: oTerm,
        comp_term: compTerms,
        src: off.source || csSrc,
        is_comp: compIs,
        row_failed: compFailed,
        is_cur: curIs,
        is_req: curReq,
        is_off: isOffered,
        is_onl: off.is_online ? 1 : 0,
        has_time: pre.hasTime,
        class_name: off.class_name || "",
        admin_class: adminClass,
        time_raw: off.time_raw || "",
        location: off.location || "",
        time_status: pre.timeStatus,
        oid: off.id,
        pre,
        offHasCode: Boolean(off.course_code),
        offHasName: Boolean(oName),
        offHasSource: Boolean(off.source),
      });
    }
  }

  expanded.sort((a, b) => {
    if (a.code !== b.code) return a.code < b.code ? -1 : 1;
    if (a.name !== b.name) return a.name < b.name ? -1 : 1;
    if (a.term !== b.term) return a.term < b.term ? -1 : 1;
    if (a.teacher !== b.teacher) return a.teacher < b.teacher ? -1 : 1;
    return 0;
  });

  // 6. Per-offering category resolution, run-local dedup + general_education merging, assemble CatalogRow[]
  const rows: CatalogRow[] = [];
  const byOid = new Map<number, CatalogRow>();
  const bySel = new Map<string, CatalogRow>();
  const byCode = new Map<string, CatalogRow[]>();
  const distinctCourses = new Set<string>();
  let offeringsIndexed = 0;

  const itemCache = new Map<string, CourseMetaEntry | null>();
  const lowerCache = new Map<string, string>();
  const fastLower = (s: string): string => {
    if (!s) return "";
    const hit = lowerCache.get(s);
    if (hit !== undefined) return hit;
    const low = s.toLowerCase();
    if (lowerCache.size < 4096) lowerCache.set(s, low);
    return low;
  };

  let runStart = 0;
  let runCode = "";
  let runName = "";
  let runTerm = "";
  let runTeacher = "";

  const replaceRowAt = (rIdx: number, updated: CatalogRow): void => {
    const prev = rows[rIdx];
    rows[rIdx] = updated;
    if (updated.offering_id !== null) byOid.set(updated.offering_id, updated);
    bySel.set(updated.key, updated);
    if (updated.course_code) {
      const list = byCode.get(updated.course_code);
      if (list) {
        const idxInList = list.indexOf(prev);
        if (idxInList >= 0) list[idxInList] = updated;
      }
    }
  };

  for (let i = 0; i < expanded.length; i += 1) {
    const row = expanded[i];
    let isComp: 0 | 1 = row.is_comp;
    let rowFailed: 0 | 1 = row.row_failed;
    let isCur: 0 | 1 = row.is_cur;
    let isReq: 0 | 1 = row.is_req;
    let compTerm = row.comp_term;

    const mcKey = `${row.code}\u0000${row.name}`;
    let item = itemCache.get(mcKey);
    if (item === undefined) {
      item = metaForCourse(meta, { course_code: row.code, course_name: row.name });
      itemCache.set(mcKey, item);
    }

    if (item !== null) {
      if (item.has_completed) {
        isComp = 1;
        const ct = item.completed_terms ? item.completed_terms.replace(/\|/g, "、") : "";
        if (ct && !compTerm) compTerm = ct;
      }
      if (item.has_failed) rowFailed = 1;
      if (item.has_curriculum) isCur = 1;
      if (item.is_required) isReq = 1;
    }

    const hasFailed: 0 | 1 = isComp === 0 && rowFailed === 1 ? 1 : 0;
    const [catNorm, catRaw, curNorm, allCats, offNorm] = resolveRowCategories({
      oid: row.oid,
      oCatRaw: row.o_cat_raw,
      csCatNorm: row.cs_cat_norm,
      fallbackRaw: row.fallback_raw,
      isReq,
      item,
      fastMapCat,
    });
    const effectiveAllCats = allCats.length > 0 ? allCats : catNorm ? [catNorm] : [];
    const catsAllStr = effectiveAllCats.join("|");

    const inSameRun =
      rows.length > runStart &&
      row.code === runCode &&
      row.name === runName &&
      row.term === runTerm &&
      row.teacher === runTeacher;

    if (inSameRun) {
      if (row.src === "general_education" && row.oid !== null) {
        let matchedIdx = -1;
        for (let rIdx = runStart; rIdx < rows.length; rIdx += 1) {
          const prev = rows[rIdx];
          if (
            prev.source === "general_education" &&
            prev.offering_id !== null &&
            prev.credits === row.cred &&
            prev.exam_type === row.exam_type &&
            prev.curriculum_term === row.cur_term &&
            prev.offering_term === row.off_term &&
            prev.completed_term === compTerm &&
            prev.is_completed === isComp &&
            prev.has_failed === hasFailed &&
            prev.is_in_curriculum === isCur &&
            prev.is_required === isReq &&
            prev.is_offered_this_term === row.is_off &&
            prev.is_online === row.is_onl &&
            prev.has_time_info === row.has_time &&
            prev.class_name === row.class_name &&
            prev.admin_class === row.admin_class &&
            prev.time_raw === row.time_raw &&
            prev.location === row.location
          ) {
            matchedIdx = rIdx;
            break;
          }
        }
        if (matchedIdx >= 0) {
          const prev = rows[matchedIdx];
          if (offNorm && !fastMapCat(prev.category_norm)) {
            const mergedList = dedupeTokens([catNorm, curNorm]);
            const mergedStr = mergedList.join("|");
            const newCatNormL = fastLower(catNorm);
            const newCatRawL = fastLower(catRaw);
            const curCatNormL = fastLower(prev.curriculum_category_norm);
            const updated: CatalogRow = {
              ...prev,
              category_norm: catNorm,
              category_raw: catRaw,
              category_norms_all: mergedStr,
              all_categories: mergedList,
              cat_norm_l: newCatNormL,
              cat_raw_l: newCatRawL,
              cat_norms_all_l: mergedList.map((t) => fastLower(t)),
              search_text: buildSearchText({
                codeL: prev.code_l,
                nameL: prev.name_l,
                catNormL: newCatNormL,
                curCatNormL,
                catRawL: newCatRawL,
                examL: fastLower(prev.exam_type),
                teacherL: prev.teacher_l,
                classNameL: prev.class_name_l,
                adminClassL: prev.admin_class_l,
                timeRawL: fastLower(prev.time_raw),
                sourceL: prev.source_l,
                locationL: prev.location_l,
                curTermL: prev.cur_term_l,
                offTermL: prev.off_term_l,
              }),
            };
            replaceRowAt(matchedIdx, updated);
          } else if (offNorm) {
            const mergedList = dedupeTokens([...prev.all_categories, ...effectiveAllCats]);
            const mergedStr = mergedList.join("|");
            if (mergedStr !== prev.category_norms_all) {
              const updated: CatalogRow = {
                ...prev,
                category_norms_all: mergedStr,
                all_categories: mergedList,
                cat_norms_all_l: mergedList.map((t) => fastLower(t)),
              };
              replaceRowAt(matchedIdx, updated);
            }
          }
          continue;
        }
      } else {
        let dup = false;
        for (let rIdx = runStart; rIdx < rows.length; rIdx += 1) {
          const prev = rows[rIdx];
          if (
            prev.credits === row.cred &&
            prev.category_norm === catNorm &&
            prev.category_raw === catRaw &&
            prev.exam_type === row.exam_type &&
            prev.curriculum_term === row.cur_term &&
            prev.offering_term === row.off_term &&
            prev.completed_term === compTerm &&
            prev.source === row.src &&
            prev.is_completed === isComp &&
            prev.has_failed === hasFailed &&
            prev.is_in_curriculum === isCur &&
            prev.is_required === isReq &&
            prev.is_offered_this_term === row.is_off &&
            prev.is_online === row.is_onl &&
            prev.has_time_info === row.has_time &&
            prev.class_name === row.class_name &&
            prev.admin_class === row.admin_class &&
            prev.time_raw === row.time_raw &&
            prev.location === row.location
          ) {
            dup = true;
            break;
          }
        }
        if (dup) continue;
      }
    } else {
      runStart = rows.length;
      runCode = row.code;
      runName = row.name;
      runTerm = row.term;
      runTeacher = row.teacher;
    }

    if (row.oid !== null) offeringsIndexed += 1;
    distinctCourses.add(row.code || row.name);

    const pre = row.pre;
    const slots = pre ? pre.slots : [];
    const compactSlots = pre ? pre.compactSlots : [];
    const primaryWd = pre ? pre.primaryWd : 99;
    const primarySp = pre ? pre.primarySp : 99;

    const selKey =
      row.oid !== null
        ? `offering:${row.oid}`
        : row.code
          ? `course:${row.code}`
          : `name:${row.name}|${row.teacher}|${row.time_raw}`;

    const codeL = pre && row.offHasCode ? pre.codeL : fastLower(row.code);
    const nameL = pre && row.offHasName ? pre.nameL : fastLower(row.name);
    const catNormL = fastLower(catNorm);
    const curCatNormL = fastLower(curNorm);
    const catRawL = fastLower(catRaw);
    const examL = fastLower(row.exam_type);
    const teacherL = pre ? pre.teacherL : fastLower(row.teacher);
    const classNameL = pre ? pre.classNameL : fastLower(row.class_name);
    const adminClassL = pre ? pre.adminClassL : fastLower(row.admin_class);
    const timeRawL = pre ? pre.timeRawL : fastLower(row.time_raw);
    const sourceL = pre && row.offHasSource ? pre.sourceL : fastLower(row.src);
    const locationL = pre ? pre.locationL : fastLower(row.location);
    const curTermL = fastLower(row.cur_term);
    const offTermL = pre ? pre.offTermL : fastLower(row.off_term);
    const termL = row.term === row.off_term ? offTermL : fastLower(row.term);
    const compTermL = fastLower(compTerm);

    const searchText = buildSearchText({
      codeL,
      nameL,
      catNormL,
      curCatNormL,
      catRawL,
      examL,
      teacherL,
      classNameL,
      adminClassL,
      timeRawL,
      sourceL,
      locationL,
      curTermL,
      offTermL,
    });

    const catNormsAllL = effectiveAllCats.map((t) => fastLower(t));

    const crow: CatalogRow = {
      row_id: rows.length + 1,
      key: selKey,
      course_key: row.ck,
      course_code: row.code,
      course_name: row.name,
      credits: row.cred,
      category_norm: catNorm,
      category_raw: catRaw,
      curriculum_category_norm: curNorm,
      category_norms_all: catsAllStr,
      all_categories: effectiveAllCats,
      exam_type: row.exam_type,
      term: row.term,
      curriculum_term: row.cur_term,
      offering_term: row.off_term,
      completed_term: compTerm,
      source: row.src,
      is_completed: isComp,
      has_failed: hasFailed,
      is_in_curriculum: isCur,
      is_required: isReq,
      is_offered_this_term: row.is_off,
      is_online: row.is_onl,
      has_time_info: row.has_time,
      teacher: row.teacher,
      class_name: row.class_name,
      admin_class: row.admin_class,
      time_raw: row.time_raw,
      location: row.location,
      offering_id: row.oid,
      time_parse_status: row.time_status,
      primary_weekday: primaryWd,
      primary_start_period: primarySp,
      slots,
      compact_slots: compactSlots,
      search_text: searchText,
      code_l: codeL,
      name_l: nameL,
      cat_norm_l: catNormL,
      cat_norms_all_l: catNormsAllL,
      cat_raw_l: catRawL,
      source_l: sourceL,
      term_l: termL,
      cur_term_l: curTermL,
      off_term_l: offTermL,
      comp_term_l: compTermL,
      teacher_l: teacherL,
      class_name_l: classNameL,
      admin_class_l: adminClassL,
      location_l: locationL,
      distinct_key: row.code ? row.code : row.name,
      title: row.code ? `${row.code} ${row.name}`.trim() : row.name || "未命名课程",
    };

    rows.push(crow);
    if (row.oid !== null) byOid.set(row.oid, crow);
    bySel.set(selKey, crow);
    if (row.code) {
      let list = byCode.get(row.code);
      if (!list) {
        list = [crow];
        byCode.set(row.code, list);
      } else {
        list.push(crow);
      }
    }
  }

  const schemaWarnings: string[] = [];
  if (
    effectiveOfferings.length === 0 &&
    personal.completed_courses.length === 0 &&
    personal.curriculum_plan.length === 0
  ) {
    schemaWarnings.push("当前未加载公共开课目录，请刷新重试或手动导入课程数据。");
  }

  const filterOptions = buildFilterOptions({
    courses: effectiveCourses,
    completedCourses: resolvedCompleted,
    curriculumPlan: personal.curriculum_plan,
    offerings: effectiveOfferings,
    rows,
    categoryRules: rules,
    dbPath,
    currentTerm,
    schemaWarnings,
  });
  const unfilteredStats = computeDistinctStats(rows);

  const committedRows: CommittedCourseItem[] = [...personal.committed_courses].sort((a, b) => {
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1;
    return a.id - b.id;
  });
  const committedIndexes = buildCommittedIndexes(committedRows);

  const rebuildMs = Math.round((performance.now() - t0) * 100) / 100;

  return {
    db_path: dbPath,
    catalog_hash: publicCatalog?.content_hash ?? "",
    current_term: currentTerm,
    built_at: new Date().toISOString(),
    rebuild_ms: rebuildMs,
    catalog_ready: true,
    rows,
    distinct_courses: distinctCourses.size,
    offerings_indexed: offeringsIndexed,
    by_offering_id: byOid,
    by_selection_key: bySel,
    by_course_code: byCode,
    filter_options: filterOptions,
    unfiltered_stats: unfilteredStats,
    category_rules: rules,
    course_meta: meta,
    courses: effectiveCourses,
    offerings: effectiveOfferings,
    curriculum_plan: personal.curriculum_plan,
    graduation_requirements: personal.graduation_requirements,
    graduation_adjustments: personal.graduation_adjustments,
    completed_courses: resolvedCompleted,
    committed_courses: committedRows,
    committed_terms_by_code: committedIndexes.byCode,
    committed_terms_by_name: committedIndexes.byName,
    committed_terms_summary: committedIndexes.summary,
    missing_tables: [],
    missing_fields: {},
    schema_warnings: schemaWarnings,
  };
}
