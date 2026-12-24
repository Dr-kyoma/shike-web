import { Copy, Database, Download, FileText, RefreshCw } from "lucide-react";
import type { DatabaseStatsData, ImportStatusData } from "@/api/types";
import { Badge, Button, Card, EmptyState, SkeletonRows } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { copyText, downloadTextFile } from "@/utils/export";

export interface ImportReportTabProps {
  stats: DatabaseStatsData | null;
  importStatus: ImportStatusData | null;
  reportText: string;
  loading: boolean;
  onRefresh: () => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

const TABLE_LABELS: Array<{ key: keyof DatabaseStatsData["tables"]; label: string }> = [
  { key: "courses", label: "课程档案 (courses)" },
  { key: "completed_courses", label: "已修课程 (completed)" },
  { key: "curriculum_plan", label: "培养方案 (curriculum)" },
  { key: "offerings", label: "开课班次 (offerings)" },
  { key: "offering_times", label: "排课节次 (offering_times)" },
  { key: "graduation_requirements", label: "毕业要求 (graduation)" },
  { key: "import_issues", label: "数据告警 (import_issues)" },
];

export function ImportReportTab({
  stats,
  importStatus,
  reportText,
  loading,
  onRefresh,
}: ImportReportTabProps) {
  const pushToast = usePlannerStore((s) => s.pushToast);

  const handleCopyReport = async () => {
    if (!reportText.trim()) {
      pushToast("暂无可复制的导入报告", "warning");
      return;
    }
    const ok = await copyText(reportText);
    pushToast(ok ? "已复制完整导入报告" : "复制失败", ok ? "success" : "error");
  };

  const handleDownloadReport = () => {
    if (!reportText.trim()) {
      pushToast("暂无可下载的导入报告", "warning");
      return;
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    downloadTextFile(`database_import_report_${stamp}.txt`, reportText);
    pushToast("已下载导入报告文本", "success");
  };

  if (loading && !stats && !importStatus) {
    return <SkeletonRows count={5} />;
  }

  return (
    <div className="space-y-4">
      {/* 1. Database Table Row Counts */}
      <Card padding="lg" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5">
              <Database className="h-4 w-4 text-accent" aria-hidden="true" />
              本地浏览器数据目录与索引统计
            </h2>
            {stats && (
              <p className="text-xs text-ink-tertiary mt-0.5 tabular-nums">
                本地估算体积 {formatBytes(stats.db_size_bytes)} · 高速检索目录 {stats.catalog_rows} 行 · 本学期开课{" "}
                {stats.current_term_offerings} 班次（线下 {stats.current_term_offline_offerings} / 网课{" "}
                {stats.current_term_online_offerings}）
              </p>
            )}
          </div>
          <Button
            variant="secondary"
            size="xs"
            loading={loading}
            onClick={onRefresh}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            刷新统计
          </Button>
        </div>

        {stats ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {TABLE_LABELS.map((item) => {
              const value = stats.tables[item.key] ?? 0;
              const isIssue = item.key === "import_issues" && value > 0;
              return (
                <div
                  key={item.key}
                  className="rounded-xl border border-line bg-subtle/40 px-3 py-2.5"
                >
                  <div className="text-[11px] text-ink-tertiary truncate">{item.label}</div>
                  <div
                    className={`mt-1 text-lg font-bold font-mono tabular-nums ${
                      isIssue ? "text-warning-text" : "text-ink"
                    }`}
                  >
                    {value.toLocaleString()}
                  </div>
                </div>
              );
            })}
            <div className="rounded-xl border border-line bg-accent-soft/35 px-3 py-2.5">
              <div className="text-[11px] text-accent-text truncate">高速检索索引行</div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-accent-text">
                {stats.catalog_rows.toLocaleString()}
              </div>
            </div>
          </div>
        ) : (
          <EmptyState compact title="尚未读取到数据库统计信息" />
        )}
      </Card>

      {/* 2. Latest Import Status */}
      <Card padding="lg" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">最近一次导入状态</h2>
          {importStatus && (
            <Badge variant={importStatus.ok === false ? "danger" : "success"} size="sm">
              {importStatus.ok === false ? "上次导入失败" : "导入成功"}
            </Badge>
          )}
        </div>

        {!importStatus || Object.keys(importStatus).length === 0 ? (
          <EmptyState compact title="暂无历史导入记录" />
        ) : (
          <div className="space-y-3">
            <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <div className="rounded-lg border border-line bg-subtle/35 p-2.5">
                <dt className="text-ink-tertiary">导入类型</dt>
                <dd className="font-semibold text-ink mt-0.5 truncate">
                  {importStatus.import_type || "未记录"}
                </dd>
              </div>
              <div className="rounded-lg border border-line bg-subtle/35 p-2.5">
                <dt className="text-ink-tertiary">目标学期</dt>
                <dd className="font-semibold text-ink mt-0.5 truncate">
                  {importStatus.term || "未指定"}
                </dd>
              </div>
              <div className="rounded-lg border border-line bg-subtle/35 p-2.5">
                <dt className="text-ink-tertiary">上传文件数</dt>
                <dd className="font-mono font-semibold text-ink mt-0.5 tabular-nums">
                  {importStatus.file_count ?? 0}
                </dd>
              </div>
              <div className="rounded-lg border border-line bg-subtle/35 p-2.5">
                <dt className="text-ink-tertiary">覆盖旧记录</dt>
                <dd className="font-mono font-semibold text-ink mt-0.5 tabular-nums">
                  {importStatus.overwritten_records ?? 0}
                </dd>
              </div>
              <div className="rounded-lg border border-line bg-subtle/35 p-2.5">
                <dt className="text-ink-tertiary">导入时间</dt>
                <dd className="font-mono text-ink mt-0.5 truncate">
                  {importStatus.imported_at || "—"}
                </dd>
              </div>
              <div className="rounded-lg border border-line bg-subtle/35 p-2.5">
                <dt className="text-ink-tertiary">索引重建</dt>
                <dd className="font-mono text-accent-text font-semibold mt-0.5 tabular-nums">
                  {typeof importStatus.rebuild_ms === "number"
                    ? `${importStatus.rebuild_ms.toFixed(1)} ms`
                    : "—"}
                </dd>
              </div>
            </dl>

            {importStatus.backup_path && (
              <div className="rounded-lg border border-line bg-subtle/30 px-3 py-2 text-xs text-ink-secondary break-all">
                <span className="font-medium text-ink mr-1.5">存储记录标识：</span>
                <code className="font-mono text-[11px]">{importStatus.backup_path}</code>
              </div>
            )}

            {importStatus.error && (
              <div className="rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger-text">
                {importStatus.error}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* 3. Full Formatted Report Viewer */}
      <Card padding="lg" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5">
            <FileText className="h-4 w-4 text-ink-tertiary" aria-hidden="true" />
            完整导入校验报告
          </h2>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="xs"
              disabled={!reportText.trim()}
              onClick={handleCopyReport}
              leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              复制报告
            </Button>
            <Button
              variant="secondary"
              size="xs"
              disabled={!reportText.trim()}
              onClick={handleDownloadReport}
              leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              下载报告
            </Button>
          </div>
        </div>

        {reportText.trim() ? (
          <pre className="max-h-[420px] overflow-auto rounded-xl border border-line bg-subtle/50 p-4 font-mono text-xs leading-relaxed text-ink whitespace-pre-wrap break-words custom-scroll">
            {reportText}
          </pre>
        ) : (
          <EmptyState compact title="暂无导入校验报告" description="完成任意数据导入后将自动生成完整校验日志。" />
        )}
      </Card>
    </div>
  );
}
