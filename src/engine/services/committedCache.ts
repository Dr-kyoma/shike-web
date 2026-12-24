import type { CommittedCourseItem, CommittedTermSummary } from "@/api/types";
import { candidateNameKeys, cleanText, normalizeCode } from "../domain";
import type { CatalogSnapshot } from "./catalogModels";

const TERM_YEAR_RE = /(20\d{2})/;
const TERM_ORDER_TOKENS: readonly (readonly [string, number])[] = [
  ["第一", 1],
  ["第1", 1],
  ["秋季", 1],
  ["第二", 2],
  ["第2", 2],
  ["春季", 2],
  ["第三", 3],
  ["第3", 3],
  ["夏季", 3],
  ["暑期", 3],
  ["第四", 4],
  ["第4", 4],
];

export type TermSortTuple = readonly [number, number, string];

export function termSortKey(term: string): TermSortTuple {
  const text = cleanText(term);
  const match = TERM_YEAR_RE.exec(text);
  const year = match ? Number.parseInt(match[1], 10) : 9999;
  let sub = 99;
  for (const [token, rank] of TERM_ORDER_TOKENS) {
    if (text.includes(token)) {
      sub = rank;
      break;
    }
  }
  return [year, sub, text] as const;
}

export function compareTerms(a: string, b: string): number {
  const [ya, sa, ta] = termSortKey(a);
  const [yb, sb, tb] = termSortKey(b);
  if (ya !== yb) return ya - yb;
  if (sa !== sb) return sa - sb;
  if (ta < tb) return -1;
  if (ta > tb) return 1;
  return 0;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface CommittedIndexes {
  byCode: Map<string, string[]>;
  byName: Map<string, string[]>;
  summary: CommittedTermSummary[];
}

export function buildCommittedIndexes(
  rows: readonly CommittedCourseItem[],
): CommittedIndexes {
  const codeSets = new Map<string, Set<string>>();
  const nameSets = new Map<string, Set<string>>();
  const termCounts = new Map<string, number>();
  const termCredits = new Map<string, number>();

  const addToMapSet = (map: Map<string, Set<string>>, key: string, term: string): void => {
    let set = map.get(key);
    if (!set) {
      set = new Set<string>();
      map.set(key, set);
    }
    set.add(term);
  };

  for (const item of rows) {
    const term = cleanText(item.term);
    if (term) {
      termCounts.set(term, (termCounts.get(term) ?? 0) + 1);
      termCredits.set(term, (termCredits.get(term) ?? 0) + Number(item.credits ?? 0));
    }

    const codeRaw = cleanText(item.course_code);
    const codeNorm = normalizeCode(codeRaw);
    if (term) {
      if (codeRaw) {
        addToMapSet(codeSets, codeRaw, term);
      }
      if (codeNorm && codeNorm !== codeRaw) {
        addToMapSet(codeSets, codeNorm, term);
      }
      for (const nk of candidateNameKeys(item.course_name)) {
        addToMapSet(nameSets, nk, term);
      }
    }
  }

  const byCode = new Map<string, string[]>();
  for (const [k, v] of codeSets.entries()) {
    byCode.set(k, Array.from(v).sort(compareTerms));
  }

  const byName = new Map<string, string[]>();
  for (const [k, v] of nameSets.entries()) {
    byName.set(k, Array.from(v).sort(compareTerms));
  }

  const summary: CommittedTermSummary[] = Array.from(termCounts.keys())
    .sort(compareTerms)
    .map((term) => ({
      term,
      count: termCounts.get(term) ?? 0,
      total_credits: round2(termCredits.get(term) ?? 0),
    }));

  return { byCode, byName, summary };
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function lookupCommittedTerms(
  snapshot: CatalogSnapshot,
  courseCode: string,
  courseName: string,
): [0 | 1, string] {
  if (snapshot.committed_courses.length === 0) {
    return [0, ""];
  }

  let codeHits: string[] | undefined;
  if (courseCode) {
    codeHits = snapshot.committed_terms_by_code.get(courseCode);
    if (codeHits === undefined) {
      const norm = normalizeCode(courseCode);
      if (norm && norm !== courseCode) {
        codeHits = snapshot.committed_terms_by_code.get(norm);
      }
    }
  }

  let nameHits: string[] | undefined;
  let mergedName: Set<string> | null = null;
  if (courseName) {
    for (const nk of candidateNameKeys(courseName)) {
      const hit = snapshot.committed_terms_by_name.get(nk);
      if (hit && hit.length > 0) {
        if (nameHits === undefined) {
          nameHits = hit;
        } else if (hit !== nameHits) {
          if (mergedName === null) {
            mergedName = new Set(nameHits);
          }
          for (const t of hit) mergedName.add(t);
        }
      }
    }
  }

  if (codeHits === undefined && nameHits === undefined) {
    return [0, ""];
  }

  if (mergedName === null) {
    if (codeHits === undefined) {
      return [1, (nameHits ?? []).join("、")];
    }
    if (nameHits === undefined || arraysEqual(codeHits, nameHits)) {
      return [1, codeHits.join("、")];
    }
  }

  const combined = new Set<string>(codeHits ?? []);
  if (mergedName !== null) {
    for (const t of mergedName) combined.add(t);
  } else if (nameHits !== undefined) {
    for (const t of nameHits) combined.add(t);
  }
  return [1, Array.from(combined).sort(compareTerms).join("、")];
}

export function findMatchingCommittedCourses(
  snapshot: CatalogSnapshot,
  courseCode: string,
  names: Iterable<string>,
): CommittedCourseItem[] {
  if (snapshot.committed_courses.length === 0) {
    return [];
  }

  const code = cleanText(courseCode);
  const codeNorm = normalizeCode(code);
  const targetNks = new Set<string>();
  for (const nm of names) {
    for (const nk of candidateNameKeys(nm)) {
      targetNks.add(nk);
    }
  }

  const matched: CommittedCourseItem[] = [];
  for (const item of snapshot.committed_courses) {
    const itemCode = cleanText(item.course_code);
    const codeMatch = Boolean(
      code &&
        itemCode &&
        (itemCode === code || (codeNorm && normalizeCode(itemCode) === codeNorm)),
    );
    let nameMatch = false;
    if (!codeMatch && targetNks.size > 0) {
      for (const nk of candidateNameKeys(item.course_name)) {
        if (targetNks.has(nk)) {
          nameMatch = true;
          break;
        }
      }
    }
    if (codeMatch || nameMatch) {
      matched.push({ ...item });
    }
  }

  matched.sort((a, b) => {
    const cmp = compareTerms(a.term, b.term);
    if (cmp !== 0) return cmp;
    return a.id - b.id;
  });

  return matched;
}
