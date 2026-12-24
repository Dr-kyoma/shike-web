import { useState } from "react";
import { Archive, ChevronDown, ChevronRight, Pin, RotateCcw, Trash2 } from "lucide-react";
import type {
  GraduationCommittedCourse,
  GraduationCourseItem,
  GraduationRequirementItem,
} from "@/api/types";
import { Badge, Button, Card, Dialog } from "@/components/common";
import { cn } from "@/utils/cn";
import { formatCredits } from "@/utils/course";

export function GraduationCourseBucketList({
  title,
  courses,
  emptyText,
  tone,
  onOpenCourse,
}: {
  title: string;
  courses: GraduationCourseItem[];
  emptyText: string;
  tone: "success" | "accent" | "neutral";
  onOpenCourse: (course: GraduationCourseItem) => void;
}) {
  const dotClass =
    tone === "success"
      ? "bg-emerald-500"
      : tone === "accent"
        ? "bg-indigo-500"
        : "bg-ink-tertiary";

  return (
    <div className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-ink-secondary">
        <span className={cn("h-2 w-2 rounded-full shrink-0", dotClass)} aria-hidden="true" />
        <span>{title}</span>
      </h3>
      {courses.length === 0 ? (
        <p className="text-xs text-ink-muted py-0.5 pl-3.5">{emptyText}</p>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {courses.map((c, idx) => (
            <li key={`${c.course_code}-${c.course_name}-${c.term}-${idx}`}>
              <button
                type="button"
                onClick={() => onOpenCourse(c)}
                className="w-full flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-left text-xs hover:border-accent-border hover:bg-hover/50 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {c.course_code && (
                      <span className="font-mono text-[11px] text-ink-tertiary shrink-0">
                        {c.course_code}
                      </span>
                    )}
                    <span className="font-medium text-ink truncate">{c.course_name}</span>
                  </div>
                  {(c.term || c.score || c.teacher) && (
                    <div className="text-[11px] text-ink-tertiary truncate">
                      {[c.term, c.score ? `成绩 ${c.score}` : "", c.teacher]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  )}
                </div>
                <Badge variant={tone} size="xs" className="shrink-0 font-mono">
                  {formatCredits(c.credits)} 分
                </Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function GraduationCommittedBucketList({
  title,
  courses,
  emptyText,
  removingCommittedKey,
  onOpenCourse,
  onRemoveCommitted,
  onOpenArchiveModal,
}: {
  title: string;
  courses: GraduationCommittedCourse[];
  emptyText: string;
  removingCommittedKey?: string | null;
  onOpenCourse: (course: GraduationCourseItem) => void;
  onRemoveCommitted: (course: GraduationCommittedCourse) => void;
  onOpenArchiveModal: () => void;
}) {
  return (
    <div className="rounded-xl border border-info-border/50 bg-info-soft/20 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-info-text">
          <span className="h-2 w-2 rounded-full bg-sky-500 shrink-0" aria-hidden="true" />
          <Pin className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{title}</span>
        </h3>
        {courses.length > 0 && (
          <Button
            variant="outline"
            size="xs"
            onClick={onOpenArchiveModal}
            leftIcon={<Archive className="h-3 w-3" aria-hidden="true" />}
            className="border-info-border/70 bg-surface text-info-text hover:bg-info-soft/60"
          >
            去结课归档
          </Button>
        )}
      </div>

      {courses.length === 0 ? (
        <p className="text-xs text-ink-muted py-0.5 pl-3.5">{emptyText}</p>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {courses.map((c, idx) => {
            const removeId = `${c.term}::${c.course_key}`;
            const isRemoving = removingCommittedKey === removeId;

            return (
              <li
                key={`${c.term}-${c.course_key || c.course_code}-${idx}`}
                className="rounded-lg border border-info-border/60 bg-surface px-2.5 py-2 space-y-1.5 hover:border-info-border transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenCourse(c)}
                    className="min-w-0 flex-1 text-left group/item"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {c.course_code && (
                        <span className="font-mono text-[11px] text-ink-tertiary shrink-0">
                          {c.course_code}
                        </span>
                      )}
                      <span className="text-xs font-medium text-ink group-hover/item:text-info-text transition-colors truncate">
                        {c.course_name}
                      </span>
                    </div>
                  </button>

                  <Badge variant="info" size="xs" className="shrink-0 font-mono">
                    {formatCredits(c.credits)} 分
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Badge
                      variant="info"
                      size="xs"
                      className="text-[10px] px-1.5 py-0 max-w-[190px]"
                      title={c.term || "未注明学期"}
                    >
                      {c.term || "未注明学期"}
                    </Badge>
                    {c.teacher && (
                      <span className="text-[11px] text-ink-tertiary truncate" title={c.teacher}>
                        {c.teacher}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isRemoving}
                    onClick={() => onRemoveCommitted(c)}
                    aria-label={`退选移除 ${c.course_name} (${c.term})`}
                    className="inline-flex items-center gap-1 rounded-md border border-danger-border/60 bg-danger-soft/45 px-2 py-0.5 text-[11px] font-medium text-danger-text hover:bg-danger-soft transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    {isRemoving ? "移除中..." : "退选移除"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function GraduationUnclassifiedCard({
  completedCourses,
  committedCourses,
  selectedCourses,
  removingCommittedKey,
  onOpenCourse,
  onRemoveCommitted,
  onOpenArchiveModal,
}: {
  completedCourses: GraduationCourseItem[];
  committedCourses: GraduationCommittedCourse[];
  selectedCourses: GraduationCourseItem[];
  removingCommittedKey?: string | null;
  onOpenCourse: (course: GraduationCourseItem) => void;
  onRemoveCommitted: (course: GraduationCommittedCourse) => void;
  onOpenArchiveModal: () => void;
}) {
  const [open, setOpen] = useState(false);
  const total = completedCourses.length + committedCourses.length + selectedCourses.length;

  return (
    <Card>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left text-xs font-semibold text-ink-secondary hover:bg-hover/40 transition-colors"
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          {open ? (
            <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">
            未归类入上述选修板块的课程（如专业必修课或其他课程）
          </span>
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {committedCourses.length > 0 && (
            <Badge variant="info" size="xs">
              在修 {committedCourses.length} 门
            </Badge>
          )}
          <Badge variant="neutral" size="xs">{total} 门</Badge>
        </div>
      </button>

      {open && (
        <div className="border-t border-line p-4 space-y-4 text-xs">
          {committedCourses.length > 0 && (
            <GraduationCommittedBucketList
              title={`未归类正式选定·在修（全学期固定） (${committedCourses.length})`}
              courses={committedCourses}
              emptyText="暂无未归类正式选定课程"
              removingCommittedKey={removingCommittedKey}
              onOpenCourse={onOpenCourse}
              onRemoveCommitted={onRemoveCommitted}
              onOpenArchiveModal={onOpenArchiveModal}
            />
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(
              [
                ["未归类已修课程", completedCourses, "neutral"],
                ["未归类备选课程", selectedCourses, "accent"],
              ] as const
            ).map(([label, list, badgeVariant]) => (
              <div key={label} className="space-y-2">
                <h3 className="font-semibold text-ink-secondary">
                  {label} ({list.length})
                </h3>
                {list.length === 0 ? (
                  <p className="text-ink-muted">暂无记录</p>
                ) : (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto custom-scroll pr-1">
                    {list.map((c, idx) => (
                      <button
                        key={`${c.course_code}-${idx}`}
                        type="button"
                        onClick={() => onOpenCourse(c)}
                        className="w-full flex items-center justify-between gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-left hover:border-accent-border"
                      >
                        <span className="truncate text-ink">
                          <span className="font-mono text-ink-tertiary mr-1.5">{c.course_code}</span>
                          {c.course_name}
                        </span>
                        <Badge variant={badgeVariant} size="xs" className="shrink-0 font-mono">
                          {formatCredits(c.credits)} 分
                        </Badge>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

export function GraduationConfirmDialogs({
  deleteTarget,
  deleting,
  onCloseDelete,
  onConfirmDelete,
  resetAllOpen,
  resettingAll,
  onCloseResetAll,
  onConfirmResetAll,
}: {
  deleteTarget: GraduationRequirementItem | null;
  deleting: boolean;
  onCloseDelete: () => void;
  onConfirmDelete: () => void;
  resetAllOpen: boolean;
  resettingAll: boolean;
  onCloseResetAll: () => void;
  onConfirmResetAll: () => void;
}) {
  return (
    <>
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && onCloseDelete()}
        title="确认删除毕业板块"
        subtitle={
          deleteTarget?.is_custom
            ? "该板块为手动新增的自定义板块，删除后将从毕业进度中移除。"
            : "删除后将隐藏此培养方案板块；如需恢复，可随时点击顶部「重置全部手动修改」。"
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" disabled={deleting} onClick={onCloseDelete}>
              取消
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleting}
              onClick={onConfirmDelete}
              leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              确认删除
            </Button>
          </>
        }
      >
        {deleteTarget && (
          <div className="rounded-xl border border-line bg-subtle/50 p-3.5 text-xs space-y-1">
            <div className="font-semibold text-sm text-ink">{deleteTarget.requirement_name}</div>
            <div className="text-ink-secondary tabular-nums">
              要求 {formatCredits(deleteTarget.required_credits)} 学分 · 已修{" "}
              {formatCredits(deleteTarget.completed_credits)} 学分
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        open={resetAllOpen}
        onClose={() => !resettingAll && onCloseResetAll()}
        title="重置全部手动修改"
        subtitle="将清除所有手动校准的学分增量、自定义要求学分、自定义板块及隐藏板块，恢复为成绩单与培养方案默认测算结果。"
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" disabled={resettingAll} onClick={onCloseResetAll}>
              取消
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={resettingAll}
              onClick={onConfirmResetAll}
              leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              确认重置
            </Button>
          </>
        }
      >
        <p className="text-xs text-ink-secondary leading-relaxed">
          此操作仅影响毕业学分板块的手动校准与自定义板块，不会删除你在「已修课程」中维护的成绩或挂科标记。
        </p>
      </Dialog>
    </>
  );
}
