import {
  CalendarDays,
  Database,
  GraduationCap,
  Keyboard,
  Layers,
  Rocket,
  Search,
} from "lucide-react";
import { MANUAL_CHAPTERS_PART_1 } from "./manualChaptersPart1";
import { MANUAL_CHAPTERS_PART_2 } from "./manualChaptersPart2";
import type {
  ManualChapter,
  ManualChapterSearchMatch,
  ManualIconKey,
  ManualSectionId,
  ManualSubsection,
} from "./manualTypes";

export const MANUAL_CHAPTERS: ManualChapter[] = [
  ...MANUAL_CHAPTERS_PART_1,
  ...MANUAL_CHAPTERS_PART_2,
];

export const MANUAL_ICONS: Record<ManualIconKey, typeof Rocket> = {
  rocket: Rocket,
  database: Database,
  search: Search,
  layers: Layers,
  calendar: CalendarDays,
  graduation: GraduationCap,
  keyboard: Keyboard,
};

export function isManualSectionId(value: string): value is ManualSectionId {
  return MANUAL_CHAPTERS.some((chapter) => chapter.id === value);
}

export function getChapterById(id: string): ManualChapter {
  return MANUAL_CHAPTERS.find((chapter) => chapter.id === id) || MANUAL_CHAPTERS[0];
}

function collectSubsectionTexts(sub: ManualSubsection): string[] {
  const texts: string[] = [sub.title];
  if (sub.description) texts.push(sub.description);
  if (sub.bullets) texts.push(...sub.bullets);
  if (sub.steps) {
    for (const s of sub.steps) {
      texts.push(s.title, s.detail);
    }
  }
  if (sub.cards) {
    for (const c of sub.cards) {
      texts.push(c.title, c.tag || "", c.description);
    }
  }
  if (sub.badges) {
    for (const b of sub.badges) {
      texts.push(b.label, b.meaning);
    }
  }
  if (sub.callout) {
    texts.push(sub.callout.title, sub.callout.body);
  }
  if (sub.shortcuts) {
    for (const sc of sub.shortcuts) {
      texts.push(sc.keys.join("+"), sc.action, sc.scope);
    }
  }
  if (sub.faqs) {
    for (const faq of sub.faqs) {
      texts.push(faq.question, faq.answer);
    }
  }
  return texts;
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  const lower = haystack.toLowerCase();
  let count = 0;
  let pos = 0;
  while ((pos = lower.indexOf(needle, pos)) !== -1) {
    count += 1;
    pos += needle.length;
  }
  return count;
}

export function searchManualChapters(rawQuery: string): ManualChapterSearchMatch[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return MANUAL_CHAPTERS.map((chapter) => ({
      chapter,
      matchCount: 0,
      matchedSubsectionIds: new Set<string>(),
    }));
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const results: ManualChapterSearchMatch[] = [];

  for (const chapter of MANUAL_CHAPTERS) {
    let totalMatches = 0;
    const matchedSubsectionIds = new Set<string>();

    const headerBlob = [chapter.title, chapter.shortTitle, chapter.summary, ...chapter.keywords].join(" ");
    for (const token of tokens) {
      totalMatches += countOccurrences(headerBlob, token);
    }

    for (const sub of chapter.subsections) {
      const subBlob = collectSubsectionTexts(sub).join(" ");
      let subHits = 0;
      for (const token of tokens) {
        subHits += countOccurrences(subBlob, token);
      }
      if (subHits > 0) {
        matchedSubsectionIds.add(sub.id);
        totalMatches += subHits;
      }
    }

    // Ensure every token appears somewhere in this chapter (AND semantics for multi-word queries)
    const fullChapterText = [headerBlob, ...chapter.subsections.flatMap(collectSubsectionTexts)]
      .join(" ")
      .toLowerCase();
    const allTokensPresent = tokens.every((token) => fullChapterText.includes(token));

    results.push({
      chapter,
      matchCount: allTokensPresent ? totalMatches : 0,
      matchedSubsectionIds: allTokensPresent ? matchedSubsectionIds : new Set<string>(),
    });
  }

  return results;
}
