import { useId } from "react";
import { Search, X } from "lucide-react";
import { Badge } from "@/components/common";
import { cn } from "@/utils/cn";
import { MANUAL_ICONS } from "./manualContent";
import type { ManualChapterSearchMatch, ManualSectionId } from "./manualTypes";

export interface ManualNavProps {
  query: string;
  onQueryChange: (q: string) => void;
  activeChapterId: ManualSectionId;
  searchMatches: ManualChapterSearchMatch[];
  matchedChapterCount: number;
  totalHitCount: number;
  onSelectChapter: (id: ManualSectionId) => void;
}

export function ManualMobileHeaderNav({
  query,
  onQueryChange,
  activeChapterId,
  searchMatches,
  onSelectChapter,
}: ManualNavProps) {
  const isSearching = query.trim().length > 0;

  return (
    <div className="md:hidden border-b border-line bg-sidebar/80 px-3.5 py-2.5 space-y-2 shrink-0">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
          aria-hidden="true"
        />
        <input
          type="text"
          role="searchbox"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="搜索手册关键词（如 补差、挂科、ics、端口）…"
          aria-label="搜索使用手册关键词"
          className="h-8.5 w-full rounded-lg border border-line-default bg-surface pl-8 pr-7 text-xs text-ink placeholder:text-ink-muted focus:border-accent"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            aria-label="清空手册搜索词"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-muted hover:text-ink"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div
        role="tablist"
        aria-label="使用手册章节导航"
        className="flex items-center gap-1.5 overflow-x-auto custom-scroll pb-0.5"
      >
        {searchMatches.map(({ chapter, matchCount }) => {
          const active = chapter.id === activeChapterId;
          const dimmed = isSearching && matchCount === 0;
          return (
            <button
              key={chapter.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectChapter(chapter.id)}
              className={cn(
                "flex-none inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors",
                active
                  ? "border-accent-border bg-accent-soft text-accent-text"
                  : "border-line bg-surface text-ink-secondary hover:bg-hover hover:text-ink",
                dimmed && "opacity-45",
              )}
            >
              <span className="font-mono text-[10px] opacity-75">{chapter.number}</span>
              <span>{chapter.shortTitle}</span>
              {isSearching && matchCount > 0 && (
                <span className="rounded-full bg-accent text-ink-inverse px-1.5 text-[10px] font-mono tabular-nums">
                  {matchCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ManualDesktopSidebar({
  query,
  onQueryChange,
  activeChapterId,
  searchMatches,
  matchedChapterCount,
  totalHitCount,
  onSelectChapter,
}: ManualNavProps) {
  const searchInputId = useId();
  const isSearching = query.trim().length > 0;

  return (
    <aside
      aria-label="使用手册目录与筛选"
      className="hidden md:flex md:w-64 shrink-0 flex-col border-r border-line bg-sidebar/70 min-h-0"
    >
      <div className="p-3 border-b border-line shrink-0 space-y-1.5">
        <label htmlFor={searchInputId} className="visually-hidden">
          搜索使用手册关键词
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            id={searchInputId}
            type="text"
            role="searchbox"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="检索章节、功能或 FAQ…"
            className="h-8.5 w-full rounded-lg border border-line-default bg-surface pl-8 pr-7 text-xs text-ink placeholder:text-ink-muted focus:border-accent"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              aria-label="清空搜索"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-muted hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        {isSearching && (
          <p
            role="status"
            aria-live="polite"
            className="text-[11px] text-ink-tertiary px-0.5 tabular-nums"
          >
            匹配 <strong className="text-ink">{totalHitCount}</strong> 处（分布于{" "}
            <strong className="text-ink">{matchedChapterCount}</strong> 章）
          </p>
        )}
      </div>

      <nav
        aria-label="使用手册目录"
        className="flex-1 min-h-0 overflow-y-auto custom-scroll p-2.5 space-y-1"
      >
        {searchMatches.map(({ chapter, matchCount }) => {
          const Icon = MANUAL_ICONS[chapter.icon];
          const active = chapter.id === activeChapterId;
          const dimmed = isSearching && matchCount === 0;
          return (
            <button
              key={chapter.id}
              type="button"
              aria-current={active ? "location" : undefined}
              onClick={() => onSelectChapter(chapter.id)}
              className={cn(
                "w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors",
                active
                  ? "bg-accent-soft text-accent-text font-semibold shadow-[inset_0_0_0_1px_var(--accent-border)]"
                  : "text-ink-secondary hover:bg-hover hover:text-ink font-medium",
                dimmed && "opacity-45",
              )}
            >
              <Icon
                className={cn("h-4 w-4 shrink-0", active ? "text-accent" : "text-ink-tertiary")}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-xs leading-snug truncate">
                  <span className="font-mono text-[10px] opacity-70 mr-1">{chapter.number}</span>
                  {chapter.shortTitle}
                </span>
              </span>
              {isSearching && matchCount > 0 && (
                <Badge variant={active ? "accent" : "neutral"} size="xs" className="font-mono">
                  {matchCount}
                </Badge>
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
