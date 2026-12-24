import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  FileText,
  FolderSync,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  UserCheck,
  X,
} from "lucide-react";
import { api } from "@/api/client";
import type { DatabaseStatsData, ImportStatusData, WebStorageSummary } from "@/api/types";
import { Badge, Button, Card } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { cn } from "@/utils/cn";
import { copyText } from "@/utils/export";
import { ImportReportTab } from "./ImportReportTab";
import { InitImportTab } from "./InitImportTab";
import { PersonalImportTab } from "./PersonalImportTab";
import { PublicTermImportTab } from "./PublicTermImportTab";
import { SnapshotBackupCard } from "./SnapshotBackupCard";
import { TermsIndexTab } from "./TermsIndexTab";

type DataTabId = "personal" | "public" | "init" | "terms" | "report";

export function DataManagementView() {
  const health = usePlannerStore((s) => s.health);
  const terms = usePlannerStore((s) => s.terms);
  const termDetails = usePlannerStore((s) => s.termDetails);
  const currentTerm = usePlannerStore((s) => s.currentTerm);
  const setWorkspace = usePlannerStore((s) => s.setWorkspace);
  const refreshHealth = usePlannerStore((s) => s.refreshHealth);
  const notifyDatabaseMutated = usePlannerStore((s) => s.notifyDatabaseMutated);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const [activeTab, setActiveTab] = useState<DataTabId>("personal");
  const [stats, setStats] = useState<DatabaseStatsData | null>(null);
  const [storageSummary, setStorageSummary] = useState<WebStorageSummary | null>(null);
  const [importStatus, setImportStatus] = useState<ImportStatusData | null>(null);
  const [reportText, setReportText] = useState("");
  const [metaLoading, setMetaLoading] = useState(false);
  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const loadDataMeta = useCallback(async () => {
    setMetaLoading(true);
    try {
      const [statsRes, statusRes, reportRes, storageRes] = await Promise.allSettled([
        api.getStats(),
        api.getImportStatus(),
        api.getImportReport(),
        api.getStorageSummary(),
      ]);
      if (statsRes.status === "fulfilled") setStats(statsRes.value.data);
      if (statusRes.status === "fulfilled") setImportStatus(statusRes.value.data);
      if (reportRes.status === "fulfilled") {
        setReportText(reportRes.value.report || "");
      } else {
        setReportText("");
      }
      if (storageRes.status === "fulfilled") setStorageSummary(storageRes.value);
    } finally {
      setMetaLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDataMeta();
  }, [loadDataMeta]);

  const handleOperationSuccess = async (status: ImportStatusData | null, message: string) => {
    if (status) setImportStatus(status);
    setBanner({ kind: "success", text: message });
    pushToast(message, "success");
    await notifyDatabaseMutated();
    await loadDataMeta();
  };

  const handleOperationError = (message: string, status?: ImportStatusData | null) => {
    if (status) setImportStatus(status);
    setBanner({ kind: "error", text: message });
    pushToast(message, "error");
  };

  const handleCopyHealthSummary = async () => {
    if (!health) {
      pushToast("尚未读取到本地引擎状态", "warning");
      return;
    }
    const lines = [
      "拾课 Web 纯本地浏览器引擎状态",
      `引擎模式：纯前端浏览器本地运行（IndexedDB · 零云端上传）`,
      `当前学期：${health.current_term || "未设置"}`,
      `高速检索索引：${health.catalog_ready ? `${health.catalog_rows} 行` : "构建中"}`,
      storageSummary
        ? `公共开课：${storageSummary.counts.public_offerings} 条 | 个人已修：${storageSummary.counts.completed_courses} 门 | 在修选定：${storageSummary.counts.committed_courses} 门`
        : "",
      `告警：${health.warnings.join("；") || "无"}`,
    ].filter(Boolean);
    const ok = await copyText(lines.join("\n"));
    pushToast(ok ? "已复制本地引擎状态摘要" : "复制失败", ok ? "success" : "error");
  };

  const tabs: Array<{ id: DataTabId; label: string; icon: React.ReactNode }> = [
    { id: "personal", label: "个人/专业表", icon: <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: "public", label: "公共学期表", icon: <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: "init", label: "5表完整导入", icon: <Database className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: "terms", label: "学期与本地清理", icon: <FolderSync className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: "report", label: "统计与校验报告", icon: <FileText className="h-3.5 w-3.5" aria-hidden="true" /> },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let next = idx;
    if (e.key === "ArrowRight") next = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else return;
    e.preventDefault();
    setActiveTab(tabs[next].id);
    tabRefs.current[next]?.focus();
  };

  const engineState = !health
    ? { label: "初始化中", variant: "neutral" as const }
    : health.ok
      ? { label: "本地引擎就绪", variant: "success" as const }
      : { label: "需要检查", variant: "warning" as const };

  return (
    <div className="space-y-4">
      {/* Top Engine Summary Card */}
      <Card elevated padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-text border border-accent-border">
              <HardDrive className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-bold text-ink">数据管理与快照备份中心</h1>
                <Badge variant={engineState.variant} size="xs" dot>
                  {engineState.label}
                </Badge>
              </div>
              <p className="text-xs text-ink-tertiary truncate mt-0.5">
                内置预置公共课表 · 当前学期：{currentTerm || "加载中"} · 本地高速索引{" "}
                {(health?.catalog_rows ?? 0).toLocaleString()} 行
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant="secondary"
              size="xs"
              onClick={handleCopyHealthSummary}
              leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              复制状态
            </Button>
            <Button
              variant="secondary"
              size="xs"
              loading={metaLoading}
              onClick={() => {
                void refreshHealth();
                void loadDataMeta();
              }}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              刷新
            </Button>
            <Button
              variant="primary"
              size="xs"
              onClick={() => setWorkspace("search")}
              leftIcon={<ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              返回查课
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-success-border/70 bg-success-soft/35 px-3.5 py-2.5 text-xs">
          <span className="flex items-start sm:items-center gap-2 text-success-text leading-relaxed min-w-0">
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
            <span>
              个人成绩单、培养方案与选课方案 <strong>100% 留存当前设备浏览器本地，零云端上传</strong>；全部源码与预置公共课表公开可查。
            </span>
          </span>
          <a
            href="https://github.com/Dr-kyoma/shike-web"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-success-border bg-surface px-2.5 py-1.5 text-xs font-medium text-success-text hover:bg-success-soft transition-colors whitespace-nowrap shrink-0"
          >
            <span>核查公开源码仓库 (GitHub)</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>

        {health && health.warnings.length > 0 && (
          <div className="rounded-lg border border-warning-border bg-warning-soft/50 px-3 py-2 text-xs text-warning-text">
            {health.warnings.join("；")}
          </div>
        )}
      </Card>

      {/* Prominent Universal Personal Snapshot Backup & Restore Card */}
      <SnapshotBackupCard
        storageSummary={storageSummary}
        onImported={(message) => handleOperationSuccess(null, message)}
        onError={(message) => handleOperationError(message)}
      />

      {/* Operation Result Banner */}
      {banner && (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs",
            banner.kind === "success"
              ? "border-success-border bg-success-soft/60 text-success-text"
              : "border-danger-border bg-danger-soft/60 text-danger-text",
          )}
        >
          <span className="flex items-center gap-2 font-medium">
            {banner.kind === "success" && (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            {banner.text}
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="关闭操作提示"
            className="rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Accessible Single-Row Horizontally Scrollable Tablist */}
      <div
        role="tablist"
        aria-label="数据管理操作分类"
        className="chip-scroller gap-1 border-b border-line"
      >
        {tabs.map((tab, idx) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`data-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={cn(
                "relative flex-none inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap transition-colors min-h-[42px]",
                selected ? "text-accent-text" : "text-ink-secondary hover:text-ink",
              )}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {selected && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-2 bottom-0 border-b-2 border-accent"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Active Tab Panel */}
      <div role="tabpanel" aria-labelledby={`data-tab-${activeTab}`}>
        {activeTab === "personal" && (
          <PersonalImportTab
            onSuccess={handleOperationSuccess}
            onError={handleOperationError}
          />
        )}
        {activeTab === "public" && (
          <PublicTermImportTab
            terms={terms}
            currentTerm={currentTerm}
            onSuccess={handleOperationSuccess}
            onError={handleOperationError}
          />
        )}
        {activeTab === "init" && (
          <InitImportTab
            currentTerm={currentTerm}
            onSuccess={handleOperationSuccess}
            onError={handleOperationError}
          />
        )}
        {activeTab === "terms" && (
          <TermsIndexTab
            termDetails={termDetails}
            currentTerm={currentTerm}
            onSuccess={handleOperationSuccess}
            onError={handleOperationError}
          />
        )}
        {activeTab === "report" && (
          <ImportReportTab
            stats={stats}
            importStatus={importStatus}
            reportText={reportText}
            loading={metaLoading}
            onRefresh={() => void loadDataMeta()}
          />
        )}
      </div>
    </div>
  );
}
