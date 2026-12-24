import { useState } from "react";
import {
  Check,
  Copy,
  Layers,
  Pencil,
  Plus,
  Redo2,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { Button, Dialog, Tooltip } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { computeUniqueCredits, formatCredits } from "@/utils/course";

export function PlanSwitcher() {
  const plans = usePlannerStore((s) => s.plans);
  const activePlanId = usePlannerStore((s) => s.activePlanId);
  const switchPlan = usePlannerStore((s) => s.switchPlan);
  const createPlan = usePlannerStore((s) => s.createPlan);
  const renamePlan = usePlannerStore((s) => s.renamePlan);
  const duplicatePlan = usePlannerStore((s) => s.duplicatePlan);
  const deletePlan = usePlannerStore((s) => s.deletePlan);
  const undo = usePlannerStore((s) => s.undo);
  const redo = usePlannerStore((s) => s.redo);
  const canUndo = usePlannerStore((s) => (s.historyPast[s.activePlanId]?.length ?? 0) > 0);
  const canRedo = usePlannerStore((s) => (s.historyFuture[s.activePlanId]?.length ?? 0) > 0);

  const activePlan = plans.find((p) => p.id === activePlanId) || plans[0];

  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const startRename = () => {
    setDraftName(activePlan.name);
    setEditing(true);
  };

  const commitRename = () => {
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== activePlan.name) {
      renamePlan(activePlan.id, trimmed);
    }
    setEditing(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Layers className="h-3.5 w-3.5 text-accent shrink-0" aria-hidden="true" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
            选课方案
          </span>
          <span className="text-[11px] text-ink-muted tabular-nums">({plans.length})</span>
        </div>

        <div className="flex items-center gap-0.5">
          <Tooltip content="撤销 (Ctrl+Z)" side="bottom">
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={!canUndo}
              onClick={undo}
              aria-label="撤销上一步选课修改"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </Tooltip>
          <Tooltip content="重做 (Ctrl+Shift+Z)" side="bottom">
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={!canRedo}
              onClick={redo}
              aria-label="重做选课修改"
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </Tooltip>
        </div>
      </div>

      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commitRename();
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="text"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setEditing(false);
            }}
            aria-label="输入新方案名称"
            maxLength={32}
            autoFocus
            className="h-8 flex-1 min-w-0 rounded-lg border border-accent bg-surface px-2.5 text-xs text-ink"
          />
          <Button type="submit" variant="primary" size="icon-sm" aria-label="保存方案名称">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setEditing(false)}
            aria-label="取消重命名"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </form>
      ) : (
        <div className="flex items-center gap-1.5">
          <select
            aria-label="切换选课方案"
            value={activePlan.id}
            onChange={(e) => switchPlan(e.target.value)}
            className="h-8 flex-1 min-w-0 rounded-lg border border-line-default bg-surface px-2.5 text-xs font-medium text-ink transition-colors hover:border-line-strong"
          >
            {plans.map((p) => {
              const credits = computeUniqueCredits(p.selectedCourses);
              return (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.selectedCourses.length}门 / {formatCredits(credits)}分
                </option>
              );
            })}
          </select>

          <Tooltip content="新建空白方案" side="bottom">
            <Button
              variant="secondary"
              size="icon-sm"
              onClick={() => createPlan()}
              aria-label="新建空白方案"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </Tooltip>
          <Tooltip content="复制当前方案" side="bottom">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => duplicatePlan(activePlan.id)}
              aria-label="复制当前方案"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </Tooltip>
          <Tooltip content="重命名方案" side="bottom">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={startRename}
              aria-label="重命名当前方案"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </Tooltip>
          {plans.length > 1 && (
            <Tooltip content="删除当前方案" side="bottom">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setConfirmDeleteOpen(true)}
                aria-label="删除当前方案"
                className="text-danger-text hover:bg-danger-soft"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </Tooltip>
          )}
        </div>
      )}

      <Dialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        title="删除选课方案"
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmDeleteOpen(false)}
              autoFocus
            >
              保留方案
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                deletePlan(activePlan.id);
                setConfirmDeleteOpen(false);
              }}
            >
              确认删除
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-secondary leading-relaxed">
          确定要删除方案 <strong className="text-ink">「{activePlan.name}」</strong>（包含{" "}
          <span className="tabular-nums font-medium">{activePlan.selectedCourses.length}</span>{" "}
          门备选课）吗？此操作无法撤销。
        </p>
      </Dialog>
    </div>
  );
}
