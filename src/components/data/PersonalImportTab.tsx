import { useState } from "react";
import { CheckCircle2, RotateCcw, ShieldCheck, Upload } from "lucide-react";
import { api, ApiError } from "@/api/client";
import type { ImportStatusData } from "@/api/types";
import { Button, Card } from "@/components/common";
import { FileDropZone, isValidExcelFile } from "./FileDropZone";

export interface PersonalImportTabProps {
  onSuccess: (status: ImportStatusData, message: string) => Promise<void>;
  onError: (message: string, status?: ImportStatusData | null) => void;
}

export function PersonalImportTab({ onSuccess, onError }: PersonalImportTabProps) {
  const [completed, setCompleted] = useState<File | null>(null);
  const [curriculum, setCurriculum] = useState<File | null>(null);
  const [graduation, setGraduation] = useState<File | null>(null);
  const [errors, setErrors] = useState<{
    completed?: string;
    curriculum?: string;
    graduation?: string;
    form?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [lastBackupPath, setLastBackupPath] = useState<string | null>(null);

  const validate = (): boolean => {
    const next: typeof errors = {};
    if (!completed && !curriculum && !graduation) {
      next.form = "请至少选择一种个人/专业数据 Excel 文件";
    }
    if (completed && !isValidExcelFile(completed)) {
      next.completed = `格式不支持：${completed.name}，仅支持 .xlsx / .xls / .csv`;
    }
    if (curriculum && !isValidExcelFile(curriculum)) {
      next.curriculum = `格式不支持：${curriculum.name}，仅支持 .xlsx / .xls / .csv`;
    }
    if (graduation && !isValidExcelFile(graduation)) {
      next.graduation = `格式不支持：${graduation.name}，仅支持 .xlsx / .xls / .csv`;
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    setLastBackupPath(null);
    try {
      const res = await api.importPersonal({
        completed_courses: completed,
        curriculum_plan: curriculum,
        graduation_requirements: graduation,
      });
      setCompleted(null);
      setCurriculum(null);
      setGraduation(null);
      setErrors({});
      if (res.data.backup_path) {
        setLastBackupPath(res.data.backup_path);
      }
      const ms =
        typeof res.data.rebuild_ms === "number"
          ? `（索引重建 ${res.data.rebuild_ms.toFixed(1)} ms）`
          : "";
      await onSuccess(res.data, `个人/专业数据更新完成${ms}`);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      onError(apiErr ? apiErr.message : "个人数据更新失败", apiErr?.importStatus);
    } finally {
      setSubmitting(false);
    }
  };

  const selectedCount = [completed, curriculum, graduation].filter(Boolean).length;

  return (
    <Card padding="lg">
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink">个人 / 专业数据增量更新</h2>
            <p className="text-xs text-ink-tertiary mt-1">
              可单独更新「已修课程」「培养方案」或「毕业学分要求」，不影响各学期的全校开课数据。
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-success-border bg-success-soft px-2.5 py-1 text-[11px] font-medium text-success-text">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            浏览器本地解析 · 失败自动回滚
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <FileDropZone
            label="已修课程"
            description="更新成绩单与已修状态"
            file={completed}
            error={errors.completed}
            disabled={submitting}
            onChange={(f) => {
              setCompleted(f);
              setErrors((p) => ({ ...p, completed: undefined, form: undefined }));
            }}
          />
          <FileDropZone
            label="培养方案"
            description="更新专业必修与方案归属"
            file={curriculum}
            error={errors.curriculum}
            disabled={submitting}
            onChange={(f) => {
              setCurriculum(f);
              setErrors((p) => ({ ...p, curriculum: undefined, form: undefined }));
            }}
          />
          <FileDropZone
            label="毕业学分要求"
            description="更新各选修板块达标要求"
            file={graduation}
            error={errors.graduation}
            disabled={submitting}
            onChange={(f) => {
              setGraduation(f);
              setErrors((p) => ({ ...p, graduation: undefined, form: undefined }));
            }}
          />
        </div>

        {errors.form && (
          <p role="alert" className="text-xs text-danger-text">
            {errors.form}
          </p>
        )}

        {lastBackupPath && (
          <div className="flex items-start gap-2 rounded-xl border border-success-border bg-success-soft/45 px-3.5 py-2.5 text-xs text-success-text">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <div className="font-semibold">个人数据已写入本地浏览器 IndexedDB</div>
              <div className="font-mono text-[11px] break-all mt-0.5 opacity-90">
                存储标记：{lastBackupPath}
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
          <Button
            variant="ghost"
            size="sm"
            disabled={submitting || selectedCount === 0}
            onClick={() => {
              setCompleted(null);
              setCurriculum(null);
              setGraduation(null);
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
            {submitting ? "正在更新并重建索引..." : "更新个人/专业数据"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
