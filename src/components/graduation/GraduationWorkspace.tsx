import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Copy,
  Download,
  GraduationCap,
  Plus,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { ApiError } from "@/api/client";
import type {
  CreateGraduationRequirementRequest,
  GraduationCommittedCourse,
  GraduationCourseItem,
  GraduationRequirementItem,
} from "@/api/types";
import { Button, EmptyState, SkeletonRows } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { formatCredits } from "@/utils/course";
import { copyText, downloadTextFile } from "@/utils/export";
import { CreditProgressRing } from "./CreditProgressRing";
import {
  GraduationConfirmDialogs,
  GraduationUnclassifiedCard,
} from "./GraduationAuxiliary";
import { GraduationBucketModal } from "./GraduationBucketModal";
import { GraduationModuleCard } from "./GraduationModuleCard";

export function GraduationWorkspace() {
  const graduationData = usePlannerStore((s) => s.graduationData);
  const graduationLoading = usePlannerStore((s) => s.graduationLoading);
  const refreshGraduation = usePlannerStore((s) => s.refreshGraduation);
  const updateGraduationRequirement = usePlannerStore((s) => s.updateGraduationRequirement);
  const createGraduationRequirement = usePlannerStore((s) => s.createGraduationRequirement);
  const deleteGraduationRequirement = usePlannerStore((s) => s.deleteGraduationRequirement);
  const resetGraduationRequirements = usePlannerStore((s) => s.resetGraduationRequirements);
  const removeCommittedCourse = usePlannerStore((s) => s.removeCommittedCourse);
  const setArchiveModalOpen = usePlannerStore((s) => s.setArchiveModalOpen);
  const filterOptions = usePlannerStore((s) => s.filterOptions);
  const jumpToGapFill = usePlannerStore((s) => s.jumpToGapFill);
  const openCourseDetail = usePlannerStore((s) => s.openCourseDetail);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const [busyRequirement, setBusyRequirement] = useState<string | null>(null);
  const [removingCommittedKey, setRemovingCommittedKey] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<GraduationRequirementItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resetAllOpen, setResetAllOpen] = useState(false);
  const [resettingAll, setResettingAll] = useState(false);

  useEffect(() => {
    if (!graduationData && !graduationLoading) void refreshGraduation();
  }, [graduationData, graduationLoading, refreshGraduation]);

  const handleOpenCourse = (course: GraduationCourseItem) => {
    if (!course.course_code) {
      pushToast("该记录缺少课程代码，无法查看详情", "warning");
      return;
    }
    openCourseDetail(course.course_code);
  };

  const handleSaveEdit = async (
    req: GraduationRequirementItem,
    values: { requiredCredits: number; targetCompletedCredits: number },
  ) => {
    setBusyRequirement(req.requirement_name);
    try {
      await updateGraduationRequirement({
        requirement_name: req.requirement_name,
        required_credits: values.requiredCredits,
        target_completed_credits: values.targetCompletedCredits,
      });
      pushToast(`已保存「${req.requirement_name}」学分设置`, "success");
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : "保存学分修改失败", "error");
    } finally {
      setBusyRequirement(null);
    }
  };

  const handleResetField = async (requirementName: string, field: "required" | "completed") => {
    setBusyRequirement(requirementName);
    try {
      await updateGraduationRequirement({
        requirement_name: requirementName,
        reset_required: field === "required" || undefined,
        reset_completed: field === "completed" || undefined,
      });
      pushToast(
        field === "required"
          ? `已恢复「${requirementName}」原方案要求学分`
          : `已恢复「${requirementName}」已修学分自动计算`,
        "info",
      );
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : "恢复自动设置失败", "error");
    } finally {
      setBusyRequirement(null);
    }
  };

  const handleCreateBucket = async (
    payload: Omit<CreateGraduationRequirementRequest, "selected_courses">,
  ) => {
    setCreating(true);
    try {
      await createGraduationRequirement(payload);
      setCreateOpen(false);
      pushToast(`已新增自定义板块：${payload.requirement_name}`, "success");
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : "新增毕业板块失败", "error");
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteGraduationRequirement(deleteTarget.requirement_name);
      pushToast(`已删除板块：${deleteTarget.requirement_name}`, "info");
      setDeleteTarget(null);
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : "删除板块失败", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmResetAll = async () => {
    setResettingAll(true);
    try {
      await resetGraduationRequirements();
      setResetAllOpen(false);
      pushToast("已重置全部手动修改，恢复培养方案默认基线", "success");
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : "重置失败", "error");
    } finally {
      setResettingAll(false);
    }
  };

  const handleRemoveCommitted = async (course: GraduationCommittedCourse) => {
    if (!course.course_key) {
      pushToast("该记录缺少课程标识，无法移除", "warning");
      return;
    }
    const lockId = `${course.term}::${course.course_key}`;
    setRemovingCommittedKey(lockId);
    try {
      await removeCommittedCourse(course.term, course.course_key);
      pushToast(
        `已退选移除「${course.course_name}」${course.term ? `（${course.term}）` : ""}`,
        "info",
      );
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : "退选移除失败", "error");
    } finally {
      setRemovingCommittedKey(null);
    }
  };

  const formatRequirementStatusText = (r: GraduationRequirementItem) => {
    if (r.status === "completed") return "已满足";
    if (r.status === "committed_complete") return "选定后满足";
    if (r.status === "will_complete") return "备选后满足";
    return `仍差 ${formatCredits(r.remaining_credits)} 分`;
  };

  const handleCopySummary = async () => {
    if (!graduationData?.requirements.length) return pushToast("暂无毕业进度数据", "warning");
    const s = graduationData.summary;
    const lines = [
      `【拾课】毕业选修学分达成预估（总要求 ${formatCredits(s.total_required_credits)} 分 · 已修 ${formatCredits(s.total_completed_credits)} 分 · 正式选定·在修 +${formatCredits(s.total_committed_credits)} 分 · 当前备选 +${formatCredits(s.total_selected_credits)} 分 · 仍缺 ${formatCredits(s.total_remaining_credits)} 分）：`,
      ...graduationData.requirements.map((r, i) => {
        const statusText = formatRequirementStatusText(r);
        return `${i + 1}. ${r.requirement_name}：要求 ${formatCredits(r.required_credits)} | 已修 ${formatCredits(r.completed_credits)} | 正式选定·在修 +${formatCredits(r.committed_credits)} | 备选 +${formatCredits(r.selected_credits)} | 预计 ${formatCredits(r.projected_credits)} (${statusText})`;
      }),
    ];
    const ok = await copyText(lines.join("\n"));
    pushToast(ok ? "已复制毕业学分进度摘要" : "复制失败", ok ? "success" : "error");
  };

  const handleDownloadReport = () => {
    if (!graduationData?.requirements.length) return pushToast("暂无毕业进度数据", "warning");
    const s = graduationData.summary;
    const lines = [
      "毕业学分进度审核表（拾课 Web）",
      `生成时间：${new Date().toLocaleString()}`,
      `总要求学分：${formatCredits(s.total_required_credits)} | 已修：${formatCredits(s.total_completed_credits)} | 正式选定·在修：+${formatCredits(s.total_committed_credits)} | 备选增加：+${formatCredits(s.total_selected_credits)} | 仍缺学分：${formatCredits(s.total_remaining_credits)}`,
      "----------------------------------------------------------------",
      ...graduationData.requirements.map((r) => {
        const statusText = formatRequirementStatusText(r);
        return `${r.requirement_name} | 要求 ${formatCredits(r.required_credits)} 分 | 已修 ${formatCredits(r.completed_credits)} 分 | 正式选定·在修 +${formatCredits(r.committed_credits)} 分 | 备选 +${formatCredits(r.selected_credits)} 分 | 预计 ${formatCredits(r.projected_credits)} 分 | 状态：${statusText}`;
      }),
    ];
    downloadTextFile("graduation_progress.txt", lines.join("\n"));
    pushToast("已下载毕业进度审核表", "success");
  };

  if (graduationLoading && !graduationData) return <SkeletonRows count={6} />;

  const hasRequirements = Boolean(graduationData && graduationData.requirements.length > 0);
  const hasAnyOverride = Boolean(graduationData?.summary.has_any_manual_override);

  return (
    <div className="space-y-5">
      {!graduationData || !hasRequirements ? (
        <EmptyState
          icon={<GraduationCap className="h-5 w-5" />}
          title="暂无毕业学分要求数据"
          description="请先前往「数据管理」导入毕业学分要求表格，或直接手动新增自定义毕业板块。"
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)} leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}>
                新增板块
              </Button>
              {hasAnyOverride && (
                <Button variant="danger-soft" size="sm" onClick={() => setResetAllOpen(true)}>
                  重置全部手动修改
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => void refreshGraduation()}>
                重新检测
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-ink">毕业学分达成概览</h2>
              <p className="text-xs text-ink-tertiary mt-0.5">
                点击任意板块的要求学分或已修学分即可手动校准，并支持一键定位无冲突补差课
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="xs" onClick={() => setCreateOpen(true)} leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}>
                新增板块
              </Button>
              {hasAnyOverride && (
                <Button variant="danger-soft" size="xs" onClick={() => setResetAllOpen(true)} leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}>
                  重置全部手动修改
                </Button>
              )}
              <Button variant="secondary" size="xs" loading={graduationLoading} onClick={() => void refreshGraduation()} leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}>
                刷新测算
              </Button>
              <Button variant="secondary" size="xs" onClick={handleCopySummary} leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}>
                复制摘要
              </Button>
              <Button variant="secondary" size="xs" onClick={handleDownloadReport} leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}>
                下载审核表
              </Button>
            </div>
          </div>

          <CreditProgressRing summary={graduationData.summary} requirements={graduationData.requirements} />

          {graduationData.warnings.length > 0 && (
            <div className="space-y-2">
              {graduationData.warnings.map((w, idx) => (
                <div key={idx} className="flex items-start gap-2 rounded-xl border border-warning-border bg-warning-soft/50 px-3.5 py-2.5 text-xs text-warning-text">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-3">
            {graduationData.requirements.map((req) => (
              <GraduationModuleCard
                key={req.requirement_name}
                requirement={req}
                busy={busyRequirement === req.requirement_name}
                removingCommittedKey={removingCommittedKey}
                onJumpGapFill={jumpToGapFill}
                onOpenCourse={handleOpenCourse}
                onRemoveCommitted={(course) => void handleRemoveCommitted(course)}
                onOpenArchiveModal={() => setArchiveModalOpen(true)}
                onSaveEdit={handleSaveEdit}
                onResetRequired={(name) => handleResetField(name, "required")}
                onResetCompleted={(name) => handleResetField(name, "completed")}
                onRequestDelete={setDeleteTarget}
              />
            ))}
          </div>

          <GraduationUnclassifiedCard
            completedCourses={graduationData.unclassified.completed_courses}
            committedCourses={graduationData.unclassified.committed_courses ?? []}
            selectedCourses={graduationData.unclassified.selected_courses}
            removingCommittedKey={removingCommittedKey}
            onOpenCourse={handleOpenCourse}
            onRemoveCommitted={(course) => void handleRemoveCommitted(course)}
            onOpenArchiveModal={() => setArchiveModalOpen(true)}
          />
        </>
      )}

      <GraduationBucketModal
        open={createOpen}
        categorySuggestions={filterOptions?.category_norm ?? []}
        submitting={creating}
        onClose={() => !creating && setCreateOpen(false)}
        onSubmit={handleCreateBucket}
      />

      <GraduationConfirmDialogs
        deleteTarget={deleteTarget}
        deleting={deleting}
        onCloseDelete={() => setDeleteTarget(null)}
        onConfirmDelete={() => void handleConfirmDelete()}
        resetAllOpen={resetAllOpen}
        resettingAll={resettingAll}
        onCloseResetAll={() => setResetAllOpen(false)}
        onConfirmResetAll={() => void handleConfirmResetAll()}
      />
    </div>
  );
}
