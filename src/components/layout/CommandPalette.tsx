import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowRight,
  BookCheck,
  BookOpen,
  BookOpenText,
  CalendarDays,
  Database,
  GraduationCap,
  Info,
  Layers,
  Loader2,
  Moon,
  Plus,
  Redo2,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Undo2,
} from "lucide-react";
import { api } from "@/api/client";
import type { CourseSearchRow } from "@/api/types";
import { Badge, Dialog } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { cn } from "@/utils/cn";
import { formatCredits } from "@/utils/course";

interface CommandItem {
  id: string;
  group: string;
  label: string;
  sublabel?: string;
  badge?: string;
  keywords: string;
  icon: typeof Search;
  action: () => void;
}

export function CommandPalette() {
  const open = usePlannerStore((s) => s.commandPaletteOpen);
  const setOpen = usePlannerStore((s) => s.setCommandPaletteOpen);
  const setWorkspace = usePlannerStore((s) => s.setWorkspace);
  const plans = usePlannerStore((s) => s.plans);
  const activePlanId = usePlannerStore((s) => s.activePlanId);
  const switchPlan = usePlannerStore((s) => s.switchPlan);
  const createPlan = usePlannerStore((s) => s.createPlan);
  const graduationData = usePlannerStore((s) => s.graduationData);
  const jumpToGapFill = usePlannerStore((s) => s.jumpToGapFill);
  const effectiveTheme = usePlannerStore((s) => s.effectiveTheme);
  const setTheme = usePlannerStore((s) => s.setTheme);
  const setNoticeOpen = usePlannerStore((s) => s.setNoticeOpen);
  const openManual = usePlannerStore((s) => s.openManual);
  const setArchiveModalOpen = usePlannerStore((s) => s.setArchiveModalOpen);
  const completedSummary = usePlannerStore((s) => s.completedSummary);
  const committedCount = usePlannerStore((s) => s.committedCourses.length);
  const committedTermsSummary = usePlannerStore((s) => s.committedTermsSummary);
  const totalCommittedAcrossTerms = useMemo(
    () => committedTermsSummary.reduce((sum, item) => sum + item.count, 0),
    [committedTermsSummary],
  );
  const archiveBadgeCount = Math.max(committedCount, totalCommittedAcrossTerms);
  const refreshHealth = usePlannerStore((s) => s.refreshHealth);
  const undo = usePlannerStore((s) => s.undo);
  const redo = usePlannerStore((s) => s.redo);
  const canUndo = usePlannerStore((s) => (s.historyPast[s.activePlanId]?.length ?? 0) > 0);
  const canRedo = usePlannerStore((s) => (s.historyFuture[s.activePlanId]?.length ?? 0) > 0);
  const openCourseDetail = usePlannerStore((s) => s.openCourseDetail);

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [courseHits, setCourseHits] = useState<CourseSearchRow[]>([]);
  const [searchingCourses, setSearchingCourses] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
      setCourseHits([]);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  // Live debounced quick course search when query >= 2 chars
  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2) {
      setCourseHits([]);
      setSearchingCourses(false);
      return;
    }

    const controller = new AbortController();
    setSearchingCourses(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.searchCourses(
          { any_keyword: trimmed, page: 1, page_size: 6 },
          { signal: controller.signal },
        );
        if (!controller.signal.aborted) {
          setCourseHits(res.rows);
          setSearchingCourses(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setCourseHits([]);
          setSearchingCourses(false);
        }
      }
    }, 140);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const closeAndRun = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  const staticCommands = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [
      {
        id: "ws-search",
        group: "工作区跳转",
        label: "前往查选课工作台",
        sublabel: "搜索全校开课与冲突排重",
        keywords: "search 查选课 选课 搜索",
        icon: Search,
        action: () => closeAndRun(() => setWorkspace("search")),
      },
      {
        id: "ws-timetable",
        group: "工作区跳转",
        label: "前往周课表排课",
        sublabel: "查看第 1–16 周课表与 .ics 导出",
        keywords: "timetable 课表 周课表 日历 ics",
        icon: CalendarDays,
        action: () => closeAndRun(() => setWorkspace("timetable")),
      },
      {
        id: "ws-graduation",
        group: "工作区跳转",
        label: "前往毕业学分进度",
        sublabel: "检查各模块学分缺口与手动校准",
        keywords: "graduation 毕业 学分 进度 缺口",
        icon: GraduationCap,
        action: () => closeAndRun(() => setWorkspace("graduation")),
      },
      {
        id: "ws-completed",
        group: "工作区跳转",
        label: "前往已修课程台账 (#completed)",
        sublabel: "查看成绩、标记挂科重修与手动补录课程",
        badge:
          (completedSummary?.failed_count ?? 0) > 0
            ? `${completedSummary?.failed_count} 挂科`
            : undefined,
        keywords: "completed 已修 成绩 挂科 重修 补录",
        icon: BookCheck,
        action: () => closeAndRun(() => setWorkspace("completed")),
      },
      {
        id: "ws-data",
        group: "工作区跳转",
        label: "前往数据管理与快照备份 (#data)",
        sublabel: "个人快照导入导出、Excel 课表导入与本地索引",
        keywords: "data 数据 管理 导入 excel 索引",
        icon: Database,
        action: () => closeAndRun(() => setWorkspace("data")),
      },
    ];

    // Gap-fill quick jumps from graduationData
    for (const req of graduationData?.requirements || []) {
      if (req.remaining_credits > 0) {
        items.push({
          id: `gap-${req.category_norm}`,
          group: "一键补差选课",
          label: `去选「${req.requirement_name}」补差课`,
          sublabel: `还差 ${formatCredits(req.remaining_credits)} 学分 · 自动过滤本学期无冲突未修课`,
          badge: `缺 ${formatCredits(req.remaining_credits)}分`,
          keywords: `补差 缺口 ${req.requirement_name} ${req.category_norm}`,
          icon: Sparkles,
          action: () => closeAndRun(() => jumpToGapFill(req.category_norm)),
        });
      }
    }

    // Plan switching
    for (const p of plans) {
      if (p.id === activePlanId) continue;
      items.push({
        id: `plan-${p.id}`,
        group: "选课方案",
        label: `切换至方案「${p.name}」`,
        sublabel: `${p.selectedCourses.length} 门备选课`,
        keywords: `plan 方案 切换 ${p.name}`,
        icon: Layers,
        action: () => closeAndRun(() => switchPlan(p.id)),
      });
    }
    items.push({
      id: "plan-new",
      group: "选课方案",
      label: "新建空白备选方案",
      sublabel: "创建平行方案对比不同选课组合",
      keywords: "new plan 新建 方案",
      icon: Plus,
      action: () => closeAndRun(() => createPlan()),
    });

    // Quick actions
    items.push(
      {
        id: "act-archive",
        group: "快捷操作",
        label: "结课转入已修课程",
        sublabel: "支持按学期切换，将正式选定课程归档至已修成绩台账并可标记挂科",
        badge: archiveBadgeCount > 0 ? `${archiveBadgeCount} 门待归档` : undefined,
        keywords: "archive 结课 归档 转入 已修 学期",
        icon: Archive,
        action: () => closeAndRun(() => setArchiveModalOpen(true)),
      },
      {
        id: "act-theme",
        group: "快捷操作",
        label: effectiveTheme === "dark" ? "切换为浅色主题" : "切换为深色主题",
        sublabel: "立即切换工作台配色方案",
        keywords: "theme dark light 主题 深色 浅色 夜间",
        icon: effectiveTheme === "dark" ? Sun : Moon,
        action: () => closeAndRun(() => setTheme(effectiveTheme === "dark" ? "light" : "dark")),
      },
      {
        id: "act-manual",
        group: "快捷操作",
        label: "打开使用手册",
        sublabel: "查看 7 章节功能指南、表格导入说明与快捷键速查",
        badge: "v2.2",
        keywords: "manual guide help doc 手册 指南 帮助 教程 文档 常见问题 faq 快捷键",
        icon: BookOpenText,
        action: () => closeAndRun(() => openManual()),
      },
      {
        id: "act-notice",
        group: "快捷操作",
        label: "打开使用须知与免责声明",
        keywords: "notice 须知 声明 帮助",
        icon: Info,
        action: () => closeAndRun(() => setNoticeOpen(true)),
      },
      {
        id: "act-health",
        group: "快捷操作",
        label: "刷新本地浏览器引擎状态",
        keywords: "health refresh 刷新 健康 状态",
        icon: RefreshCw,
        action: () => closeAndRun(() => void refreshHealth()),
      },
    );

    if (canUndo) {
      items.push({
        id: "act-undo",
        group: "快捷操作",
        label: "撤销上一步选课修改",
        badge: "Ctrl+Z",
        keywords: "undo 撤销",
        icon: Undo2,
        action: () => closeAndRun(() => undo()),
      });
    }
    if (canRedo) {
      items.push({
        id: "act-redo",
        group: "快捷操作",
        label: "重做选课修改",
        badge: "Ctrl+Shift+Z",
        keywords: "redo 重做",
        icon: Redo2,
        action: () => closeAndRun(() => redo()),
      });
    }

    return items;
  }, [
    graduationData,
    plans,
    activePlanId,
    effectiveTheme,
    canUndo,
    canRedo,
    setWorkspace,
    jumpToGapFill,
    switchPlan,
    createPlan,
    setTheme,
    setNoticeOpen,
    openManual,
    setArchiveModalOpen,
    completedSummary,
    archiveBadgeCount,
    refreshHealth,
    undo,
    redo,
  ]);

  const visibleItems = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    const matchedStatic = q
      ? staticCommands.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            (item.sublabel || "").toLowerCase().includes(q) ||
            item.keywords.toLowerCase().includes(q),
        )
      : staticCommands;

    const courseItems: CommandItem[] = courseHits.map((row) => ({
      id: `course-${row.key}`,
      group: "实时课程直达",
      label: `${row.course_name} (${row.course_code || "无代码"})`,
      sublabel: `${row.teacher || "教师待定"} · ${row.time_raw || "无固定时间"} · ${row.category_norm || row.category_raw || "未分类"}`,
      badge: `${formatCredits(row.credits)} 分`,
      keywords: "",
      icon: BookOpen,
      action: () => closeAndRun(() => openCourseDetail(row.course_code, row)),
    }));

    return [...courseItems, ...matchedStatic];
  }, [query, staticCommands, courseHits, openCourseDetail]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, courseHits.length]);

  const grouped = useMemo(() => {
    const map = new Map<string, Array<{ item: CommandItem; flatIndex: number }>>();
    visibleItems.forEach((item, idx) => {
      const list = map.get(item.group) || [];
      list.push({ item, flatIndex: idx });
      map.set(item.group, list);
    });
    return Array.from(map.entries());
  }, [visibleItems]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (visibleItems.length > 0 ? (prev + 1) % visibleItems.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        visibleItems.length > 0 ? (prev - 1 + visibleItems.length) % visibleItems.length : 0,
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      visibleItems[activeIndex]?.action();
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      ariaLabel="快捷命令与课程直达面板"
      size="palette"
      hideHeader
    >
      <div className="flex flex-col max-h-[min(72dvh,540px)]">
        {/* Search Input */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-line shrink-0">
          <Search className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入命令、课程名称、代码或教师姓名…"
            aria-label="搜索命令或课程"
            className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          {searchingCourses && (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-accent shrink-0" aria-hidden="true" />
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="关闭命令面板"
            className="rounded border border-line bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-tertiary hover:bg-hover hover:text-ink transition-colors"
          >
            ESC
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto custom-scroll p-2 space-y-3" role="listbox">
          {visibleItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-ink-tertiary">
              没有找到与「{query}」匹配的命令或课程
            </div>
          ) : (
            grouped.map(([group, entries]) => (
              <div key={group} className="space-y-0.5">
                <div className="px-2.5 py-1 text-[11px] font-semibold text-ink-muted">
                  {group}
                </div>
                {entries.map(({ item, flatIndex }) => {
                  const Icon = item.icon;
                  const isActive = flatIndex === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(flatIndex)}
                      onClick={item.action}
                      className={cn(
                        "w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors",
                        isActive
                          ? "bg-accent-soft text-accent-text"
                          : "text-ink hover:bg-hover",
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          isActive ? "text-accent" : "text-ink-tertiary",
                        )}
                        aria-hidden="true"
                      />
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-medium truncate">
                          {item.label}
                        </span>
                        {item.sublabel && (
                          <span className="block text-[11px] text-ink-tertiary truncate">
                            {item.sublabel}
                          </span>
                        )}
                      </span>
                      {item.badge && (
                        <Badge variant={isActive ? "accent" : "neutral"} size="xs">
                          {item.badge}
                        </Badge>
                      )}
                      <ArrowRight
                        className={cn(
                          "h-3.5 w-3.5 shrink-0 transition-opacity",
                          isActive ? "opacity-100 text-accent" : "opacity-0",
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer Hints */}
        <div className="flex items-center justify-between gap-2 px-4 py-2 border-t border-line bg-subtle/50 text-[11px] text-ink-tertiary shrink-0">
          <span className="flex items-center gap-3">
            <span>
              <kbd className="font-mono">↑↓</kbd> 选择
            </span>
            <span>
              <kbd className="font-mono">Enter</kbd> 执行
            </span>
          </span>
          <span>输入 2 字以上即时搜索课程库</span>
        </div>
      </div>
    </Dialog>
  );
}
