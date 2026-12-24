import { useEffect, useRef, useState } from "react";
import { Check, Info, RotateCcw, X } from "lucide-react";
import type { GraduationRequirementItem } from "@/api/types";
import { Button } from "@/components/common";
import { formatCredits } from "@/utils/course";

export type InlineEditFocusField = "required" | "completed";

export interface GraduationInlineEditorProps {
  requirement: GraduationRequirementItem;
  focusField: InlineEditFocusField;
  saving: boolean;
  onSave: (values: { requiredCredits: number; targetCompletedCredits: number }) => Promise<void>;
  onCancel: () => void;
  onResetRequired: () => Promise<void>;
  onResetCompleted: () => Promise<void>;
}

export function GraduationInlineEditor({
  requirement,
  focusField,
  saving,
  onSave,
  onCancel,
  onResetRequired,
  onResetCompleted,
}: GraduationInlineEditorProps) {
  const [reqInput, setReqInput] = useState(String(requirement.required_credits));
  const [compInput, setCompInput] = useState(String(requirement.completed_credits));
  const [error, setError] = useState("");

  const reqRef = useRef<HTMLInputElement>(null);
  const compRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setReqInput(String(requirement.required_credits));
    setCompInput(String(requirement.completed_credits));
    setError("");
  }, [requirement.required_credits, requirement.completed_credits]);

  useEffect(() => {
    const target = focusField === "completed" ? compRef.current : reqRef.current;
    target?.focus();
    target?.select();
  }, [focusField]);

  const parsedComp = Number.parseFloat(compInput);
  const previewDelta = Number.isFinite(parsedComp)
    ? Math.round((parsedComp - requirement.auto_completed_credits) * 100) / 100
    : requirement.completed_credits_delta;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const reqVal = Number.parseFloat(reqInput);
    const compVal = Number.parseFloat(compInput);
    if (!Number.isFinite(reqVal) || reqVal < 0) {
      setError("要求学分必须为大于等于 0 的数字");
      reqRef.current?.focus();
      return;
    }
    if (!Number.isFinite(compVal) || compVal < 0) {
      setError("已修学分必须为大于等于 0 的数字");
      compRef.current?.focus();
      return;
    }
    setError("");
    await onSave({ requiredCredits: reqVal, targetCompletedCredits: compVal });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    }
  };

  const reqId = `grad-edit-req-${requirement.requirement_name}`;
  const compId = `grad-edit-comp-${requirement.requirement_name}`;

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      onKeyDown={handleKeyDown}
      noValidate
      className="rounded-xl border border-accent-border bg-accent-soft/20 p-3 space-y-3"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={reqId} className="text-xs font-medium text-ink">
              要求学分
            </label>
            {!requirement.is_custom && requirement.required_credits_override !== null && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void onResetRequired()}
                className="inline-flex items-center gap-1 text-[11px] text-accent-text hover:underline"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                恢复原值 ({formatCredits(requirement.base_required_credits)})
              </button>
            )}
          </div>
          <input
            ref={reqRef}
            id={reqId}
            type="number"
            min="0"
            max="200"
            step="0.5"
            value={reqInput}
            onChange={(e) => setReqInput(e.target.value)}
            className="w-full h-8.5 rounded-lg border border-line-default bg-surface px-2.5 font-mono text-xs text-ink tabular-nums focus:border-accent"
          />
          {!requirement.is_custom && (
            <p className="text-[11px] text-ink-tertiary tabular-nums">
              培养方案基线：{formatCredits(requirement.base_required_credits)} 分
            </p>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={compId} className="text-xs font-medium text-ink">
              目标已修学分
            </label>
            {requirement.completed_credits_delta !== 0 && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void onResetCompleted()}
                className="inline-flex items-center gap-1 text-[11px] text-accent-text hover:underline"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                恢复自动 ({formatCredits(requirement.auto_completed_credits)})
              </button>
            )}
          </div>
          <input
            ref={compRef}
            id={compId}
            type="number"
            min="0"
            max="200"
            step="0.5"
            value={compInput}
            onChange={(e) => setCompInput(e.target.value)}
            className="w-full h-8.5 rounded-lg border border-line-default bg-surface px-2.5 font-mono text-xs text-ink tabular-nums focus:border-accent"
          />
          <p className="text-[11px] text-ink-tertiary tabular-nums">
            自动统计 {formatCredits(requirement.auto_completed_credits)} 分
            {previewDelta !== 0 && (
              <span className="ml-1.5 font-medium text-accent-text">
                · 校准增量 {previewDelta > 0 ? `+${formatCredits(previewDelta)}` : `-${formatCredits(Math.abs(previewDelta))}`}
              </span>
            )}
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs text-danger-text">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line/70">
        <p className="inline-flex items-center gap-1.5 text-[11px] text-ink-tertiary">
          <Info className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
          <span>已修学分以增量校准保存，后续标记挂科或结课归档仍会实时联动增减</span>
        </p>

        <div className="flex items-center gap-1.5 ml-auto">
          <Button
            variant="ghost"
            size="xs"
            disabled={saving}
            onClick={onCancel}
            leftIcon={<X className="h-3 w-3" aria-hidden="true" />}
          >
            取消
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="xs"
            loading={saving}
            leftIcon={<Check className="h-3 w-3" aria-hidden="true" />}
          >
            保存修改
          </Button>
        </div>
      </div>
    </form>
  );
}
