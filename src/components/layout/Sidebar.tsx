import {
  BookCheck,
  BookOpenCheck,
  BookOpenText,
  CalendarDays,
  Database,
  ExternalLink,
  GraduationCap,
  Info,
  Monitor,
  Moon,
  RefreshCw,
  Search,
  Sun,
} from "lucide-react";
import type { WorkspaceId } from "@/api/types";
import { Badge, Tooltip } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { cn } from "@/utils/cn";
import { formatCredits } from "@/utils/course";
import type { ThemeMode } from "@/utils/theme";

const NAV_ITEMS: Array<{
  id: WorkspaceId;
  label: string;
  desc: string;
  icon: typeof Search;
}> = [
  { id: "search", label: "查选课", desc: "全量毫秒检索与冲突过滤", icon: Search },
  { id: "timetable", label: "周课表", desc: "16周交互排课与日历导出", icon: CalendarDays },
  { id: "graduation", label: "毕业进度", desc: "学分缺口与一键补差选课", icon: GraduationCap },
  { id: "completed", label: "已修课程", desc: "成绩台账、挂科标记与补录", icon: BookCheck },
  { id: "data", label: "数据管理", desc: "快照同步、Excel 与索引", icon: Database },
];

const THEME_OPTIONS: Array<{ mode: ThemeMode; label: string; icon: typeof Sun }> = [
  { mode: "light", label: "浅色", icon: Sun },
  { mode: "dark", label: "深色", icon: Moon },
  { mode: "system", label: "自动", icon: Monitor },
];

export function Sidebar() {
  const workspace = usePlannerStore((s) => s.workspace);
  const setWorkspace = usePlannerStore((s) => s.setWorkspace);
  const health = usePlannerStore((s) => s.health);
  const healthLatencyMs = usePlannerStore((s) => s.healthLatencyMs);
  const healthError = usePlannerStore((s) => s.healthError);
  const refreshHealth = usePlannerStore((s) => s.refreshHealth);
  const theme = usePlannerStore((s) => s.theme);
  const setTheme = usePlannerStore((s) => s.setTheme);
  const openNotice = usePlannerStore((s) => s.openNotice);
  const openManual = usePlannerStore((s) => s.openManual);
  const plans = usePlannerStore((s) => s.plans);
  const activePlanId = usePlannerStore((s) => s.activePlanId);
  const timetableData = usePlannerStore((s) => s.timetableData);
  const graduationData = usePlannerStore((s) => s.graduationData);
  const completedSummary = usePlannerStore((s) => s.completedSummary);

  const activePlan = plans.find((p) => p.id === activePlanId) || plans[0];
  const timetableCount = activePlan.timetableCourses.length;
  const conflictCount = timetableData?.summary?.conflicts ?? 0;
  const remainingGap = graduationData?.summary?.total_remaining_credits;
  const failedCount = completedSummary?.failed_count ?? 0;

  const isHealthy = Boolean(health?.ok && health?.db_exists && !healthError);
  const hasWarnings = Boolean(health && (health.warnings?.length || !health.catalog_ready));

  const statusTone = healthError
    ? "danger"
    : !health
      ? "neutral"
      : !isHealthy
        ? "warning"
        : hasWarnings
          ? "warning"
          : "success";

  const statusText = healthError
    ? "本地引擎异常"
    : !health
      ? "本地引擎初始化…"
      : !health.db_exists
        ? "等待加载目录"
        : healthLatencyMs !== null
          ? `本地引擎就绪 · ${healthLatencyMs.toFixed(1)} ms`
          : "本地引擎就绪 · 离线可用";

  const statusTooltip = healthError
    ? `初始化异常：${healthError}\n点击重试`
    : health
      ? `纯浏览器本地引擎（离线可用 · 零云端上传）\n索引记录：${health.catalog_rows.toLocaleString()} 条\n当前学期：${health.current_term || "未设置"}\n版本：v${health.version || "2.3.0"}`
      : "正在加载本地 IndexedDB 课程目录与位掩码引擎";

  return (
    <aside
      aria-label="主导航栏"
      className={cn(
        "no-print hidden lg:flex flex-col border-r border-line bg-sidebar shrink-0",
        "w-[var(--sidebar-width)] select-none",
      )}
    >
      {/* Brand Header */}
      <div className="flex items-center justify-between gap-2 h-[var(--topbar-height)] px-4 border-b border-line shrink-0">
        <button
          type="button"
          onClick={() => setWorkspace("search")}
          className="flex items-center gap-2.5 min-w-0 text-left group"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-ink-inverse shadow-xs transition-transform group-hover:scale-[1.03]">
            <BookOpenCheck className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-1.5">
              <span className="text-[15px] font-bold tracking-tight text-ink">拾课</span>
              <span className="rounded px-1 py-0.25 text-[10px] font-semibold font-mono bg-accent-soft text-accent-text border border-accent-border">
                v2.3
              </span>
            </span>
            <span className="block text-[11px] text-ink-tertiary truncate leading-tight">
              纯本地选课工作台
            </span>
          </span>
        </button>
      </div>

      {/* Workspace Navigation */}
      <nav aria-label="主工作区" className="flex-1 overflow-y-auto custom-scroll p-3 space-y-1">
        <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
          工作区
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = workspace === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => setWorkspace(item.id)}
              className={cn(
                "w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-150",
                active
                  ? "bg-accent-soft text-accent-text font-semibold shadow-[inset_0_0_0_1px_var(--accent-border)]"
                  : "text-ink-secondary hover:bg-hover hover:text-ink font-medium",
              )}
            >
              <Icon
                className={cn("h-4 w-4 shrink-0", active ? "text-accent" : "text-ink-tertiary")}
                aria-hidden="true"
              />
              <span className="flex-1 min-w-0">
                <span className="block text-[13px] leading-tight">{item.label}</span>
                <span
                  className={cn(
                    "block text-[11px] font-normal truncate mt-0.5",
                    active ? "text-accent-text/80" : "text-ink-muted",
                  )}
                >
                  {item.desc}
                </span>
              </span>

              {item.id === "timetable" && timetableCount > 0 && (
                <Badge
                  variant={conflictCount > 0 ? "danger" : active ? "accent" : "neutral"}
                  size="xs"
                  dot={conflictCount > 0}
                >
                  {timetableCount}
                </Badge>
              )}

              {item.id === "graduation" &&
                typeof remainingGap === "number" &&
                remainingGap > 0 && (
                  <Badge variant="warning" size="xs">
                    缺{formatCredits(remainingGap)}
                  </Badge>
                )}

              {item.id === "completed" && failedCount > 0 && (
                <Badge variant="danger" size="xs" dot>
                  {failedCount} 挂科
                </Badge>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Utility Panel */}
      <div className="p-3 border-t border-line space-y-2.5 shrink-0 bg-surface/40">
        {/* Local Engine Health & Offline Pill */}
        <Tooltip content={statusTooltip} side="top" className="w-52">
          <button
            type="button"
            onClick={() => void refreshHealth()}
            className="w-full flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-left transition-colors hover:border-line-default hover:bg-hover/60"
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className={cn(
                  "h-2 w-2 rounded-full shrink-0",
                  statusTone === "success" && "bg-success",
                  statusTone === "warning" && "bg-warning",
                  statusTone === "danger" && "bg-danger",
                  statusTone === "neutral" && "bg-ink-muted",
                )}
                aria-hidden="true"
              />
              <span className="text-[11.5px] font-medium text-ink truncate tabular-nums">
                {statusText}
              </span>
            </span>
            <RefreshCw className="h-3 w-3 shrink-0 text-ink-muted" aria-hidden="true" />
          </button>
        </Tooltip>

        {/* 3-State Theme Switcher */}
        <div
          role="group"
          aria-label="外观主题"
          className="grid grid-cols-3 gap-1 rounded-lg bg-subtle p-1 border border-line/70"
        >
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const selected = theme === opt.mode;
            return (
              <button
                key={opt.mode}
                type="button"
                aria-pressed={selected}
                onClick={() => setTheme(opt.mode)}
                className={cn(
                  "flex items-center justify-center gap-1 rounded-md py-1 text-[11px] font-medium transition-all",
                  selected
                    ? "bg-surface text-ink shadow-xs border border-line"
                    : "text-ink-tertiary hover:text-ink",
                )}
              >
                <Icon className="h-3 w-3" aria-hidden="true" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Manual & Notice Triggers */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => openManual()}
            className="w-full flex items-center justify-between rounded-lg border border-accent-border/70 bg-accent-soft/55 px-2.5 py-1.5 text-xs font-medium text-accent-text hover:bg-accent-soft transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <BookOpenText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>使用手册</span>
            </span>
            <span className="rounded px-1 py-0.25 font-mono text-[10px] bg-surface/80 text-accent-text border border-accent-border/50">
              指南
            </span>
          </button>

          <button
            type="button"
            onClick={() => openNotice(false)}
            className="w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-ink-tertiary hover:bg-hover hover:text-ink transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>隐私说明与须知</span>
            </span>
            <span className="font-mono text-[10px] text-ink-muted">Ctrl+K</span>
          </button>

          <a
            href="https://github.com/Dr-kyoma/shike-web"
            target="_blank"
            rel="noopener noreferrer"
            className="block w-full rounded-lg border border-line/80 bg-surface/80 px-2.5 py-1.5 text-left transition-colors hover:border-line-default hover:bg-hover/60"
          >
            <span className="flex items-center justify-between gap-1.5 text-xs font-medium text-ink-secondary">
              <span>开源可查 · GitHub</span>
              <ExternalLink className="h-3 w-3 shrink-0 text-ink-muted" aria-hidden="true" />
            </span>
            <span className="block text-[10px] text-ink-muted leading-snug mt-0.5 truncate">
              纯前端本地存储 · 源码与公共课表公开可查
            </span>
          </a>
        </div>
      </div>
    </aside>
  );
}
