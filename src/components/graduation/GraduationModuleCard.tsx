import { useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Pencil,
  Pin,
  RotateCcw,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  GraduationCommittedCourse,
  GraduationCourseItem,
  GraduationRequirementItem,
} from "@/api/types";
import { Badge, Button, Card, Tooltip } from "@/components/common";
import { cn } from "@/utils/cn";
import { formatCredits } from "@/utils/course";
import {
  GraduationCommittedBucketList,
  GraduationCourseBucketList,
} from "./GraduationAuxiliary";
import {
  GraduationInlineEditor,
  type InlineEditFocusField,
} from "./GraduationInlineEditor";

export interface GraduationModuleCardProps {
  requirement: GraduationRequirementItem;
  busy?: boolean;
  removingCommittedKey?: string | null;
  onJumpGapFill: (categoryNorm: string) => void;
  onOpenCourse: (course: GraduationCourseItem) => void;
  onRemoveCommitted: (course: GraduationCommittedCourse) => void;
  onOpenArchiveModal: () => void;
  onSaveEdit: (
    requirement: GraduationRequirementItem,
    values: { requiredCredits: number; targetCompletedCredits: number },
  ) => Promise<void>;
  onResetRequired: (requirementName: string) => Promise<void>;
  onResetCompleted: (requirementName: string) => Promise<void>;
  onRequestDelete: (requirement: GraduationRequirementItem) => void;
}

function formatSignedDelta(delta: number): string {
  const absText = formatCredits(Math.abs(delta));
  return delta > 0 ? `+${absText}` : `-${absText}`;
}

export function GraduationModuleCard({
  requirement,
  busy = false,
  removingCommittedKey = null,
  onJumpGapFill,
  onOpenCourse,
  onRemoveCommitted,
  onOpenArchiveModal,
  onSaveEdit,
  onResetRequired,
  onResetCompleted,
  onRequestDelete,
}: GraduationModuleCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [focusField, setFocusField] = useState<InlineEditFocusField>("required");

  const reqCredits = Math.max(0, requirement.required_credits);
  const completedCredits = Math.max(0, requirement.completed_credits);
  const committedCredits = Math.max(0, requirement.committed_credits ?? 0);
  const selectedCredits = Math.max(0, requirement.selected_credits);
  const remainingCredits = Math.max(0, requirement.remaining_credits);

  const completedPct = reqCredits > 0 ? Math.min(100, (completedCredits / reqCredits) * 100) : 100;
  const committedPct =
    reqCredits > 0 ? Math.min(100 - completedPct, (committedCredits / reqCredits) * 100) : 0;
  const selectedPct =
    reqCredits > 0
      ? Math.min(100 - completedPct - committedPct, (selectedCredits / reqCredits) * 100)
      : 0;

  const isCompleted = requirement.status === "completed";
  const isCommittedComplete = requirement.status === "committed_complete";
  const isWillComplete = requirement.status === "will_complete";
  const needsGapFill = remainingCredits > 0 || !isCompleted;
  const hasDelta = Math.abs(requirement.completed_credits_delta) > 0.001;
  const hasReqOverride = !requirement.is_custom && requirement.required_credits_override !== null;
  const committedCourses = requirement.committed_courses ?? [];

  const openEditor = (field: InlineEditFocusField) => {
    setFocusField(field);
    setEditing(true);
  };

  return (
    <Card className="overflow-hidden transition-colors hover:border-line-default">
      <div className="p-4 space-y-3">
        {/* Top Row: Module Title + Status + Override Badges + Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1.5 text-left font-semibold text-sm text-ink hover:text-accent-text transition-colors"
            >
              {expanded ? (
                <ChevronDown className="h-4 w-4 text-ink-tertiary shrink-0" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4 text-ink-tertiary shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{requirement.requirement_name}</span>
            </button>

            {isCompleted ? (
              <Badge
                variant="success"
                size="xs"
                icon={<CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
              >
                已满足
              </Badge>
            ) : isCommittedComplete ? (
              <Badge
                variant="info"
                size="xs"
                icon={<Pin className="h-3 w-3" aria-hidden="true" />}
              >
                选定后满足
              </Badge>
            ) : isWillComplete ? (
              <Badge variant="accent" size="xs">
                备选后满足
              </Badge>
            ) : (
              <Badge variant="warning" size="xs">
                仍差 {formatCredits(remainingCredits)} 分
              </Badge>
            )}

            {requirement.is_custom && (
              <Badge variant="accent" size="xs">
                自定义板块
              </Badge>
            )}

            {hasReqOverride && (
              <span className="inline-flex items-center gap-1">
                <Tooltip
                  content={`原培养方案要求 ${formatCredits(requirement.base_required_credits)} 分，已手动自定义为 ${formatCredits(requirement.required_credits)} 分`}
                >
                  <Badge variant="info" size="xs">
                    已自定义
                  </Badge>
                </Tooltip>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onResetRequired(requirement.requirement_name)}
                  aria-label={`恢复 ${requirement.requirement_name} 原要求学分`}
                  className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-ink-tertiary hover:bg-hover hover:text-ink transition-colors"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  恢复要求
                </button>
              </span>
            )}

            {hasDelta && (
              <span className="inline-flex items-center gap-1">
                <Tooltip
                  content={`成绩单自动计算 ${formatCredits(requirement.auto_completed_credits)} 分，手动校准 ${formatSignedDelta(requirement.completed_credits_delta)} 分。\n后续挂科切换或结课归档仍会在此校准值基础上动态更新！`}
                >
                  <Badge variant="accent" size="xs" className="font-mono">
                    手动校准 {formatSignedDelta(requirement.completed_credits_delta)}
                  </Badge>
                </Tooltip>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onResetCompleted(requirement.requirement_name)}
                  aria-label={`恢复 ${requirement.requirement_name} 已修学分自动计算`}
                  className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-accent-text hover:bg-accent-soft transition-colors"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  恢复自动
                </button>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant={editing ? "subtle" : "outline"}
              size="xs"
              disabled={busy}
              onClick={() => (editing ? setEditing(false) : openEditor("required"))}
              leftIcon={<Pencil className="h-3 w-3" aria-hidden="true" />}
              aria-expanded={editing}
            >
              {editing ? "收起编辑" : "编辑学分"}
            </Button>

            {needsGapFill && (
              <Button
                variant={remainingCredits > 0 ? "primary" : "subtle"}
                size="xs"
                onClick={() =>
                  onJumpGapFill(requirement.category_norm || requirement.requirement_name)
                }
                leftIcon={<Sparkles className="h-3 w-3" aria-hidden="true" />}
                rightIcon={<ArrowUpRight className="h-3 w-3" aria-hidden="true" />}
              >
                去选补差课
              </Button>
            )}

            <Button
              variant="ghost"
              size="icon-sm"
              disabled={busy}
              aria-label={`删除板块 ${requirement.requirement_name}`}
              title="删除该板块"
              onClick={() => onRequestDelete(requirement)}
              className="text-ink-tertiary hover:text-danger-text hover:bg-danger-soft/50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* 3-Segment Stacked Progress Bar: Emerald (已修) + Sky (正式选定·在修) + Indigo (备选拟修) */}
        <div className="space-y-1.5">
          <div
            className="h-2.5 w-full overflow-hidden rounded-full bg-subtle flex"
            role="progressbar"
            aria-label={`${requirement.requirement_name} 学分完成进度`}
            aria-valuenow={Math.round(Math.min(100, completedPct + committedPct + selectedPct))}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            {completedPct > 0 && (
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${completedPct}%` }}
              />
            )}
            {committedPct > 0 && (
              <div
                className="h-full bg-sky-500 transition-all duration-300"
                style={{ width: `${committedPct}%` }}
              />
            )}
            {selectedPct > 0 && (
              <div
                className="h-full bg-indigo-500 transition-all duration-300"
                style={{ width: `${selectedPct}%` }}
              />
            )}
          </div>

          {/* 5 Compact Metric Tiles — click 毕业要求 or 已修学分 directly to edit */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-xs tabular-nums">
            <button
              type="button"
              onClick={() => openEditor("required")}
              title="点击修改要求学分"
              className="group/metric rounded-lg bg-subtle/55 hover:bg-hover px-2 py-1.5 flex items-center justify-between gap-1 text-left transition-colors min-w-0"
            >
              <span className="inline-flex items-center gap-1 text-ink-tertiary group-hover/metric:text-ink whitespace-nowrap truncate">
                毕业要求
                <Pencil className="h-2.5 w-2.5 shrink-0 opacity-55 group-hover/metric:opacity-100" aria-hidden="true" />
              </span>
              <strong className="font-mono text-ink shrink-0">{formatCredits(reqCredits)}</strong>
            </button>

            <button
              type="button"
              onClick={() => openEditor("completed")}
              title="点击手动校准已修学分"
              className="group/metric rounded-lg bg-success-soft/45 hover:bg-success-soft/75 px-2 py-1.5 flex items-center justify-between gap-1 text-left transition-colors min-w-0"
            >
              <span className="inline-flex items-center gap-1 text-success-text whitespace-nowrap truncate">
                已修学分
                <Pencil className="h-2.5 w-2.5 shrink-0 opacity-55 group-hover/metric:opacity-100" aria-hidden="true" />
              </span>
              <strong className="font-mono text-success-text shrink-0">
                {formatCredits(completedCredits)}
              </strong>
            </button>

            <div className="rounded-lg bg-info-soft/50 px-2 py-1.5 flex items-center justify-between gap-1 min-w-0">
              <span className="text-info-text whitespace-nowrap truncate">正式选定·在修</span>
              <strong className="font-mono text-info-text shrink-0">
                +{formatCredits(committedCredits)}
              </strong>
            </div>

            <div className="rounded-lg bg-accent-soft/45 px-2 py-1.5 flex items-center justify-between gap-1 min-w-0">
              <span className="text-accent-text whitespace-nowrap truncate">备选拟修</span>
              <strong className="font-mono text-accent-text shrink-0">
                +{formatCredits(selectedCredits)}
              </strong>
            </div>

            <div
              className={cn(
                "col-span-2 sm:col-span-1 rounded-lg px-2 py-1.5 flex items-center justify-between gap-1 min-w-0",
                remainingCredits > 0 ? "bg-danger-soft/45" : "bg-subtle/55",
              )}
            >
              <span
                className={cn(
                  "whitespace-nowrap truncate",
                  remainingCredits > 0 ? "text-danger-text" : "text-ink-tertiary",
                )}
              >
                剩余缺口
              </span>
              <strong
                className={cn(
                  "font-mono shrink-0",
                  remainingCredits > 0 ? "text-danger-text" : "text-success-text",
                )}
              >
                {remainingCredits > 0 ? formatCredits(remainingCredits) : "0"}
              </strong>
            </div>
          </div>
        </div>

        {/* Inline Numeric Editor */}
        {editing && (
          <GraduationInlineEditor
            requirement={requirement}
            focusField={focusField}
            saving={busy}
            onSave={async (values) => {
              await onSaveEdit(requirement, values);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
            onResetRequired={async () => {
              await onResetRequired(requirement.requirement_name);
              setEditing(false);
            }}
            onResetCompleted={async () => {
              await onResetCompleted(requirement.requirement_name);
              setEditing(false);
            }}
          />
        )}
      </div>

      {/* Expandable 3-Tier Course Breakdown */}
      {expanded && (
        <div className="border-t border-line bg-subtle/30 px-4 py-3.5 space-y-3.5">
          <GraduationCourseBucketList
            title={`已修课程 (${requirement.completed_courses.length})`}
            courses={requirement.completed_courses}
            emptyText="该板块暂无已修课程记录"
            tone="success"
            onOpenCourse={onOpenCourse}
          />
          <GraduationCommittedBucketList
            title={`正式选定·在修（全学期固定） (${committedCourses.length})`}
            courses={committedCourses}
            emptyText="暂无跨学期或本学期正式选定且未结课的课程"
            removingCommittedKey={removingCommittedKey}
            onOpenCourse={onOpenCourse}
            onRemoveCommitted={onRemoveCommitted}
            onOpenArchiveModal={onOpenArchiveModal}
          />
          <GraduationCourseBucketList
            title={`当前备选拟修 (${requirement.selected_courses.length})`}
            courses={requirement.selected_courses}
            emptyText="当前选课方案暂未选择该板块的备选课程"
            tone="accent"
            onOpenCourse={onOpenCourse}
          />
        </div>
      )}
    </Card>
  );
}
