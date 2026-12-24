import { useEffect, useState } from "react";
import {
  BookOpenCheck,
  CalendarRange,
  CircleHelp,
  Command,
  Loader2,
  Search,
  ShoppingBag,
} from "lucide-react";
import type { WorkspaceId } from "@/api/types";
import { Badge } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { cn } from "@/utils/cn";
import { computeUniqueCredits, formatCredits } from "@/utils/course";

const WORKSPACE_META: Record<WorkspaceId, { title: string; subtitle: string }> = {
  search: { title: "查选课", subtitle: "毫秒级纯本地检索 · 实时时间冲突排重" },
  timetable: { title: "周课表", subtitle: "第 1–16 周排课视图 · 按日/全周切换与日历导出" },
  graduation: { title: "毕业学分进度", subtitle: "各板块学分缺口统计 · 手动校准与一键补差" },
  completed: { title: "已修课程", subtitle: "全学期成绩台账 · 挂科重修标记与手动补录" },
  data: { title: "数据与快照", subtitle: "纯本地 IndexedDB · 个人快照同步与 Excel 导入" },
};

export function Topbar() {
  const workspace = usePlannerStore((s) => s.workspace);
  const terms = usePlannerStore((s) => s.terms);
  const currentTerm = usePlannerStore((s) => s.currentTerm);
  const switchTerm = usePlannerStore((s) => s.switchTerm);
  const setCommandPaletteOpen = usePlannerStore((s) => s.setCommandPaletteOpen);
  const openManual = usePlannerStore((s) => s.openManual);
  const setSelectedRailOpen = usePlannerStore((s) => s.setSelectedRailOpen);
  const plans = usePlannerStore((s) => s.plans);
  const activePlanId = usePlannerStore((s) => s.activePlanId);
  const timetableData = usePlannerStore((s) => s.timetableData);
  const committedTermsSummary = usePlannerStore((s) => s.committedTermsSummary);

  const [switchingTerm, setSwitchingTerm] = useState(false);

  // Global `/` shortcut: focus course search input (or open Command Palette on other workspaces)
  useEffect(() => {
    const handleSlashKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const state = usePlannerStore.getState();
      if (state.noticeOpen && state.noticeMandatory) {
        e.preventDefault();
        return;
      }
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector("dialog[open]")) return;
      e.preventDefault();
      const searchInput = document.getElementById("workspace-search-input");
      if (searchInput instanceof HTMLInputElement) {
        searchInput.focus();
        searchInput.select();
      } else {
        usePlannerStore.getState().setCommandPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", handleSlashKey);
    return () => window.removeEventListener("keydown", handleSlashKey);
  }, []);

  const activePlan = plans.find((p) => p.id === activePlanId) || plans[0];
  const selectedCount = activePlan.selectedCourses.length;
  const totalCredits = computeUniqueCredits(activePlan.selectedCourses);
  const hasConflicts = (timetableData?.summary?.conflicts ?? 0) > 0;
  const otherTermsCommittedCount = committedTermsSummary
    .filter((item) => item.term !== currentTerm && item.count > 0)
    .reduce((sum, item) => sum + item.count, 0);
  const meta = WORKSPACE_META[workspace];

  const handleTermChange = async (nextTerm: string) => {
    setSwitchingTerm(true);
    try {
      await switchTerm(nextTerm);
    } finally {
      setSwitchingTerm(false);
    }
  };

  return (
    <header className="no-print mobile-safe-top sticky top-0 z-30 border-b border-line glass-surface shrink-0">
      <div className="flex min-h-[var(--topbar-height)] items-center justify-between gap-2 sm:gap-3 px-3 sm:px-4">
        {/* Left: Compact brand mark on mobile + Workspace Title */}
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="flex lg:hidden h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent text-ink-inverse shadow-xs"
          >
            <BookOpenCheck className="h-4 w-4" />
          </span>

          <div className="min-w-0">
            <h1 className="text-[15px] font-semibold tracking-tight text-ink truncate leading-tight">
              {meta.title}
            </h1>
            <p className="hidden sm:block text-[11px] text-ink-tertiary truncate leading-tight mt-0.5">
              {meta.subtitle}
            </p>
          </div>
        </div>

        {/* Right: Term Switcher + Command Palette Trigger + Desktop Manual / Tablet Cart */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Quick Command Palette Trigger */}
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            aria-label="打开快捷命令与搜索面板 (Ctrl+K)"
            className={cn(
              "inline-flex items-center gap-2 h-9 w-9 sm:h-8.5 sm:w-52 md:w-64 justify-center sm:justify-between rounded-lg border border-line-default bg-surface px-0 sm:px-2.5 text-xs text-ink-tertiary",
              "transition-colors hover:border-line-strong hover:text-ink hover:bg-hover/40",
            )}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
              <span className="hidden sm:inline truncate">搜课程、切换方案或补差…</span>
            </span>
            <kbd className="hidden md:inline-flex items-center gap-0.5 rounded border border-line bg-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-secondary shrink-0">
              <Command className="h-2.5 w-2.5" aria-hidden="true" />
              <span>K</span>
            </kbd>
          </button>

          {/* Term Switcher */}
          <div className="relative flex items-center">
            <span
              className="pointer-events-none absolute left-2 sm:left-2.5 text-ink-muted"
              aria-hidden="true"
            >
              {switchingTerm ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
              ) : (
                <CalendarRange className="h-3.5 w-3.5" />
              )}
            </span>
            <select
              aria-label="切换当前选课学期"
              disabled={switchingTerm || terms.length === 0}
              value={currentTerm}
              onChange={(e) => void handleTermChange(e.target.value)}
              className={cn(
                "h-9 sm:h-8.5 rounded-lg border border-line-default bg-surface pl-7 pr-2 sm:pl-8 sm:pr-3 text-xs font-medium text-ink",
                "max-w-[132px] sm:max-w-[210px] truncate transition-colors hover:border-line-strong disabled:opacity-60",
              )}
            >
              {terms.length === 0 ? (
                <option value="">{currentTerm || "加载学期…"}</option>
              ) : (
                <>
                  {currentTerm && !terms.includes(currentTerm) && (
                    <option value={currentTerm}>{currentTerm}</option>
                  )}
                  {terms.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>

          {/* Built-in User Manual Trigger (hidden on < sm since MobileMoreSheet has it) */}
          <button
            type="button"
            onClick={() => openManual()}
            aria-label="打开使用手册"
            title="打开拾课使用手册"
            className={cn(
              "hidden sm:inline-flex items-center justify-center gap-1.5 h-8.5 rounded-lg border border-line-default bg-surface px-2.5 text-xs font-medium text-ink-secondary",
              "transition-colors hover:border-accent-border hover:bg-accent-soft/60 hover:text-accent-text",
            )}
          >
            <CircleHelp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">手册</span>
          </button>

          {/* Tablet (lg..xl) Selected Cart Rail Trigger — mobile (< lg) uses bottom tab bar */}
          {workspace !== "data" && (
            <button
              type="button"
              onClick={() => setSelectedRailOpen(true)}
              aria-label={`打开备选方案面板，当前已选 ${selectedCount} 门课`}
              className={cn(
                "hidden lg:inline-flex xl:hidden items-center gap-1.5 h-8.5 rounded-lg border px-2.5 text-xs font-medium transition-colors",
                hasConflicts
                  ? "border-danger-border bg-danger-soft text-danger-text"
                  : "border-line-default bg-surface text-ink hover:bg-hover",
              )}
            >
              <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[72px]">{activePlan.name}</span>
              <Badge
                variant={
                  hasConflicts
                    ? "danger"
                    : selectedCount === 0 && otherTermsCommittedCount > 0
                      ? "info"
                      : "accent"
                }
                size="xs"
              >
                {selectedCount === 0 && otherTermsCommittedCount > 0
                  ? `待归档 ${otherTermsCommittedCount}`
                  : `${selectedCount} · ${formatCredits(totalCredits)}分`}
              </Badge>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
