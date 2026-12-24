import { useEffect, useState } from "react";
import {
  BookCheck,
  BookOpenText,
  ChevronRight,
  Database,
  Download,
  ExternalLink,
  Info,
  Monitor,
  Moon,
  Share,
  ShieldCheck,
  Smartphone,
  Sun,
} from "lucide-react";
import { Badge, Button, Dialog } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { cn } from "@/utils/cn";
import { detectMobileEnv } from "@/utils/mobileEnv";
import { getPwaStatus, promptPwaInstall, subscribePwaStatus, type PwaStatusSnapshot } from "@/utils/pwa";
import type { ThemeMode } from "@/utils/theme";

const THEME_OPTIONS: Array<{ mode: ThemeMode; label: string; icon: typeof Sun }> = [
  { mode: "light", label: "浅色", icon: Sun },
  { mode: "dark", label: "深色", icon: Moon },
  { mode: "system", label: "跟随系统", icon: Monitor },
];

export function MobileMoreSheet() {
  const open = usePlannerStore((s) => s.mobileMoreOpen);
  const setOpen = usePlannerStore((s) => s.setMobileMoreOpen);
  const workspace = usePlannerStore((s) => s.workspace);
  const setWorkspace = usePlannerStore((s) => s.setWorkspace);
  const completedSummary = usePlannerStore((s) => s.completedSummary);
  const theme = usePlannerStore((s) => s.theme);
  const setTheme = usePlannerStore((s) => s.setTheme);
  const openManual = usePlannerStore((s) => s.openManual);
  const openNotice = usePlannerStore((s) => s.openNotice);
  const health = usePlannerStore((s) => s.health);
  const healthLatencyMs = usePlannerStore((s) => s.healthLatencyMs);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const [pwaStatus, setPwaStatus] = useState<PwaStatusSnapshot>(() => getPwaStatus());
  const env = detectMobileEnv();
  const failedCount = completedSummary?.failed_count ?? 0;

  useEffect(() => subscribePwaStatus(setPwaStatus), []);

  const handleInstallPwa = async () => {
    const outcome = await promptPwaInstall();
    if (outcome === "accepted") {
      pushToast("已添加到主屏幕，下次可直接离线打开拾课", "success");
      setOpen(false);
    } else if (outcome === "unavailable") {
      pushToast("请使用浏览器菜单中的「添加到主屏幕」功能安装", "info");
    }
  };

  const navRowClass = (active: boolean) =>
    cn(
      "w-full flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors min-h-[52px]",
      active
        ? "border-accent-border bg-accent-soft/65 text-accent-text"
        : "border-line bg-surface text-ink hover:bg-hover",
    );

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title="更多功能与设置"
      subtitle="纯本地浏览器引擎 · 个人数据零上传"
      size="sheet"
    >
      <div className="space-y-4">
        {/* Local Engine Status Banner */}
        <div className="flex items-center justify-between gap-2 rounded-xl border border-success-border/70 bg-success-soft/35 px-3.5 py-2.5 text-xs">
          <span className="flex items-center gap-2 font-medium text-success-text min-w-0">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {health
                ? `本地引擎就绪 · ${healthLatencyMs !== null ? `${healthLatencyMs.toFixed(1)} ms` : "离线可用"}`
                : "正在初始化本地引擎…"}
            </span>
          </span>
          <Badge variant="success" size="xs">
            {health?.catalog_rows ? `${health.catalog_rows.toLocaleString()} 条` : "纯本地"}
          </Badge>
        </div>

        {/* Workspace & Utility Entries */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setWorkspace("completed")}
            className={navRowClass(workspace === "completed")}
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-subtle text-accent">
                <BookCheck className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">已修课程台账</span>
                <span className="block text-xs text-ink-tertiary truncate">
                  成绩汇总、挂科标记与手动补录
                </span>
              </span>
            </span>
            <span className="flex items-center gap-1.5 shrink-0">
              {failedCount > 0 && (
                <Badge variant="danger" size="xs" dot>
                  {failedCount} 挂科
                </Badge>
              )}
              <ChevronRight className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setWorkspace("data")}
            className={navRowClass(workspace === "data")}
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-subtle text-accent">
                <Database className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">数据与快照备份</span>
                <span className="block text-xs text-ink-tertiary truncate">
                  一键导出/恢复个人快照、导入 Excel 表格
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => openManual()}
            className={navRowClass(false)}
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-subtle text-accent">
                <BookOpenText className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">使用手册</span>
                <span className="block text-xs text-ink-tertiary truncate">
                  选课排重、快照跨端同步与常见问题
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              openNotice(false);
            }}
            className={navRowClass(false)}
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-subtle text-ink-secondary">
                <Info className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">使用须知与隐私说明</span>
                <span className="block text-xs text-ink-tertiary truncate">
                  本地 IndexedDB 存储与零上传承诺
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
          </button>

          <a
            href="https://github.com/Dr-kyoma/shike-web"
            target="_blank"
            rel="noopener noreferrer"
            className={navRowClass(false)}
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-subtle text-success-text">
                <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">开源可查 · GitHub</span>
                <span className="block text-xs text-ink-tertiary truncate">
                  纯前端本地存储 · 源码与公共课表公开可查
                </span>
              </span>
            </span>
            <ExternalLink className="h-4 w-4 text-ink-muted shrink-0" aria-hidden="true" />
          </a>
        </div>

        {/* Theme Switcher */}
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-ink-secondary px-1">外观主题</div>
          <div
            role="group"
            aria-label="外观主题切换"
            className="grid grid-cols-3 gap-1.5 rounded-xl bg-subtle p-1.5 border border-line"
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
                    "flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-medium transition-all min-h-[44px]",
                    selected
                      ? "bg-surface text-ink shadow-xs border border-line"
                      : "text-ink-tertiary hover:text-ink",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* PWA Install Guidance Card */}
        <div className="rounded-xl border border-line bg-subtle/45 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
              <Smartphone className="h-4 w-4 text-accent" aria-hidden="true" />
              添加到手机桌面（离线 PWA）
            </span>
            {(env.isStandalonePwa || pwaStatus.installed) && (
              <Badge variant="success" size="xs">已安装</Badge>
            )}
          </div>

          {env.isStandalonePwa || pwaStatus.installed ? (
            <p className="text-xs text-ink-secondary leading-relaxed">
              当前已以独立桌面应用模式运行，断网或弱网环境下也可随时查看课表与查选课。
            </p>
          ) : pwaStatus.canInstall ? (
            <div className="space-y-2">
              <p className="text-xs text-ink-secondary leading-relaxed">
                将拾课安装到桌面，像原生 App 一样全屏秒开、离线查课。
              </p>
              <Button
                variant="primary"
                size="sm"
                className="w-full min-h-[44px]"
                onClick={() => void handleInstallPwa()}
                leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
              >
                立即安装到手机桌面
              </Button>
            </div>
          ) : env.isWeChat || env.isQQ ? (
            <p className="text-xs text-ink-secondary leading-relaxed">
              检测到当前在微信/QQ 内打开。建议点击右上角「···」选择「在默认浏览器中打开」，即可支持添加到桌面图标与一键导出 `.ics` 日历。
            </p>
          ) : env.isIOSSafari ? (
            <p className="text-xs text-ink-secondary leading-relaxed flex items-start gap-1.5">
              <Share className="h-3.5 w-3.5 shrink-0 mt-0.5 text-accent" aria-hidden="true" />
              <span>
                在 Safari 底部点击「分享」按钮，向下滑动选择「添加到主屏幕」，即可全屏离线使用。
              </span>
            </p>
          ) : (
            <p className="text-xs text-ink-secondary leading-relaxed">
              在手机浏览器菜单中选择「添加到主屏幕」或「安装应用」，即可像 App 一样秒开与离线查课。
            </p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
