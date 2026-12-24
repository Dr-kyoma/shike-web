import { useCallback, useEffect, useMemo, useState } from "react";
import { Award, Plus, Trash2 } from "lucide-react";
import { ApiError } from "@/api/client";
import type {
  CompletedCourseRecord,
  CompletedSummary,
  CreateCompletedCourseRequest,
  UpdateCompletedCourseRequest,
} from "@/api/types";
import { Button, Dialog, EmptyState, SkeletonRows } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { CompletedCourseModal } from "./CompletedCourseModal";
import { CompletedCourseTable } from "./CompletedCourseTable";
import { CompletedFilterBar } from "./CompletedFilterBar";
import { CompletedSummaryHeader, type CompletedStatusFilter } from "./CompletedSummaryHeader";

const EMPTY_SUMMARY: CompletedSummary = {
  total_courses: 0,
  passed_count: 0,
  failed_count: 0,
  pending_count: 0,
  total_earned_credits: 0,
  total_attempted_credits: 0,
  failed_credits: 0,
  required_credits: 0,
  elective_credits: 0,
};

export function CompletedWorkspace() {
  const completedData = usePlannerStore((s) => s.completedData);
  const completedSummary = usePlannerStore((s) => s.completedSummary);
  const completedLoading = usePlannerStore((s) => s.completedLoading);
  const refreshCompleted = usePlannerStore((s) => s.refreshCompleted);
  const createCompletedCourse = usePlannerStore((s) => s.createCompletedCourse);
  const updateCompletedCourse = usePlannerStore((s) => s.updateCompletedCourse);
  const deleteCompletedCourse = usePlannerStore((s) => s.deleteCompletedCourse);
  const currentTerm = usePlannerStore((s) => s.currentTerm);
  const terms = usePlannerStore((s) => s.terms);
  const filterOptions = usePlannerStore((s) => s.filterOptions);
  const graduationData = usePlannerStore((s) => s.graduationData);
  const openCourseDetail = usePlannerStore((s) => s.openCourseDetail);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const [term, setTerm] = useState("");
  const [categoryNorm, setCategoryNorm] = useState("");
  const [status, setStatus] = useState<CompletedStatusFilter>("all");
  const [keywordInput, setKeywordInput] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<CompletedCourseRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CompletedCourseRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedKeyword(keywordInput.trim()), 170);
    return () => window.clearTimeout(timer);
  }, [keywordInput]);

  const queryParams = useMemo(
    () => ({
      term: term || undefined,
      category_norm: categoryNorm || undefined,
      status,
      keyword: debouncedKeyword || undefined,
    }),
    [term, categoryNorm, status, debouncedKeyword],
  );

  useEffect(() => {
    void refreshCompleted(queryParams);
  }, [queryParams, refreshCompleted]);

  const summary = completedData?.summary ?? completedSummary ?? EMPTY_SUMMARY;
  const filteredSummary = completedData?.filtered_summary ?? summary;
  const rows = completedData?.rows ?? [];
  const completedFilterOptions = completedData?.filter_options ?? { terms: [], categories: [] };

  const allTermOptions = useMemo(
    () => Array.from(new Set([currentTerm, ...completedFilterOptions.terms, ...terms].filter(Boolean))),
    [currentTerm, completedFilterOptions.terms, terms],
  );

  const allCategoryOptions = useMemo(
    () =>
      Array.from(
        new Set(
          [
            ...(graduationData?.requirements.map((r) => r.requirement_name) ?? []),
            ...completedFilterOptions.categories,
            ...(filterOptions?.category_norm ?? []),
          ].filter(Boolean),
        ),
      ),
    [graduationData, completedFilterOptions.categories, filterOptions],
  );

  const handleToggleFailed = useCallback(
    async (row: CompletedCourseRecord) => {
      const nextFailed = !row.is_failed;
      setTogglingId(row.id);
      try {
        await updateCompletedCourse(row.id, { is_failed: nextFailed });
        pushToast(
          nextFailed
            ? `已将「${row.course_name}」标为挂科，毕业学分与查选课重修标记已同步更新`
            : `已取消「${row.course_name}」的挂科标记，学分已恢复计入`,
          nextFailed ? "warning" : "success",
        );
      } catch (err) {
        pushToast(err instanceof ApiError ? err.message : "切换挂科状态失败", "error");
      } finally {
        setTogglingId(null);
      }
    },
    [updateCompletedCourse, pushToast],
  );

  const handleCreate = useCallback(
    async (payload: CreateCompletedCourseRequest) => {
      setSubmitting(true);
      try {
        await createCompletedCourse(payload);
        setModalOpen(false);
        setEditingRow(null);
        pushToast(`已补录已修课程：${payload.course_name}`, "success");
      } catch (err) {
        pushToast(err instanceof ApiError ? err.message : "补录课程失败", "error");
      } finally {
        setSubmitting(false);
      }
    },
    [createCompletedCourse, pushToast],
  );

  const handleUpdate = useCallback(
    async (recordId: number, payload: UpdateCompletedCourseRequest) => {
      setSubmitting(true);
      try {
        await updateCompletedCourse(recordId, payload);
        setModalOpen(false);
        setEditingRow(null);
        pushToast(`已更新课程记录：${payload.course_name || "已修课程"}`, "success");
      } catch (err) {
        pushToast(err instanceof ApiError ? err.message : "更新课程记录失败", "error");
      } finally {
        setSubmitting(false);
      }
    },
    [updateCompletedCourse, pushToast],
  );

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteCompletedCourse(deleteTarget.id);
      pushToast(`已删除记录：${deleteTarget.course_name}`, "info");
      setDeleteTarget(null);
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : "删除记录失败", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleResetFilters = () => {
    setTerm("");
    setCategoryNorm("");
    setStatus("all");
    setKeywordInput("");
    setDebouncedKeyword("");
  };

  const openCreateModal = () => {
    setEditingRow(null);
    setModalOpen(true);
  };

  return (
    <div className="space-y-4">
      <CompletedSummaryHeader
        summary={summary}
        activeStatus={status}
        loading={completedLoading}
        onSelectStatus={setStatus}
        onRefresh={() => void refreshCompleted(queryParams)}
        onOpenCreate={openCreateModal}
      />

      <CompletedFilterBar
        term={term}
        categoryNorm={categoryNorm}
        status={status}
        keyword={keywordInput}
        filterOptions={completedFilterOptions}
        summary={summary}
        filteredSummary={filteredSummary}
        queryMs={completedData?.query_ms}
        onChangeTerm={setTerm}
        onChangeCategory={setCategoryNorm}
        onChangeStatus={setStatus}
        onChangeKeyword={setKeywordInput}
        onReset={handleResetFilters}
      />

      {completedLoading && !completedData ? (
        <SkeletonRows count={8} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Award className="h-5 w-5" />}
          title={summary.total_courses === 0 ? "暂无已修课程记录" : "当前筛选条件下无匹配课程"}
          description={
            summary.total_courses === 0
              ? "可前往「数据管理」导入成绩单，或点击上方「手动补录课程」添加记录。"
              : "请尝试调整学期、毕业板块、状态或搜索关键词。"
          }
          action={
            summary.total_courses === 0 ? (
              <Button variant="primary" size="sm" onClick={openCreateModal} leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}>
                手动补录课程
              </Button>
            ) : (
              <Button variant="secondary" size="sm" onClick={handleResetFilters}>
                清空筛选条件
              </Button>
            )
          }
        />
      ) : (
        <CompletedCourseTable
          rows={rows}
          togglingId={togglingId}
          onToggleFailed={(row) => void handleToggleFailed(row)}
          onEdit={(row) => {
            setEditingRow(row);
            setModalOpen(true);
          }}
          onRequestDelete={setDeleteTarget}
          onOpenDetail={(row) => row.course_code && openCourseDetail(row.course_code)}
        />
      )}

      <CompletedCourseModal
        open={modalOpen}
        editingRow={editingRow}
        defaultTerm={currentTerm}
        termOptions={allTermOptions}
        categoryOptions={allCategoryOptions}
        submitting={submitting}
        onClose={() => !submitting && (setModalOpen(false), setEditingRow(null))}
        onCreate={handleCreate}
        onUpdate={handleUpdate}
      />

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="确认删除已修课程记录"
        subtitle="删除后将即时重算毕业学分与选课已修状态，该操作无法撤销。"
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" disabled={deleting} onClick={() => setDeleteTarget(null)}>
              取消
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleting}
              onClick={() => void handleConfirmDelete()}
              leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              确认删除
            </Button>
          </>
        }
      >
        {deleteTarget && (
          <div className="rounded-xl border border-line bg-subtle/50 p-3.5 text-xs space-y-1.5">
            <div className="font-semibold text-sm text-ink">{deleteTarget.course_name}</div>
            <div className="text-ink-secondary">
              {[
                deleteTarget.course_code || "无代码",
                deleteTarget.term || "未知学期",
                `学分 ${deleteTarget.credits}`,
                deleteTarget.score ? `成绩 ${deleteTarget.score}` : "待出分",
              ].join(" · ")}
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
