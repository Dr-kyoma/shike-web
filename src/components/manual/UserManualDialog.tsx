import { useEffect, useId, useMemo, useRef, useState } from "react";
import { BookOpenText, Info, Search, ShieldCheck, X } from "lucide-react";
import type { WorkspaceId } from "@/api/types";
import { Badge, Button, EmptyState } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { cn } from "@/utils/cn";
import { getChapterById, MANUAL_CHAPTERS, searchManualChapters } from "./manualContent";
import { ManualSectionBody } from "./ManualSectionBody";
import { ManualDesktopSidebar, ManualMobileHeaderNav } from "./ManualSidebarNav";
import type { ManualSectionId } from "./manualTypes";

let cachedSupportsDisplayTransition: boolean | undefined;

function supportsTopLayerExit(): boolean {
  if (typeof window === "undefined") return false;
  if (cachedSupportsDisplayTransition === undefined) {
    if (!window.CSS?.supports?.("transition-behavior", "allow-discrete") || !document.body) {
      cachedSupportsDisplayTransition = false;
    } else {
      const probe = document.createElement("div");
      probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
      document.body.appendChild(probe);
      getComputedStyle(probe).display;
      probe.style.display = "none";
      cachedSupportsDisplayTransition = getComputedStyle(probe).display === "block";
      probe.remove();
    }
  }
  return Boolean(window.CSS?.supports?.("overlay", "auto") && cachedSupportsDisplayTransition);
}

async function animateCloseDialog(dialog: HTMLDialogElement): Promise<void> {
  if (!dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute("data-closing", "");
    const animations = dialog.getAnimations?.({ subtree: true }) ?? [];
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => setTimeout(resolve, 240)),
      ]);
    }
    dialog.removeAttribute("data-closing");
  }
  if (dialog.open) dialog.close();
}

export function UserManualDialog() {
  const open = usePlannerStore((s) => s.manualOpen);
  const manualSection = usePlannerStore((s) => s.manualSection);
  const openManual = usePlannerStore((s) => s.openManual);
  const closeManual = usePlannerStore((s) => s.closeManual);
  const setWorkspace = usePlannerStore((s) => s.setWorkspace);
  const setNoticeOpen = usePlannerStore((s) => s.setNoticeOpen);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const [query, setQuery] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(closeManual);
  closeRef.current = closeManual;

  const activeChapter = useMemo(() => getChapterById(manualSection), [manualSection]);
  const searchMatches = useMemo(() => searchManualChapters(query), [query]);
  const isSearching = query.trim().length > 0;

  const matchedEntries = useMemo(
    () => (isSearching ? searchMatches.filter((m) => m.matchCount > 0) : searchMatches),
    [isSearching, searchMatches],
  );
  const totalHitCount = useMemo(
    () => searchMatches.reduce((sum, m) => sum + m.matchCount, 0),
    [searchMatches],
  );
  const activeMatch = useMemo(
    () =>
      searchMatches.find((m) => m.chapter.id === activeChapter.id) || {
        chapter: activeChapter,
        matchCount: 0,
        matchedSubsectionIds: new Set<string>(),
      },
    [searchMatches, activeChapter],
  );

  // Auto-jump to first matching chapter when active chapter has 0 hits during search
  useEffect(() => {
    if (!open || !isSearching || matchedEntries.length === 0) return;
    if (activeMatch.matchCount === 0) openManual(matchedEntries[0].chapter.id);
  }, [open, isSearching, matchedEntries, activeMatch.matchCount, openManual]);

  // Reset content scroll position on chapter switch
  useEffect(() => {
    if (open && contentScrollRef.current) {
      contentScrollRef.current.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [open, activeChapter.id]);

  // Native <dialog> open/close lifecycle
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      dialog.removeAttribute("data-closing");
      if (!dialog.open) {
        if (typeof dialog.showModal === "function") dialog.showModal();
        else dialog.setAttribute("open", "");
      }
    } else if (dialog.open) {
      void animateCloseDialog(dialog);
    }
  }, [open]);

  // Esc, close event, and fallback light-dismiss when native `closedby` is unsupported
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      closeRef.current();
    };
    const handleCancel = (event: Event) => {
      event.preventDefault();
      closeRef.current();
    };

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("cancel", handleCancel);

    const supportsClosedBy = "closedBy" in HTMLDialogElement.prototype;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const handlePointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) closeRef.current();
      pressedOutside = false;
    };

    if (!supportsClosedBy) {
      dialog.addEventListener("pointerdown", handlePointerDown);
      dialog.addEventListener("pointerup", handlePointerUp);
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("pointerdown", handlePointerDown);
      dialog.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  const currentIdx = MANUAL_CHAPTERS.findIndex((c) => c.id === activeChapter.id);
  const prevChapter = currentIdx > 0 ? MANUAL_CHAPTERS[currentIdx - 1] : null;
  const nextChapter =
    currentIdx >= 0 && currentIdx < MANUAL_CHAPTERS.length - 1
      ? MANUAL_CHAPTERS[currentIdx + 1]
      : null;

  const handleSelectChapter = (id: ManualSectionId) => openManual(id);
  const handleJumpWorkspace = (workspace: WorkspaceId, label: string) => {
    closeManual();
    setWorkspace(workspace);
    pushToast(`已跳转：${label}`, "info", 2200);
  };

  const navProps = {
    query,
    onQueryChange: setQuery,
    activeChapterId: activeChapter.id,
    searchMatches,
    matchedChapterCount: matchedEntries.length,
    totalHitCount,
    onSelectChapter: handleSelectChapter,
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: "any" } as Record<string, string>)}
      style={{
        maxInlineSize: "min(94vw, 56rem)",
        inlineSize: "94vw",
        maxBlockSize: "min(86dvh, 780px)",
        blockSize: "min(86dvh, 760px)",
      }}
      className="planner-dialog"
    >
      {/* Modal Header */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-line bg-elevated shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text border border-accent-border">
            <BookOpenText className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 id={titleId} className="text-[15px] sm:text-base font-bold text-ink truncate">
                拾课 Web 使用手册
              </h1>
              <Badge
                variant="success"
                size="xs"
                icon={<ShieldCheck className="h-3 w-3" aria-hidden="true" />}
                className="hidden sm:inline-flex"
              >
                纯本地零上传
              </Badge>
            </div>
            <p className="text-[11px] text-ink-tertiary truncate">
              7 大章节完整指南 · 支持关键词检索与一键直达工作区
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={closeManual}
          aria-label="关闭使用手册"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-tertiary hover:bg-hover hover:text-ink transition-colors"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Mobile Compact Search + Horizontal Chapter Pills */}
      <ManualMobileHeaderNav {...navProps} />

      {/* Main Two-Column Body */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        <ManualDesktopSidebar {...navProps} />

        <div
          ref={contentScrollRef}
          className="flex-1 min-w-0 min-h-0 overflow-y-auto custom-scroll p-4 sm:p-5 bg-canvas/40"
        >
          {isSearching && matchedEntries.length === 0 ? (
            <EmptyState
              icon={<Search className="h-5 w-5" />}
              title={`未找到与「${query.trim()}」相关的手册内容`}
              description="尝试换个关键词（例如：快照、个人表、冲突、选定、结课、ics、补差、挂科、微信）。"
              action={
                <Button variant="secondary" size="sm" onClick={() => setQuery("")}>
                  清空搜索词
                </Button>
              }
            />
          ) : (
            <div className="space-y-4">
              {isSearching && matchedEntries.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-accent-border bg-accent-soft/35 px-3 py-2 text-xs text-ink-secondary">
                  <span className="font-medium text-accent-text">
                    共找到 {totalHitCount} 处匹配：
                  </span>
                  {matchedEntries.map(({ chapter, matchCount }) => (
                    <button
                      key={chapter.id}
                      type="button"
                      onClick={() => handleSelectChapter(chapter.id)}
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-medium transition-colors",
                        chapter.id === activeChapter.id
                          ? "bg-accent text-ink-inverse"
                          : "bg-surface border border-line text-ink hover:bg-hover",
                      )}
                    >
                      {chapter.number} {chapter.shortTitle} ({matchCount})
                    </button>
                  ))}
                </div>
              )}

              <ManualSectionBody
                chapter={activeChapter}
                query={query}
                matchedSubsectionIds={activeMatch.matchedSubsectionIds}
                prevChapter={prevChapter}
                nextChapter={nextChapter}
                onSelectChapter={handleSelectChapter}
                onJumpWorkspace={handleJumpWorkspace}
              />
            </div>
          )}
        </div>
      </div>

      {/* Modal Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-t border-line bg-subtle/50 shrink-0">
        <button
          type="button"
          onClick={() => {
            closeManual();
            setNoticeOpen(true);
          }}
          className="inline-flex items-center gap-1.5 text-xs text-ink-tertiary hover:text-ink transition-colors"
        >
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
          <span>查看使用须知与免责声明</span>
        </button>

        <Button variant="primary" size="sm" onClick={closeManual}>
          关闭手册
        </Button>
      </div>
    </dialog>
  );
}
