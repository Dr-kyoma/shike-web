import { ArrowLeft, ArrowRight, ArrowUpRight } from "lucide-react";
import type { WorkspaceId } from "@/api/types";
import { Badge, Button } from "@/components/common";
import { cn } from "@/utils/cn";
import {
  HighlightText,
  ManualBadgesBlock,
  ManualCalloutBlock,
  ManualCardsBlock,
  ManualFaqBlock,
  ManualShortcutsBlock,
  ManualStepsBlock,
} from "./ManualBlocks";
import { MANUAL_ICONS } from "./manualContent";
import type { ManualChapter, ManualSectionId } from "./manualTypes";

export interface ManualSectionBodyProps {
  chapter: ManualChapter;
  query: string;
  matchedSubsectionIds: Set<string>;
  prevChapter: ManualChapter | null;
  nextChapter: ManualChapter | null;
  onSelectChapter: (id: ManualSectionId) => void;
  onJumpWorkspace: (workspace: WorkspaceId, label: string) => void;
}

export function ManualSectionBody({
  chapter,
  query,
  matchedSubsectionIds,
  prevChapter,
  nextChapter,
  onSelectChapter,
  onJumpWorkspace,
}: ManualSectionBodyProps) {
  const Icon = MANUAL_ICONS[chapter.icon];
  const isSearching = query.trim().length > 0;

  return (
    <article aria-labelledby={`manual-ch-heading-${chapter.id}`} className="space-y-5">
      {/* Chapter Hero Banner */}
      <header className="rounded-xl border border-line bg-subtle/50 p-4 space-y-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-text border border-accent-border">
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent" size="xs" className="font-mono">
                第 {chapter.number} 章
              </Badge>
              <h2
                id={`manual-ch-heading-${chapter.id}`}
                className="text-base sm:text-lg font-bold tracking-tight text-ink leading-snug"
              >
                <HighlightText text={chapter.title} query={query} />
              </h2>
            </div>
            <p className="text-xs sm:text-[13px] text-ink-secondary leading-relaxed">
              <HighlightText text={chapter.summary} query={query} />
            </p>
          </div>
        </div>

        {chapter.jumps.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line/70">
            <span className="text-[11px] font-medium text-ink-tertiary">前往该功能：</span>
            {chapter.jumps.map((jump) => (
              <Button
                key={`${chapter.id}-${jump.workspace}-${jump.label}`}
                variant="subtle"
                size="xs"
                onClick={() => onJumpWorkspace(jump.workspace, jump.label)}
                rightIcon={<ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {jump.label}
              </Button>
            ))}
          </div>
        )}
      </header>

      {/* Chapter Subsections */}
      <div className="space-y-4">
        {chapter.subsections.map((sub) => {
          const isSubMatched = isSearching && matchedSubsectionIds.has(sub.id);

          return (
            <section
              key={sub.id}
              aria-labelledby={`manual-sub-${sub.id}`}
              className={cn(
                "rounded-xl border p-4 space-y-3 transition-colors",
                isSubMatched
                  ? "border-accent-border bg-accent-soft/20"
                  : "border-line bg-surface",
              )}
            >
              <div className="space-y-1">
                <h3
                  id={`manual-sub-${sub.id}`}
                  className="text-sm font-semibold text-ink leading-snug"
                >
                  <HighlightText text={sub.title} query={query} />
                </h3>
                {sub.description && (
                  <p className="text-xs text-ink-secondary leading-relaxed">
                    <HighlightText text={sub.description} query={query} />
                  </p>
                )}
              </div>

              {sub.steps && sub.steps.length > 0 && (
                <ManualStepsBlock steps={sub.steps} query={query} />
              )}

              {sub.cards && sub.cards.length > 0 && (
                <ManualCardsBlock cards={sub.cards} query={query} />
              )}

              {sub.badges && sub.badges.length > 0 && (
                <ManualBadgesBlock badges={sub.badges} query={query} />
              )}

              {sub.bullets && sub.bullets.length > 0 && (
                <ul className="space-y-1.5 pl-4 list-disc text-xs sm:text-[13px] text-ink-secondary leading-relaxed marker:text-accent">
                  {sub.bullets.map((bullet, idx) => (
                    <li key={idx}>
                      <HighlightText text={bullet} query={query} />
                    </li>
                  ))}
                </ul>
              )}

              {sub.shortcuts && sub.shortcuts.length > 0 && (
                <ManualShortcutsBlock shortcuts={sub.shortcuts} query={query} />
              )}

              {sub.faqs && sub.faqs.length > 0 && (
                <ManualFaqBlock faqs={sub.faqs} query={query} />
              )}

              {sub.callout && <ManualCalloutBlock callout={sub.callout} query={query} />}
            </section>
          );
        })}
      </div>

      {/* Sequential Chapter Navigation */}
      <nav
        aria-label="章节前后翻页"
        className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line"
      >
        {prevChapter ? (
          <Button
            variant="outline"
            size="xs"
            onClick={() => onSelectChapter(prevChapter.id)}
            leftIcon={<ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            {prevChapter.number} {prevChapter.shortTitle}
          </Button>
        ) : (
          <span />
        )}
        {nextChapter && (
          <Button
            variant="subtle"
            size="xs"
            onClick={() => onSelectChapter(nextChapter.id)}
            rightIcon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            下一章：{nextChapter.number} {nextChapter.shortTitle}
          </Button>
        )}
      </nav>
    </article>
  );
}
