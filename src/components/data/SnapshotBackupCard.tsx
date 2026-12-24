import { useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  HardDrive,
  Laptop,
  ShieldCheck,
  Smartphone,
  Upload,
} from "lucide-react";
import { api, ApiError } from "@/api/client";
import type { ShikeSnapshotClientState, WebStorageSummary } from "@/api/types";
import { Badge, Button, Card } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { downloadJsonFile } from "@/utils/export";

export interface SnapshotBackupCardProps {
  storageSummary: WebStorageSummary | null;
  onImported: (message: string) => Promise<void>;
  onError: (message: string) => void;
}

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

function formatStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

export function SnapshotBackupCard({
  storageSummary,
  onImported,
  onError,
}: SnapshotBackupCardProps) {
  const plans = usePlannerStore((s) => s.plans);
  const activePlanId = usePlannerStore((s) => s.activePlanId);
  const termPlans = usePlannerStore((s) => s.termPlans);
  const currentTerm = usePlannerStore((s) => s.currentTerm);
  const selectedWeek = usePlannerStore((s) => s.selectedWeek);
  const timetableAllWeeks = usePlannerStore((s) => s.timetableAllWeeks);
  const theme = usePlannerStore((s) => s.theme);
  const importBackupPayload = usePlannerStore((s) => s.importBackupPayload);
  const applySnapshotClientState = usePlannerStore((s) => s.applySnapshotClientState);
  const switchTerm = usePlannerStore((s) => s.switchTerm);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);

  const handleExportSnapshot = async () => {
    setExporting(true);
    try {
      const clientState: ShikeSnapshotClientState = {
        version: 2,
        active_plan_id: activePlanId,
        plans,
        selected_week: timetableAllWeeks ? 0 : selectedWeek,
        theme,
        active_term: currentTerm,
        term_plans: termPlans,
      };
      const snapshot = await api.exportPersonalSnapshot(clientState);
      const filename = `shike-personal-snapshot-${formatStamp()}.json`;
      downloadJsonFile(filename, snapshot, "全量个人快照已导出");
      pushToast(`已导出全量个人快照：${filename}`, "success");
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "导出全量个人快照失败");
    } finally {
      setExporting(false);
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const summary = await api.importPersonalSnapshot(parsed);

      if (summary.mode === "personal_snapshot") {
        if (summary.current_term && summary.current_term !== currentTerm) {
          await switchTerm(summary.current_term);
        }
        if (summary.client_state) {
          applySnapshotClientState(summary.client_state);
        }
        const totalPersonal =
          summary.counts.completed_courses +
          summary.counts.curriculum_plan +
          summary.counts.graduation_requirements +
          summary.counts.committed_courses;
        await onImported(
          `已成功恢复个人快照：导入 ${totalPersonal} 条个人教务记录` +
            (summary.counts.plans > 0 ? `与 ${summary.counts.plans} 套选课方案` : ""),
        );
      } else {
        const res = importBackupPayload(parsed);
        await onImported(
          `已兼容恢复 ${res.mode === "v2" ? "v2 多方案" : "v1"} 选课备份（当前方案 ${res.count} 门课）`,
        );
      }
    } catch (err) {
      onError(
        err instanceof Error
          ? `导入快照失败：${err.message}`
          : "导入快照失败，请确认文件为有效的 JSON 快照",
      );
    } finally {
      setImporting(false);
    }
  };

  const backendLabel =
    storageSummary?.backend === "indexeddb"
      ? "IndexedDB 本地存储"
      : storageSummary?.backend === "localstorage"
        ? "LocalStorage 兼容模式"
        : "浏览器本地引擎";

  const personalTotal = storageSummary
    ? storageSummary.counts.completed_courses +
      storageSummary.counts.curriculum_plan +
      storageSummary.counts.graduation_requirements +
      storageSummary.counts.committed_courses
    : 0;

  return (
    <Card
      elevated
      padding="lg"
      className="border-accent-border/80 bg-gradient-to-br from-accent-soft/45 via-surface to-surface space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm sm:text-base font-bold text-ink">
              全量个人快照同步与备份 (.json)
            </h2>
            <Badge
              variant="success"
              size="xs"
              icon={<ShieldCheck className="h-3 w-3" aria-hidden="true" />}
            >
              纯本地浏览器引擎 · 零云端上传
            </Badge>
            <Badge
              variant="info"
              size="xs"
              icon={<HardDrive className="h-3 w-3" aria-hidden="true" />}
            >
              {backendLabel}
            </Badge>
          </div>
          <p className="text-xs text-ink-secondary leading-relaxed max-w-2xl">
            一键打包或恢复您的全部个人数据（已修成绩、挂科标记、培养方案、毕业学分校准、正式选定课与所有选课方案）。
            完全兼容桌面版 <strong className="text-ink">拾课 v2</strong> 导出的个人快照与旧版 v1/v2 方案备份，换手机或电脑 1 秒迁移。
          </p>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-ink-tertiary shrink-0">
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1">
            <Laptop className="h-3 w-3 text-accent" aria-hidden="true" />
            桌面拾课 v2 ↔
            <Smartphone className="h-3 w-3 text-accent" aria-hidden="true" />
            手机 Web 互通
          </span>
        </div>
      </div>

      {/* Preloaded public catalog vs local personal records summary */}
      {storageSummary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="rounded-xl border border-line bg-surface/85 px-3 py-2">
            <div className="text-[11px] text-ink-tertiary">预置公共开课</div>
            <div className="mt-0.5 font-mono font-bold text-ink tabular-nums">
              {storageSummary.counts.public_offerings.toLocaleString()} 条
            </div>
          </div>
          <div className="rounded-xl border border-line bg-surface/85 px-3 py-2">
            <div className="text-[11px] text-ink-tertiary">本机个人教务记录</div>
            <div className="mt-0.5 font-mono font-bold text-accent-text tabular-nums">
              {personalTotal.toLocaleString()} 条
            </div>
          </div>
          <div className="rounded-xl border border-line bg-surface/85 px-3 py-2">
            <div className="text-[11px] text-ink-tertiary">已修 / 在修课程</div>
            <div className="mt-0.5 font-mono font-bold text-ink tabular-nums">
              {storageSummary.counts.completed_courses} / {storageSummary.counts.committed_courses} 门
            </div>
          </div>
          <div className="rounded-xl border border-line bg-surface/85 px-3 py-2">
            <div className="text-[11px] text-ink-tertiary">本地存储占用</div>
            <div className="mt-0.5 font-mono font-bold text-ink tabular-nums">
              {formatBytes(storageSummary.usage_bytes ?? storageSummary.estimated_bytes)}
            </div>
          </div>
        </div>
      )}

      {/* Primary Action Buttons */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <Button
          variant="primary"
          size="md"
          loading={exporting}
          onClick={() => void handleExportSnapshot()}
          className="mobile-touch-btn"
          leftIcon={<Download className="h-4 w-4" aria-hidden="true" />}
        >
          一键导出全量个人快照 (.json)
        </Button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="visually-hidden"
          aria-label="选择个人快照或方案备份 JSON 文件"
          onChange={(e) => {
            void handleImportFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <Button
          variant="secondary"
          size="md"
          loading={importing}
          onClick={() => fileInputRef.current?.click()}
          className="mobile-touch-btn"
          leftIcon={<Upload className="h-4 w-4" aria-hidden="true" />}
        >
          一键导入个人快照 (.json)
        </Button>

        <span className="inline-flex items-center gap-1 text-[11px] text-ink-tertiary">
          <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" aria-hidden="true" />
          支持桌面版拾课 v2 快照、拾课 Web 快照及旧版方案备份
        </span>
      </div>
    </Card>
  );
}
