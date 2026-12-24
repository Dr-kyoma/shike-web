import { useMemo, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { Button, Dialog, EmptyState } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import {
  copyPlanSummary,
  exportPlanCsv,
  exportPlansBackupJson,
  findDuplicateCourseCodes,
} from "@/utils/cartExport";
import { cn } from "@/utils/cn";
import { computeUniqueCredits, hasUsableTime, toNumber, valueText } from "@/utils/course";
import { CartFilterControls } from "./CartFilterControls";
import { CartFooterActions } from "./CartFooterActions";
import { CreditBudgetBar, type CartAlertItem } from "./CreditBudgetBar";
import { PlanSwitcher } from "./PlanSwitcher";
import { SelectedCourseCard } from "./SelectedCourseCard";

export function SelectedCartRail() {
  const plans = usePlannerStore((s) => s.plans);
  const activePlanId = usePlannerStore((s) => s.activePlanId);
  const selectedRailOpen = usePlannerStore((s) => s.selectedRailOpen);
  const setSelectedRailOpen = usePlannerStore((s) => s.setSelectedRailOpen);
  const selectedFilterText = usePlannerStore((s) => s.selectedFilterText);
  const setSelectedFilterText = usePlannerStore((s) => s.setSelectedFilterText);
  const selectedStatusFilter = usePlannerStore((s) => s.selectedStatusFilter);
  const setSelectedStatusFilter = usePlannerStore((s) => s.setSelectedStatusFilter);
  const selectedSort = usePlannerStore((s) => s.selectedSort);
  const setSelectedSort = usePlannerStore((s) => s.setSelectedSort);
  const selectedWeek = usePlannerStore((s) => s.selectedWeek);
  const timetableData = usePlannerStore((s) => s.timetableData);
  const currentTerm = usePlannerStore((s) => s.currentTerm);
  const committedCourses = usePlannerStore((s) => s.committedCourses);
  const committedTermsSummary = usePlannerStore((s) => s.committedTermsSummary);
  const committedLoading = usePlannerStore((s) => s.committedLoading);
  const toggleCommitted = usePlannerStore((s) => s.toggleCommitted);
  const commitAllInPlan = usePlannerStore((s) => s.commitAllInPlan);
  const setArchiveModalOpen = usePlannerStore((s) => s.setArchiveModalOpen);
  const toggleTimetable = usePlannerStore((s) => s.toggleTimetable);
  const removeSelected = usePlannerStore((s) => s.removeSelected);
  const addAllSelectedToTimetable = usePlannerStore((s) => s.addAllSelectedToTimetable);
  const clearSelected = usePlannerStore((s) => s.clearSelected);
  const setCreditLimit = usePlannerStore((s) => s.setCreditLimit);
  const importBackupPayload = usePlannerStore((s) => s.importBackupPayload);
  const openCourseDetail = usePlannerStore((s) => s.openCourseDetail);
  const setHoveredCourse = usePlannerStore((s) => s.setHoveredCourse);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [committingKey, setCommittingKey] = useState<string | null>(null);
  const [committingAll, setCommittingAll] = useState(false);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) || plans[0],
    [plans, activePlanId],
  );
  const selectedCourses = activePlan.selectedCourses;
  const timetableKeySet = useMemo(
    () => new Set(activePlan.timetableCourses.map((c) => c.key)),
    [activePlan.timetableCourses],
  );
  const committedKeySet = useMemo(
    () => new Set(committedCourses.map((c) => c.course_key)),
    [committedCourses],
  );
  const duplicateCourseCodes = useMemo(
    () => findDuplicateCourseCodes(selectedCourses),
    [selectedCourses],
  );

  const conflictByKey = useMemo(() => {
    const map = new Map<string, string[]>();
    const all = [...(timetableData?.conflicts || []), ...(timetableData?.preview_conflicts || [])];
    for (const c of all) {
      if (c.course_a_key) {
        map.set(c.course_a_key, [...(map.get(c.course_a_key) || []), `${c.course_b} (${c.conflict_time})`]);
      }
      if (c.course_b_key) {
        map.set(c.course_b_key, [...(map.get(c.course_b_key) || []), `${c.course_a} (${c.conflict_time})`]);
      }
    }
    return map;
  }, [timetableData]);

  const totalCredits = useMemo(() => computeUniqueCredits(selectedCourses), [selectedCourses]);
  const committedInPlan = useMemo(
    () => selectedCourses.filter((c) => committedKeySet.has(c.key)),
    [selectedCourses, committedKeySet],
  );
  const committedCount = committedInPlan.length;
  const uncommittedCount = selectedCourses.length - committedCount;
  const committedCredits = useMemo(() => computeUniqueCredits(committedInPlan), [committedInPlan]);
  const inTimetableCount = useMemo(
    () => selectedCourses.filter((c) => timetableKeySet.has(c.key)).length,
    [selectedCourses, timetableKeySet],
  );
  const activeSummaryTerms = useMemo(
    () => committedTermsSummary.filter((item) => item.count > 0),
    [committedTermsSummary],
  );
  const otherTermsCommittedCount = useMemo(
    () =>
      activeSummaryTerms
        .filter((item) => item.term !== currentTerm)
        .reduce((sum, item) => sum + item.count, 0),
    [activeSummaryTerms, currentTerm],
  );
  const hasAnyPendingArchive =
    committedCourses.length > 0 || activeSummaryTerms.length > 0;

  const alerts = useMemo<CartAlertItem[]>(() => {
    const list: CartAlertItem[] = [];
    for (const c of timetableData?.conflicts || []) {
      list.push({ type: "conflict", text: `课表冲突：${c.conflict_time}（${c.course_a} ↔ ${c.course_b}）` });
    }
    for (const row of selectedCourses) {
      const label = `${row.course_code ? `${row.course_code} ` : ""}${row.course_name || "未命名课程"}`;
      if (row.is_completed === 1) {
        list.push({ type: "warn", text: `${label}：该课程已修过，请注意避免重复修读。` });
      }
      if (!hasUsableTime(row) && row.is_online !== 1) {
        list.push({ type: "warn", text: `${label}：缺少上课时间，无法精确排重冲突。` });
      }
    }
    for (const code of duplicateCourseCodes) {
      list.push({ type: "warn", text: `课程 ${code} 在备选中包含多个班次（总学分已按单门去重）。` });
    }
    return list;
  }, [selectedCourses, timetableData, duplicateCourseCodes]);

  const filteredRows = useMemo(() => {
    const q = selectedFilterText.trim().toLowerCase();
    const rows = selectedCourses.filter((item) => {
      const committed = committedKeySet.has(item.key);
      if ((selectedStatusFilter === "committed" || selectedStatusFilter === "actual") && !committed) {
        return false;
      }
      if ((selectedStatusFilter === "candidate" || selectedStatusFilter === "not_actual") && committed) {
        return false;
      }
      if (selectedStatusFilter === "timetable" && !timetableKeySet.has(item.key)) return false;
      if (selectedStatusFilter === "not_timetable" && timetableKeySet.has(item.key)) return false;
      if (selectedStatusFilter === "conflict" && (conflictByKey.get(item.key)?.length ?? 0) === 0) {
        return false;
      }
      if (selectedStatusFilter === "completed" && item.is_completed !== 1) return false;
      if (selectedStatusFilter === "required" && item.is_required !== 1) return false;
      if (selectedStatusFilter === "online" && item.is_online !== 1) return false;
      if (selectedStatusFilter === "no_time" && (hasUsableTime(item) || item.is_online === 1)) {
        return false;
      }
      if (!q) return true;
      const hay = [
        item.course_name,
        item.course_code,
        item.teacher,
        item.location,
        item.time_raw,
        item.category,
        item.admin_class,
      ]
        .map(valueText)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });

    // Single list: pin formally committed courses to top, then apply user sort
    const sorted = [...rows];
    sorted.sort((a, b) => {
      const aPin = committedKeySet.has(a.key) ? 1 : 0;
      const bPin = committedKeySet.has(b.key) ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      if (selectedSort === "name") {
        return valueText(a.course_name).localeCompare(valueText(b.course_name), "zh-Hans-CN");
      }
      if (selectedSort === "credits_desc") return toNumber(b.credits) - toNumber(a.credits);
      if (selectedSort === "credits_asc") return toNumber(a.credits) - toNumber(b.credits);
      if (selectedSort === "time") {
        return valueText(a.time_raw).localeCompare(valueText(b.time_raw), "zh-Hans-CN");
      }
      return 0;
    });
    return sorted;
  }, [
    selectedCourses,
    selectedFilterText,
    selectedStatusFilter,
    selectedSort,
    timetableKeySet,
    committedKeySet,
    conflictByKey,
  ]);

  const handleToggleCommitted = async (row: (typeof selectedCourses)[number]) => {
    setCommittingKey(row.key);
    try {
      const committed = await toggleCommitted(row);
      pushToast(
        committed
          ? `已转为正式选定：${row.course_name}（已持久化）`
          : `已退回纯备选：${row.course_name}`,
        committed ? "success" : "info",
        2200,
      );
    } finally {
      setCommittingKey(null);
    }
  };

  const handleCommitAll = async () => {
    setCommittingAll(true);
    try {
      const added = await commitAllInPlan();
      pushToast(
        added > 0 ? `已将 ${added} 门课程全部转为正式选定` : "当前方案课程已全部为正式选定",
        added > 0 ? "success" : "info",
        2400,
      );
    } finally {
      setCommittingAll(false);
    }
  };

  const handleImportBackup = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const result = importBackupPayload(JSON.parse(String(reader.result || "{}")));
        pushToast(
          result.mode === "v2"
            ? `已恢复多方案备份（当前方案 ${result.count} 门课）`
            : `已恢复 v1 备份到当前方案（${result.count} 门课）`,
          "success",
        );
      } catch (err) {
        pushToast(`恢复备份失败：${err instanceof Error ? err.message : "JSON 解析错误"}`, "error");
      }
    };
    reader.readAsText(file, "utf-8");
  };

  return (
    <>
      {selectedRailOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-[2px] xl:hidden"
          onClick={() => setSelectedRailOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="备选课程方案与正式选定清单"
        className={cn(
          "no-print flex flex-col border-l border-line bg-sidebar shrink-0",
          "w-[var(--rail-width)] max-w-[92vw] pb-[var(--safe-bottom)] xl:pb-0",
          "fixed inset-y-0 right-0 z-50 shadow-xl transition-transform duration-200 ease-out",
          "xl:static xl:z-auto xl:shadow-none xl:translate-x-0",
          selectedRailOpen ? "translate-x-0" : "translate-x-full xl:translate-x-0",
        )}
      >
        <div className="px-3.5 pt-3 pb-3 border-b border-line space-y-2.5 shrink-0 bg-surface/60">
          <div className="flex items-center justify-between gap-2 xl:hidden">
            <span className="text-xs font-semibold text-ink">备选与正式选定</span>
            <button
              type="button"
              onClick={() => setSelectedRailOpen(false)}
              aria-label="关闭备选面板"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-tertiary hover:bg-hover hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <PlanSwitcher />
          <CreditBudgetBar
            totalCredits={totalCredits}
            creditLimit={activePlan.creditLimit}
            selectedCount={selectedCourses.length}
            inTimetableCount={inTimetableCount}
            committedCount={committedCount}
            committedCredits={committedCredits}
            alerts={alerts}
            onChangeLimit={setCreditLimit}
          />
          <CartFilterControls
            showWorkflowActions={selectedCourses.length > 0 || hasAnyPendingArchive}
            showFilters={selectedCourses.length > 0}
            hasAnyCommitted={committedCourses.length > 0}
            otherTermsCommittedCount={otherTermsCommittedCount}
            committedCount={committedCount}
            uncommittedCount={uncommittedCount}
            committingAll={committingAll || committedLoading}
            filterText={selectedFilterText}
            statusFilter={selectedStatusFilter}
            sortMode={selectedSort}
            onFilterTextChange={setSelectedFilterText}
            onStatusFilterChange={setSelectedStatusFilter}
            onSortModeChange={setSelectedSort}
            onCommitAll={() => void handleCommitAll()}
            onOpenArchive={() => {
              setSelectedRailOpen(false);
              setArchiveModalOpen(true);
            }}
          />
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scroll p-3 space-y-2">
          {selectedCourses.length === 0 ? (
            <EmptyState
              compact
              icon={<Sparkles className="h-5 w-5 text-accent" />}
              title="本学期备选方案还是空的"
              description={
                otherTermsCommittedCount > 0
                  ? `其他学期仍有 ${otherTermsCommittedCount} 门正式选定·在修课程已锁定毕业学分，可点击上方「结课转入已修」随时归档。`
                  : "在左侧查选课中点击「+ 加入备选」，选定后可点「转为选定」持久化至本学期。"
              }
              action={
                otherTermsCommittedCount > 0 ? (
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => {
                      setSelectedRailOpen(false);
                      setArchiveModalOpen(true);
                    }}
                  >
                    归档其他学期在修课 ({otherTermsCommittedCount})
                  </Button>
                ) : undefined
              }
            />
          ) : filteredRows.length === 0 ? (
            <EmptyState
              compact
              title="没有匹配的课程"
              description="尝试清空筛选关键词或切换状态过滤。"
              action={
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={() => {
                    setSelectedFilterText("");
                    setSelectedStatusFilter("all");
                  }}
                >
                  重置筛选
                </Button>
              }
            />
          ) : (
            filteredRows.map((row) => (
              <SelectedCourseCard
                key={row.key}
                row={row}
                isCommitted={committedKeySet.has(row.key)}
                committing={committingKey === row.key}
                inTimetable={timetableKeySet.has(row.key)}
                isDuplicate={Boolean(row.course_code && duplicateCourseCodes.has(row.course_code))}
                conflictReasons={conflictByKey.get(row.key) || []}
                onHover={setHoveredCourse}
                onOpenDetail={() => openCourseDetail(row.course_code, row)}
                onToggleCommitted={() => void handleToggleCommitted(row)}
                onToggleTimetable={() => {
                  const added = toggleTimetable(row.key);
                  pushToast(
                    `${added ? "已排入周课表" : "已移出周课表"}：${row.course_name}`,
                    added ? "success" : "info",
                    2000,
                  );
                }}
                onRemove={() => {
                  removeSelected(row.key);
                  pushToast(`已移出备选：${row.course_name}`, "info", 2200);
                }}
              />
            ))
          )}
        </div>

        <CartFooterActions
          hasCourses={selectedCourses.length > 0}
          onSyncTimetable={() => {
            const added = addAllSelectedToTimetable();
            pushToast(
              added > 0 ? `已将 ${added} 门备选课同步排入周课表` : "所有备选课均已在周课表中",
              added > 0 ? "success" : "info",
              2200,
            );
          }}
          onCopySummary={async () => {
            if (selectedCourses.length === 0) return pushToast("当前方案备选清单为空", "warning");
            const ok = await copyPlanSummary(activePlan);
            pushToast(ok ? `已复制 ${selectedCourses.length} 门课程摘要` : "复制失败", ok ? "success" : "error");
          }}
          onExportCsv={() => {
            const count = exportPlanCsv(activePlan, timetableKeySet);
            pushToast(
              count > 0 ? `已导出 ${count} 门课程 CSV` : "当前方案备选清单为空",
              count > 0 ? "success" : "warning",
            );
          }}
          onExportBackup={() => {
            exportPlansBackupJson(plans, activePlan, selectedWeek);
            pushToast(`已导出 ${plans.length} 套方案备份文件`, "success");
          }}
          onImportBackup={handleImportBackup}
          onRequestClear={() => setConfirmClearOpen(true)}
        />
      </aside>

      <Dialog
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="清空当前方案"
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConfirmClearOpen(false)} autoFocus>
              取消
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                const count = clearSelected();
                setConfirmClearOpen(false);
                pushToast(`已清空 ${count} 门课程（可按 Ctrl+Z 撤销本地备选）`, "warning");
              }}
            >
              确认清空
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-secondary leading-relaxed">
          确定要清空方案 <strong className="text-ink">「{activePlan.name}」</strong> 下的全部{" "}
          <span className="tabular-nums font-semibold text-ink">{selectedCourses.length}</span>{" "}
          门课程（含{" "}
          <span className="tabular-nums font-semibold text-success-text">{committedCount}</span>{" "}
          门正式选定）及已排课表吗？
        </p>
      </Dialog>
    </>
  );
}
