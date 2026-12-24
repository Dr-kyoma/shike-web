import { useState } from "react";
import { Database, RotateCcw } from "lucide-react";
import { api, ApiError } from "@/api/client";
import type { ImportStatusData } from "@/api/types";
import { Button, Card, Dialog } from "@/components/common";
import { FileDropZone, isValidExcelFile } from "./FileDropZone";

export interface InitImportTabProps {
  currentTerm: string;
  onSuccess: (status: ImportStatusData, message: string) => Promise<void>;
  onError: (message: string, status?: ImportStatusData | null) => void;
}

type InitFileKey =
  | "completed_courses"
  | "curriculum_plan"
  | "graduation_requirements"
  | "pre_schedule"
  | "general_education";

const INIT_FIELDS: Array<{ key: InitFileKey; label: string; desc: string }> = [
  { key: "completed_courses", label: "已修课程", desc: "个人成绩单导出表" },
  { key: "curriculum_plan", label: "培养方案", desc: "专业培养方案课程表" },
  { key: "graduation_requirements", label: "毕业学分要求", desc: "各板块学分达标表" },
  { key: "pre_schedule", label: "预排课表", desc: "全校本学期预排课表" },
  { key: "general_education", label: "通识课程库", desc: "校级通识与外校网课库" },
];

export function InitImportTab({ currentTerm, onSuccess, onError }: InitImportTabProps) {
  const [term, setTerm] = useState(currentTerm || "");
  const [files, setFiles] = useState<Record<InitFileKey, File | null>>({
    completed_courses: null,
    curriculum_plan: null,
    graduation_requirements: null,
    pre_schedule: null,
    general_education: null,
  });
  const [errors, setErrors] = useState<Partial<Record<InitFileKey | "term", string>>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const setFile = (key: InitFileKey, file: File | null) => {
    setFiles((prev) => ({ ...prev, [key]: file }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const clearAllFiles = () => {
    setFiles({
      completed_courses: null,
      curriculum_plan: null,
      graduation_requirements: null,
      pre_schedule: null,
      general_education: null,
    });
    setErrors({});
  };

  const validate = (): boolean => {
    const nextErrors: Partial<Record<InitFileKey | "term", string>> = {};
    for (const field of INIT_FIELDS) {
      const f = files[field.key];
      if (!f) {
        nextErrors[field.key] = `请上传「${field.label}」Excel 文件`;
      } else if (!isValidExcelFile(f)) {
        nextErrors[field.key] = `格式不支持：${f.name}，仅支持 .xlsx / .xls / .csv`;
      }
    }
    if (!term.trim()) {
      nextErrors.term = "请填写公共数据所属学期";
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleRequestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setConfirmOpen(true);
  };

  const executeInit = async () => {
    setConfirmOpen(false);
    setSubmitting(true);
    try {
      const res = await api.importInit({
        term: term.trim(),
        completed_courses: files.completed_courses!,
        curriculum_plan: files.curriculum_plan!,
        graduation_requirements: files.graduation_requirements!,
        pre_schedule: files.pre_schedule!,
        general_education: files.general_education!,
      });
      clearAllFiles();
      const ms =
        typeof res.data.rebuild_ms === "number"
          ? `（高速索引重建 ${res.data.rebuild_ms.toFixed(1)} ms）`
          : "";
      await onSuccess(res.data, `完整初始化成功${ms}`);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      onError(apiErr ? apiErr.message : "完整初始化失败", apiErr?.importStatus);
    } finally {
      setSubmitting(false);
    }
  };

  const selectedCount = Object.values(files).filter(Boolean).length;

  return (
    <Card padding="lg">
      <form onSubmit={handleRequestSubmit} noValidate className="space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-ink">5 表完整导入（本地浏览器解析）</h2>
          <p className="text-xs text-ink-tertiary mt-1">
            一次性上传全部 5 份教务表格，在浏览器本地即时解析并写入 IndexedDB，同时自动重建内存检索索引。数据全程不离开您的设备。
          </p>
        </div>

        {/* Term Input */}
        <div className="space-y-1.5 max-w-lg">
          <label htmlFor="init-term" className="block text-xs font-medium text-ink">
            公共数据所属学期 <span className="text-danger" aria-hidden="true">*</span>
          </label>
          <div className="flex items-center gap-2">
            <input
              id="init-term"
              name="term"
              type="text"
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

        {/* 5 Drag-and-drop zones */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {INIT_FIELDS.map((field) => (
            <FileDropZone
              key={field.key}
              label={field.label}
              description={field.desc}
              required
              file={files[field.key]}
              error={errors[field.key]}
              disabled={submitting}
              onChange={(f) => setFile(field.key, f)}
            />
          ))}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-line">
          <span className="text-xs text-ink-tertiary tabular-nums">
            已就绪 <strong className="text-ink">{selectedCount}</strong> / 5 份文件
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={submitting || selectedCount === 0}
              onClick={clearAllFiles}
              leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              清空已选文件
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={submitting}
              leftIcon={<Database className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {submitting ? "正在初始化并构建索引..." : "开始完整初始化"}
            </Button>
          </div>
        </div>
      </form>

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="确认执行 5 表完整导入？"
        subtitle="将使用新上传的 5 份表格替换当前浏览器 IndexedDB 中的个人表与该学期公共课表；若解析失败会自动事务回滚，建议先在上方导出快照备份。"
        size="sm"
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="secondary" size="sm" autoFocus onClick={() => setConfirmOpen(false)}>
            取消
          </Button>
          <Button variant="primary" size="sm" onClick={executeInit}>
            确认导入并重建索引
          </Button>
        </div>
      </Dialog>
    </Card>
  );
}
