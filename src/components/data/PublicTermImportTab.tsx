import { useId, useState } from "react";
import { AlertTriangle, RotateCcw, Upload } from "lucide-react";
import { api, ApiError } from "@/api/client";
import type { ImportStatusData } from "@/api/types";
import { Button, Card, Dialog } from "@/components/common";
import { FileDropZone, isValidExcelFile } from "./FileDropZone";

export interface PublicTermImportTabProps {
  terms: string[];
  currentTerm: string;
  onSuccess: (status: ImportStatusData, message: string) => Promise<void>;
  onError: (message: string, status?: ImportStatusData | null) => void;
}

const SOURCE_LABELS: Record<string, string> = {
  pre_schedule: "预排课表",
  general_education: "通识课程库",
};

export function PublicTermImportTab({
  terms,
  currentTerm,
  onSuccess,
  onError,
}: PublicTermImportTabProps) {
  const datalistId = useId();
  const [term, setTerm] = useState(currentTerm || "");
  const [preSchedule, setPreSchedule] = useState<File | null>(null);
  const [generalEd, setGeneralEd] = useState<File | null>(null);
  const [errors, setErrors] = useState<{
    term?: string;
    pre_schedule?: string;
    general_education?: string;
    form?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [overwritePrompt, setOverwritePrompt] = useState<{
    term: string;
    existing: Record<string, number>;
    message: string;
  } | null>(null);

  const validate = (): boolean => {
    const next: typeof errors = {};
    if (!term.trim()) {
      next.term = "请填写公共数据所属学期";
    }
    if (!preSchedule && !generalEd) {
      next.form = "请至少选择「预排课表」或「通识课程库」中的一个文件";
    }
    if (preSchedule && !isValidExcelFile(preSchedule)) {
      next.pre_schedule = `格式不支持：${preSchedule.name}，仅支持 .xlsx / .xls / .csv`;
    }
    if (generalEd && !isValidExcelFile(generalEd)) {
      next.general_education = `格式不支持：${generalEd.name}，仅支持 .xlsx / .xls / .csv`;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const runImport = async (overwrite: boolean) => {
    setOverwritePrompt(null);
    setSubmitting(true);
    try {
      const res = await api.importPublicTerm({
        term: term.trim(),
        overwrite,
        pre_schedule: preSchedule,
        general_education: generalEd,
      });
      setPreSchedule(null);
      setGeneralEd(null);
      setErrors({});
      const ms =
        typeof res.data.rebuild_ms === "number"
          ? `（索引重建 ${res.data.rebuild_ms.toFixed(1)} ms）`
          : "";
      await onSuccess(
        res.data,
        `${overwrite ? "覆盖" : ""}导入公共学期数据成功${ms}`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.isNeedsOverwrite && !overwrite) {
        const data = (err.data || {}) as {
          existing?: Record<string, number>;
          term?: string;
          message?: string;
        };
        setOverwritePrompt({
          term: data.term || term.trim(),
          existing: data.existing || {},
          message: data.message || err.message,
        });
        return;
      }
      const apiErr = err instanceof ApiError ? err : null;
      onError(apiErr ? apiErr.message : "导入公共学期数据失败", apiErr?.importStatus);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    void runImport(false);
  };

  return (
    <Card padding="lg">
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-ink">公共学期数据导入</h2>
          <p className="text-xs text-ink-tertiary mt-1">
            按学期导入「预排课表」和/或「通识课程库」。若该学期已存在同类型数据，系统将弹窗提示是否覆盖，不会误删个人数据。
          </p>
        </div>

        {/* Term Input */}
        <div className="space-y-1.5 max-w-lg">
          <label htmlFor="public-term-input" className="block text-xs font-medium text-ink">
            目标学期 <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              id="public-term-input"
              name="term"
              type="text"
              list={datalistId}
              value={term}
              disabled={submitting}
              aria-invalid={Boolean(errors.term)}
              onChange={(e) => {
                setTerm(e.target.value);
                if (errors.term) setErrors((prev) => ({ ...prev, term: undefined }));
              }}
              placeholder="例如：2026-2027学年第一学期"
              className="flex-1 h-9 rounded-lg border border-line-default bg-surface px-3 text-xs text-ink placeholder:text-ink-muted"
            />
            <datalist id={datalistId}>
              {terms.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
            {currentTerm && (
              <Button
                variant="outline"
                size="sm"
                disabled={submitting}
                onClick={() => {
                  setTerm(currentTerm);
                  setErrors((prev) => ({ ...prev, term: undefined }));
                }}
              >
                填入当前学期
              </Button>
            )}
          </div>
          {errors.term && (
            <p role="alert" className="text-[11px] text-danger-text">
              {errors.term}
            </p>
          )}
        </div>

        {/* 2 File Drop Zones */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <FileDropZone
            label="预排课表"
            description="可选（与通识课库至少传一项）"
            file={preSchedule}
            error={errors.pre_schedule}
            disabled={submitting}
            onChange={(f) => {
              setPreSchedule(f);
              setErrors((prev) => ({ ...prev, pre_schedule: undefined, form: undefined }));
            }}
          />
          <FileDropZone
            label="通识课程库"
            description="可选（含外校网络通识课）"
            file={generalEd}
            error={errors.general_education}
            disabled={submitting}
            onChange={(f) => {
              setGeneralEd(f);
              setErrors((prev) => ({ ...prev, general_education: undefined, form: undefined }));
            }}
          />
        </div>

        {errors.form && (
          <p role="alert" className="text-xs text-danger-text">
            {errors.form}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
          <Button
            variant="ghost"
            size="sm"
            disabled={submitting || (!preSchedule && !generalEd)}
            onClick={() => {
              setPreSchedule(null);
              setGeneralEd(null);
              setErrors({});
            }}
            leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            清空文件
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            loading={submitting}
            leftIcon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            {submitting ? "正在导入公共数据..." : "导入公共学期数据"}
          </Button>
        </div>
      </form>

      {/* 409 Overwrite Confirmation Dialog */}
      <Dialog
        open={Boolean(overwritePrompt)}
        onClose={() => setOverwritePrompt(null)}
        title="该学期已有公共数据，是否覆盖？"
        subtitle={overwritePrompt?.message}
        size="sm"
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-warning-border bg-warning-soft/50 p-3 text-xs text-warning-text space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>学期：{overwritePrompt?.term}</span>
            </div>
            <ul className="list-disc pl-5 space-y-0.5 tabular-nums">
              {Object.entries(overwritePrompt?.existing || {}).map(([src, count]) => (
                <li key={src}>
                  {SOURCE_LABELS[src] || src}：已有 <strong>{count}</strong> 条开课记录
                </li>
              ))}
            </ul>
            <p className="text-[11px] opacity-90">
              覆盖仅作用于当前浏览器本地 IndexedDB 中的该学期公共数据，不会影响已修课程、培养方案和毕业学分要求，随时可在「学期与本地清理」恢复预置课表。
            </p>
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              autoFocus
              onClick={() => setOverwritePrompt(null)}
            >
              取消
            </Button>
            <Button variant="danger" size="sm" onClick={() => void runImport(true)}>
              确认覆盖导入
            </Button>
          </div>
        </div>
      </Dialog>
    </Card>
  );
}
