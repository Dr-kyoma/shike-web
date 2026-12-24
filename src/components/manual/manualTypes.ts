import type { WorkspaceId } from "@/api/types";

export type ManualSectionId =
  | "quickstart"
  | "data-import"
  | "search-filter"
  | "plans-commit"
  | "timetable"
  | "graduation-completed"
  | "shortcuts-faq";

export type ManualTone = "accent" | "success" | "info" | "warning" | "danger" | "neutral";

export type ManualIconKey =
  | "rocket"
  | "database"
  | "search"
  | "layers"
  | "calendar"
  | "graduation"
  | "keyboard";

export interface ManualJumpAction {
  label: string;
  workspace: WorkspaceId;
  description?: string;
}

export interface ManualBadgeItem {
  label: string;
  tone: ManualTone;
  meaning: string;
}

export interface ManualFeatureCard {
  title: string;
  tag?: string;
  tone?: ManualTone;
  description: string;
}

export interface ManualStepItem {
  step: string;
  title: string;
  detail: string;
}

export interface ManualCallout {
  tone: "info" | "tip" | "warning" | "success";
  title: string;
  body: string;
}

export interface ManualShortcutItem {
  keys: string[];
  action: string;
  scope: string;
}

export interface ManualFaqItem {
  question: string;
  answer: string;
}

export interface ManualSubsection {
  id: string;
  title: string;
  description?: string;
  bullets?: string[];
  steps?: ManualStepItem[];
  cards?: ManualFeatureCard[];
  badges?: ManualBadgeItem[];
  callout?: ManualCallout;
  shortcuts?: ManualShortcutItem[];
  faqs?: ManualFaqItem[];
}

export interface ManualChapter {
  id: ManualSectionId;
  number: string;
  title: string;
  shortTitle: string;
  summary: string;
  icon: ManualIconKey;
  keywords: string[];
  jumps: ManualJumpAction[];
  subsections: ManualSubsection[];
}

export interface ManualChapterSearchMatch {
  chapter: ManualChapter;
  matchCount: number;
  matchedSubsectionIds: Set<string>;
}
