import { useState } from "react";
import { Check, RefreshCw, Trash2, Zap } from "lucide-react";
import { api, ApiError } from "@/api/client";
import type { ImportStatusData, TermSourceSummary } from "@/api/types";
import { Badge, Button, Card, Dialog, EmptyState } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { LocalToolsCards } from "./LocalToolsCards";

export interface TermsIndexTabProps {
  termDetails: TermSourceSummary[];
  currentTerm: string;
  onSuccess: (status: ImportStatusData | null, message: string) => Promise<void>;
  onError: (message: string, status?: ImportStatusData | null) => void;
}

export function TermsIndexTab({
  termDetails,
  currentTerm,
  onSuccess,
  onError,
}: TermsIndexTabProps) {
  const switchTerm = usePlannerStore((s) => s.switchTerm);

  const [rebuilding, setRebuilding] = useState(false);
  const [lastRebuild, setLastRebuild] = useState<{
    rebuild_ms: number;
    rows_indexed: number;
    distinct_courses: number;
    offerings_indexed: number;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<TermSourceSummary | null>(null);
  const [deleteSources, setDeleteSources] = useState<("pre_schedule" | "general_education")[]>([
    "pre_schedule",
    "general_education",
  ]);
  const [deleting, setDeleting] = useState(false);

  const handleRebuildIndex = async () => {
    setRebuilding(true);
    try {
      const res = await api.rebuildIndex();
      setLastRebuild(res.data);
      await onSuccess(
        null,
        `高速检索索引重建完成：${res.data.rows_indexed} 行 / ${res.data.distinct_courses} 门课（耗时 ${res.data.rebuild_ms.toFixed(1)} ms）`,
      );
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "重建索引失败");
    } finally {
      setRebuilding(false);
    }
  };

  const openDeleteDialog = (detail: TermSourceSummary) => {
    setDeleteTarget(detail);
    setDeleteSources(
      detail.sources.length > 0 ? [...detail.sources] : ["pre_schedule", "general_education"],
    );
  };

  const toggleDeleteSource = (src: "pre_schedule" | "general_education") => {
    setDeleteSources((prev) =>
      prev.includes(src) ? prev.filter((s) => s !== src) : [...prev, src],
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteSources.length === 0) return;
    setDeleting(true);
    try {
      const res = await api.deletePublicTerm({
        term: deleteTarget.term,
        sources: deleteSources,
      });
      setDeleteTarget(null);
      await onSuccess(res.data, `已删除「${deleteTarget.term}」所选公共学期数据`);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      onError(apiErr ? apiErr.message : "删除公共学期数据失败", apiErr?.importStatus);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card padding="lg" className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">浏览器内存检索索引与位掩码引擎</h2>
            <Badge variant="accent" size="xs" icon={<Zap className="h-3 w-3" aria-hidden="true" />}>
              IndexedDB + Bitmask
            </Badge>
          </div>
          <p className="text-xs text-ink-tertiary">
            手动触发浏览器内存 `CatalogSnapshot` 与 O(1) 时间位掩码索引重建，用于刷新已修状态、跨学期在修标记与搜索缓存。
          </p>
          {lastRebuild && (
            <p className="text-xs font-mono tabular-nums text-success-text pt-1">
              上次重建：{lastRebuild.rows_indexed} 行 · {lastRebuild.distinct_courses} 门去重课程 ·{" "}
              {lastRebuild.offerings_indexed} 条开课 · 耗时{" "}
              <strong>{lastRebuild.rebuild_ms.toFixed(1)} ms</strong>
            </p>
          )}
        </div>

        <Button
          variant="primary"
          size="sm"
          loading={rebuilding}
          onClick={handleRebuildIndex}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          {rebuilding ? "重建中..." : "重建高速索引"}
        </Button>
      </Card>

      <Card padding="lg" className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">已导入公共学期管理</h2>
          <p className="text-xs text-ink-tertiary mt-0.5">
            查看每个学期已导入的预排课表和通识课程库记录数，支持切换当前学期或安全删除错误导入的学期数据。
          </p>
        </div>

        {termDetails.length === 0 ? (
          <EmptyState
            compact
            title="暂未检测到已导入的公共学期数据"
            description="请先在「完整初始化」或「公共学期数据」中上传 Excel 课表。"
          />
        ) : (
          <div className="space-y-2.5">
            {termDetails.map((item) => {
              const isCurrent = item.term === currentTerm;
              return (
                <div
                  key={item.term}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-subtle/35 px-4 py-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-ink">{item.term}</span>
                      {isCurrent && (
                        <Badge
                          variant="accent"
                          size="xs"
                          icon={<Check className="h-3 w-3" aria-hidden="true" />}
                        >
                          当前学期
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary tabular-nums">
                      <span>
                        预排课表：<strong className="font-mono text-ink">{item.pre_schedule_count}</strong>
                      </span>
                      <span>
                        通识课库：<strong className="font-mono text-ink">{item.general_education_count}</strong>
                      </span>
                      <span>
                        总班次：<strong className="font-mono text-ink">{item.total_offerings}</strong>
                      </span>
                      <span>
                        网课：<strong className="font-mono text-ink">{item.online_offerings}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!isCurrent && (
                      <Button variant="secondary" size="xs" onClick={() => void switchTerm(item.term)}>
                        设为当前学期
                      </Button>
                    )}
                    <Button
                      variant="danger-soft"
                      size="xs"
                      onClick={() => openDeleteDialog(item)}
                      leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      删除数据
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <LocalToolsCards />

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`删除「${deleteTarget?.term || ""}」公共数据`}
        subtitle="仅在当前浏览器中隐藏/移除所选来源的开课记录，不会删除个人成绩单与培养方案；随时可点下方「恢复预置课表」复原。"
        size="sm"
      >
        <div className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium text-ink">选择要删除的数据来源：</legend>
            <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={deleteSources.includes("pre_schedule")}
                onChange={() => toggleDeleteSource("pre_schedule")}
              />
              <span>预排课表（{deleteTarget?.pre_schedule_count ?? 0} 条）</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={deleteSources.includes("general_education")}
                onChange={() => toggleDeleteSource("general_education")}
              />
              <span>通识课程库（{deleteTarget?.general_education_count ?? 0} 条）</span>
            </label>
          </fieldset>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
            <Button
              variant="secondary"
              size="sm"
              autoFocus
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              取消
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleting}
              disabled={deleteSources.length === 0}
              onClick={handleConfirmDelete}
            >
              确认删除
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
