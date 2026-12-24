import { useEffect, useId, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { CreateGraduationRequirementRequest } from "@/api/types";
import { Button, Dialog } from "@/components/common";
import { cn } from "@/utils/cn";

export interface GraduationBucketModalProps {
  open: boolean;
  categorySuggestions: string[];
  submitting: boolean;
  onClose: () => void;
  onSubmit: (payload: Omit<CreateGraduationRequirementRequest, "selected_courses">) => Promise<void>;
}

export function GraduationBucketModal({
  open,
  categorySuggestions,
  submitting,
  onClose,
  onSubmit,
}: GraduationBucketModalProps) {
  const [name, setName] = useState("");
  const [categoryNorm, setCategoryNorm] = useState("");
  const [requiredCredits, setRequiredCredits] = useState("2");
  const [targetCompleted, setTargetCompleted] = useState("");
  const [formError, setFormError] = useState("");

  const nameRef = useRef<HTMLInputElement>(null);
  const catListId = useId();

  useEffect(() => {
    if (!open) return;
    setName("");
    setCategoryNorm("");
    setRequiredCredits("2");
    setTargetCompleted("");
    setFormError("");
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const reqNum = Number.parseFloat(requiredCredits);
    const compClean = targetCompleted.trim();
    const compNum = compClean ? Number.parseFloat(compClean) : null;

    if (!cleanName) {
      setFormError("请填写新增毕业板块名称");
      nameRef.current?.focus();
      return;
    }
    if (!Number.isFinite(reqNum) || reqNum < 0) {
      setFormError("要求学分必须为大于等于 0 的数字");
      return;
    }
    if (compClean && (!Number.isFinite(compNum) || (compNum !== null && compNum < 0))) {
      setFormError("初始已修学分必须为大于等于 0 的数字");
      return;
    }

    setFormError("");
    await onSubmit({
      requirement_name: cleanName,
      category_norm: categoryNorm.trim() || cleanName,
      required_credits: reqNum,
      target_completed_credits: compNum,
    });
  };

  const fieldCls =
    "w-full h-9 rounded-lg border border-line-default bg-surface px-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="新增自定义毕业板块"
      subtitle="可用于补充培养方案外的实践学分、辅修板块或创新创业模块，支持后续随时编辑与重置"
      size="sm"
    >
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
        {formError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger-text"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}

        <div className="space-y-3">
          <div className="space-y-1">
            <label htmlFor="grad-bucket-name" className="block text-xs font-medium text-ink">
              板块名称 <span className="text-danger" aria-hidden="true">*</span>
            </label>
            <input
              ref={nameRef}
              id="grad-bucket-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：创新创业实践、辅修专业选修"
              className={fieldCls}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="grad-bucket-cat" className="block text-xs font-medium text-ink-secondary">
              匹配课程类别（留空则默认与板块名称一致）
            </label>
            <input
              id="grad-bucket-cat"
              type="text"
              list={catListId}
              value={categoryNorm}
              onChange={(e) => setCategoryNorm(e.target.value)}
              placeholder="可选已有类别，用于自动匹配课程与一键补差"
              className={fieldCls}
            />
            <datalist id={catListId}>
              {categorySuggestions.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="grad-bucket-req" className="block text-xs font-medium text-ink">
                要求学分 <span className="text-danger" aria-hidden="true">*</span>
              </label>
              <input
                id="grad-bucket-req"
                type="number"
                min="0"
                max="200"
                step="0.5"
                required
                value={requiredCredits}
                onChange={(e) => setRequiredCredits(e.target.value)}
                className={cn(fieldCls, "font-mono tabular-nums")}
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="grad-bucket-comp" className="block text-xs font-medium text-ink-secondary">
                初始已修学分（选填）
              </label>
              <input
                id="grad-bucket-comp"
                type="number"
                min="0"
                max="200"
                step="0.5"
                value={targetCompleted}
                onChange={(e) => setTargetCompleted(e.target.value)}
                placeholder="留空按自动统计"
                className={cn(fieldCls, "font-mono tabular-nums")}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-line">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            取消
          </Button>
          <Button type="submit" variant="primary" size="sm" loading={submitting}>
            确认新增
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
