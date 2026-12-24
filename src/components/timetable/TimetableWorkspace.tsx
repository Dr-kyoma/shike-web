import { useEffect, useMemo, useState } from "react";
import { Calendar } from "lucide-react";
import { api, ApiError } from "@/api/client";
import type { CourseSearchRow, SelectedCourseItem, TimetableCell, TimetableCourseInfo } from "@/api/types";
import { Button, Dialog, EmptyState, SkeletonRows } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { TOTAL_WEEKS, WEEKDAYS } from "@/utils/constants";
import { toNumber } from "@/utils/course";
import { copyText } from "@/utils/export";
import { detectMobileEnv } from "@/utils/mobileEnv";
import { buildWeekTimetableText, exportTimetablePng } from "./timetableExport";
import { TimetableDayView } from "./TimetableDayView";
import { TimetableGrid } from "./TimetableGrid";
import { TimetableManualModal } from "./TimetableManualModal";
import { TimetableToolbar } from "./TimetableToolbar";
import { TimetableUnscheduledPanel } from "./TimetableUnscheduledPanel";

function inferSemesterStartDate(term: string): string {
  const m = term.match(/(\d{4})-(\d{4})/);
  if (m) {
    if (term.includes("二") || term.includes("春") || term.endsWith("2")) return `${m[2]}-03-01`;
    return `${m[1]}-09-07`;
  }
  return "2026-09-07";
}

function hoveredToPreviewCells(course: CourseSearchRow | SelectedCourseItem | null): TimetableCell[] {
  if (!course?.slots?.length) return [];
  return course.slots.map((slot) => {
    const weeks: number[] = [];
    for (let w = 1; w <= TOTAL_WEEKS; w += 1) {
      if (slot.week_unknown || (slot.weeks_mask & (1 << (w - 1))) !== 0) weeks.push(w);
    }
    const startP = Math.max(1, Math.min(12, slot.start_period));
    const endP = Math.max(startP, Math.min(12, slot.end_period));
    const periods: number[] = [];
    for (let p = startP; p <= endP; p += 1) periods.push(p);
    return {
      key: course.key,
      offering_id: course.offering_id,
      course_code: course.course_code,
      course_name: course.course_name,
      credits: toNumber(course.credits),
      teacher: course.teacher,
      class_name: course.class_name,
      admin_class: course.admin_class,
      location: course.location,
      time_raw: course.time_raw,
      is_online: course.is_online,
      source: course.source,
      manual_course: 0,
      manual_id: "",
      weekday: slot.weekday,
      weekday_name: WEEKDAYS.find(([d]) => d === slot.weekday)?.[1] || `周${slot.weekday}`,
      periods,
      start_period: startP,
      end_period: endP,
      raw_end_period: slot.end_period > 12 ? slot.end_period : undefined,
      period_label: `第${slot.start_period}-${slot.end_period}节`,
      weeks,
      week_start: slot.week_start,
      week_end: slot.week_end,
      week_label: slot.week_unknown ? "悬停预览" : `第${slot.week_start}-${slot.week_end}周`,
      week_unknown: slot.week_unknown,
      parse_status: "parsed",
      is_conflict: false,
      conflict_with: [],
      is_preview: true,
    };
  });
}

export function TimetableWorkspace() {
  const plans = usePlannerStore((s) => s.plans);
  const activePlanId = usePlannerStore((s) => s.activePlanId);
  const currentTerm = usePlannerStore((s) => s.currentTerm);
  const selectedWeek = usePlannerStore((s) => s.selectedWeek);
  const setSelectedWeek = usePlannerStore((s) => s.setSelectedWeek);
  const timetableMobileView = usePlannerStore((s) => s.timetableMobileView);
  const setTimetableMobileView = usePlannerStore((s) => s.setTimetableMobileView);
  const timetableAllWeeks = usePlannerStore((s) => s.timetableAllWeeks);
  const setTimetableAllWeeks = usePlannerStore((s) => s.setTimetableAllWeeks);
  const timetableShowPlanOverlay = usePlannerStore((s) => s.timetableShowPlanOverlay);
  const setTimetableShowPlanOverlay = usePlannerStore((s) => s.setTimetableShowPlanOverlay);
  const timetableData = usePlannerStore((s) => s.timetableData);
  const timetableLoading = usePlannerStore((s) => s.timetableLoading);
  const hoveredCourse = usePlannerStore((s) => s.hoveredCourse);
  const refreshTimetable = usePlannerStore((s) => s.refreshTimetable);
  const addAllSelectedToTimetable = usePlannerStore((s) => s.addAllSelectedToTimetable);
  const clearTimetable = usePlannerStore((s) => s.clearTimetable);
  const toggleTimetable = usePlannerStore((s) => s.toggleTimetable);
  const importCoursesToPlan = usePlannerStore((s) => s.importCoursesToPlan);
  const openCourseDetail = usePlannerStore((s) => s.openCourseDetail);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) || plans[0],
    [plans, activePlanId],
  );
  const timetableCourses = activePlan?.timetableCourses || [];
  const selectedCourses = activePlan?.selectedCourses || [];

  const [importing, setImporting] = useState(false);
  const [exportingIcs, setExportingIcs] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [icsDialogOpen, setIcsDialogOpen] = useState(false);
  const [semesterStartDate, setSemesterStartDate] = useState(() =>
    inferSemesterStartDate(currentTerm),
  );

  useEffect(() => setSemesterStartDate(inferSemesterStartDate(currentTerm)), [currentTerm]);
  useEffect(() => {
    if (!timetableData && !timetableLoading) void refreshTimetable();
  }, [timetableData, timetableLoading, refreshTimetable]);

  const filterByWeek = <T extends { weeks: number[] }>(items: T[]): T[] =>
    timetableAllWeeks ? items : items.filter((item) => item.weeks.includes(selectedWeek));

  const visibleCells = useMemo(
    () => filterByWeek(timetableData?.timetable_cells || []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [timetableData, timetableAllWeeks, selectedWeek],
  );

  const visiblePreviewCells = useMemo(() => {
    const base = timetableShowPlanOverlay ? timetableData?.preview_cells || [] : [];
    const existingKeys = new Set([
      ...(timetableData?.timetable_cells || []).map((c) => c.key),
      ...base.map((c) => c.key),
    ]);
    const ghost =
      hoveredCourse && !existingKeys.has(hoveredCourse.key)
        ? hoveredToPreviewCells(hoveredCourse)
        : [];
    return filterByWeek([...base, ...ghost]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timetableData, timetableShowPlanOverlay, hoveredCourse, timetableAllWeeks, selectedWeek]);

  const visibleConflicts = useMemo(
    () => filterByWeek(timetableData?.conflicts || []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [timetableData, timetableAllWeeks, selectedWeek],
  );
  const visiblePreviewConflicts = useMemo(
    () => (timetableShowPlanOverlay ? filterByWeek(timetableData?.preview_conflicts || []) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [timetableData, timetableShowPlanOverlay, timetableAllWeeks, selectedWeek],
  );

  const onlineCourses = useMemo(
    () => [...(timetableData?.online_courses || []), ...(timetableData?.no_fixed_time_courses || [])],
    [timetableData],
  );
  const missingCourses = useMemo(
    () => [...(timetableData?.missing_time_courses || []), ...(timetableData?.parse_failed_courses || [])],
    [timetableData],
  );
  const distinctScheduledCount = useMemo(
    () => new Set(visibleCells.map((c) => c.course_code || c.course_name)).size,
    [visibleCells],
  );
  const previewCourseCount = useMemo(
    () => new Set((timetableData?.preview_cells || []).map((c) => c.key)).size,
    [timetableData],
  );

  const periodLabelTitle = timetableAllWeeks ? "全学期总览课表" : `第 ${selectedWeek} 周课表`;

  const handleImportFile = async (file: File) => {
    setImporting(true);
    try {
      const res = await api.importTimetableFile(file);
      const count = importCoursesToPlan(
        (res.data.courses || []).map((c) => ({ ...c, actual_selected: 1 })),
        { addToTimetable: true },
      );
      const unmatched = res.data.unmatched?.length || 0;
      pushToast(
        unmatched > 0
          ? `已导入 ${count} 门课表课程（另有 ${unmatched} 条未能匹配）`
          : `成功导入 ${count} 门课表课程`,
        "success",
      );
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : "课表导入失败", "error");
    } finally {
      setImporting(false);
    }
  };

  const handleExportIcs = async () => {
    const coursesToExport = timetableCourses.length > 0 ? timetableCourses : selectedCourses;
    if (coursesToExport.length === 0) {
      pushToast("当前课表为空，无法导出日历文件", "warning");
      return;
    }
    setExportingIcs(true);
    try {
      const { eventsCount, filename } = await api.exportTimetableIcs({
        selected_courses: coursesToExport,
        semester_start_date: semesterStartDate || undefined,
        term: currentTerm || undefined,
        calendar_name: `拾课课表-${activePlan?.name || "主方案"}`,
      });
      pushToast(`已导出 ${filename}（含 ${eventsCount} 个日程事件）`, "success");
      setIcsDialogOpen(false);
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : "导出 .ics 失败", "error");
    } finally {
      setExportingIcs(false);
    }
  };

  const handleExportPng = async () => {
    const cellsToRender = [...visibleCells, ...visiblePreviewCells];
    if (cellsToRender.length === 0) {
      pushToast("当前视图暂无可导出的排课卡片", "warning");
      return;
    }
    setExportingPng(true);
    try {
      const ok = await exportTimetablePng({
        cells: cellsToRender,
        title: `${activePlan?.name || "我的课表"} · ${periodLabelTitle}`,
        subtitle: `${currentTerm || "当前学期"} · 导出自拾课 Web`,
        filename: `拾课课表_${timetableAllWeeks ? "全学期" : `第${selectedWeek}周`}.png`,
      });
      const env = detectMobileEnv();
      pushToast(
        ok
          ? env.isMobileDevice || env.isInAppBrowser
            ? "高清课表已生成，长按图片即可保存相册"
            : "已导出高清课表 PNG 图片"
          : "生成 PNG 失败",
        ok ? "success" : "error",
      );
    } finally {
      setExportingPng(false);
    }
  };

  const handleOpenCellDetail = (cell: TimetableCell | TimetableCourseInfo) => {
    if (!cell.course_code) {
      pushToast("该自定义课程无课程代码，可在右侧备选栏管理", "info");
      return;
    }
    openCourseDetail(cell.course_code);
  };

  return (
    <div className="space-y-4">
      <TimetableToolbar
        viewMode={timetableMobileView}
        allWeeksMode={timetableAllWeeks}
        selectedWeek={selectedWeek}
        distinctScheduledCount={distinctScheduledCount}
        conflictCount={visibleConflicts.length}
        onlineCount={onlineCourses.length}
        previewCourseCount={previewCourseCount}
        showPlanOverlay={timetableShowPlanOverlay}
        hasTimetableCourses={timetableCourses.length > 0}
        weekCounts={timetableData?.week_counts || {}}
        importing={importing}
        exportingPng={exportingPng}
        onChangeViewMode={setTimetableMobileView}
        onSelectAllWeeks={() => setTimetableAllWeeks(true)}
        onSelectWeek={setSelectedWeek}
        onTogglePlanOverlay={() => setTimetableShowPlanOverlay(!timetableShowPlanOverlay)}
        onAddAllSelected={() => {
          const added = addAllSelectedToTimetable();
          pushToast(
            added > 0 ? `已将 ${added} 门备选课程排入课表` : "所有备选课程均已在课表中",
            added > 0 ? "success" : "info",
          );
        }}
        onImportFile={(file) => void handleImportFile(file)}
        onOpenIcsDialog={() => setIcsDialogOpen(true)}
        onExportPng={() => void handleExportPng()}
        onPrint={() => window.print()}
        onCopyWeek={async () => {
          if (visibleCells.length === 0) {
            pushToast("当前视图暂无课表内容可复制", "warning");
            return;
          }
          const ok = await copyText(buildWeekTimetableText(visibleCells, periodLabelTitle));
          pushToast(ok ? `已复制${periodLabelTitle}` : "复制失败", ok ? "success" : "error");
        }}
        onOpenManual={() => setManualOpen(true)}
        onOpenClearConfirm={() => setClearConfirmOpen(true)}
      />

      {timetableLoading && !timetableData ? (
        <SkeletonRows count={8} />
      ) : timetableCourses.length === 0 && visiblePreviewCells.length === 0 ? (
        <EmptyState
          icon={<Calendar className="h-5 w-5" />}
          title="当前课表还没有排入课程"
          description="点击上方「备选全排入」可将右侧备选清单同步至周课表，或直接导入教务课表 Excel / CSV。"
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              {selectedCourses.length > 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    const added = addAllSelectedToTimetable();
                    pushToast(`已将 ${added} 门备选课程排入课表`, "success");
                  }}
                >
                  一键排入 {selectedCourses.length} 门备选课
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => setManualOpen(true)}>
                手动录入课程
              </Button>
            </div>
          }
        />
      ) : timetableMobileView === "day" ? (
        <TimetableDayView
          cells={visibleCells}
          previewCells={visiblePreviewCells}
          allWeeksMode={timetableAllWeeks}
          selectedWeek={selectedWeek}
          onOpenDetail={handleOpenCellDetail}
          onRemoveFromTimetable={(cell) => {
            toggleTimetable(cell.key);
            pushToast(`已从周课表移出：${cell.course_name}`, "info");
          }}
          onPromotePreview={(cell) => {
            toggleTimetable(cell.key);
            pushToast(`已正式排入周课表：${cell.course_name}`, "success");
          }}
        />
      ) : (
        <TimetableGrid
          cells={visibleCells}
          previewCells={visiblePreviewCells}
          allWeeksMode={timetableAllWeeks}
          selectedWeek={selectedWeek}
          onOpenDetail={handleOpenCellDetail}
          onRemoveFromTimetable={(cell) => {
            toggleTimetable(cell.key);
            pushToast(`已从周课表移出：${cell.course_name}`, "info");
          }}
          onPromotePreview={(cell) => {
            toggleTimetable(cell.key);
            pushToast(`已正式排入周课表：${cell.course_name}`, "success");
          }}
        />
      )}

      <TimetableUnscheduledPanel
        conflicts={visibleConflicts}
        previewConflicts={visiblePreviewConflicts}
        onlineCourses={onlineCourses}
        missingCourses={missingCourses}
        weekLabel={timetableAllWeeks ? "全学期" : `第 ${selectedWeek} 周`}
        onOpenCourse={handleOpenCellDetail}
        onRemoveFromTimetable={(key, name) => {
          toggleTimetable(key);
          pushToast(`已从周课表移出：${name}`, "info");
        }}
      />

      <TimetableManualModal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onSubmitCourse={(course) => {
          importCoursesToPlan([course], { addToTimetable: true });
          pushToast(`已添加自定课程：${course.course_name}`, "success");
        }}
      />

      <Dialog
        open={icsDialogOpen}
        onClose={() => setIcsDialogOpen(false)}
        title="导出标准日历文件 (.ics)"
        subtitle="支持直接导入 Apple 日历、Google Calendar、Outlook 及主流手机日历"
        size="sm"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="ics-start-date" className="block text-xs font-medium text-ink">
              第 1 周周一开学日期
            </label>
            <input
              id="ics-start-date"
              type="date"
              value={semesterStartDate}
              onChange={(e) => setSemesterStartDate(e.target.value)}
              className="w-full h-9 rounded-lg border border-line-default bg-surface px-3 text-xs text-ink font-mono"
            />
            <p className="text-[11px] text-ink-tertiary">
              将按 Asia/Shanghai (+08:00) 时区生成全部有效周次的 RFC 5545 标准日程。
            </p>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
            <Button variant="ghost" size="sm" onClick={() => setIcsDialogOpen(false)}>取消</Button>
            <Button variant="primary" size="sm" loading={exportingIcs} onClick={handleExportIcs}>
              立即生成并下载 .ics
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={clearConfirmOpen}
        onClose={() => setClearConfirmOpen(false)}
        title="确认清空当前周课表？"
        subtitle={`将移出当前课表中的 ${timetableCourses.length} 门课程，但右侧「备选清单」会完整保留（且支持 Ctrl+Z 撤销）。`}
        size="sm"
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="secondary" size="sm" autoFocus onClick={() => setClearConfirmOpen(false)}>
            取消
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              const count = clearTimetable();
              setClearConfirmOpen(false);
              pushToast(`已清空 ${count} 门课表课程（可按 Ctrl+Z 撤销）`, "warning");
            }}
          >
            确认清空
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
