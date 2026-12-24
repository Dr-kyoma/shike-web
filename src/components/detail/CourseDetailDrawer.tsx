import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertCircle, AlertTriangle, CalendarCheck, CalendarPlus, Check, Copy, Pin, Plus, X } from "lucide-react";
import { api, ApiError } from "@/api/client";
import type {
  ConflictStatusItem,
  CourseDetailData,
  CourseDetailOffering,
  CourseSelectionInput,
} from "@/api/types";
import { Badge, Button, EmptyState, SkeletonRows } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { cn } from "@/utils/cn";
import { courseCategory, courseKey, formatCredits } from "@/utils/course";
import { copyText } from "@/utils/export";
import { DetailTabPanels, type DetailTabId } from "./DetailTabPanels";

export function CourseDetailDrawer() {
  const detailOpen = usePlannerStore((s) => s.detailOpen);
  const detailCourseCode = usePlannerStore((s) => s.detailCourseCode);
  const detailFallbackRow = usePlannerStore((s) => s.detailFallbackRow);
  const closeCourseDetail = usePlannerStore((s) => s.closeCourseDetail);
  const dataRevision = usePlannerStore((s) => s.dataRevision);
  const currentTerm = usePlannerStore((s) => s.currentTerm);
  const plans = usePlannerStore((s) => s.plans);
  const activePlanId = usePlannerStore((s) => s.activePlanId);
  const toggleSelected = usePlannerStore((s) => s.toggleSelected);
  const toggleTimetable = usePlannerStore((s) => s.toggleTimetable);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) || plans[0],
    [plans, activePlanId],
  );
  const selectedCourses = activePlan?.selectedCourses || [];
  const timetableCourses = activePlan?.timetableCourses || [];
  const selectedKeys = useMemo(() => new Set(selectedCourses.map((c) => c.key)), [selectedCourses]);
  const timetableKeys = useMemo(() => new Set(timetableCourses.map((c) => c.key)), [timetableCourses]);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [detail, setDetail] = useState<CourseDetailData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTabId>("current");
  const [offeringConflicts, setOfferingConflicts] = useState<Record<string, ConflictStatusItem>>({});

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (detailOpen && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    } else if (!detailOpen && dialog.open) {
      dialog.close();
    }
  }, [detailOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      closeCourseDetail();
    };
    const handleCancel = (e: Event) => {
      e.preventDefault();
      closeCourseDetail();
    };
    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("cancel", handleCancel);

    const supportsClosedBy = "closedBy" in HTMLDialogElement.prototype;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) closeCourseDetail();
      pressedOutside = false;
    };

    if (!supportsClosedBy) {
      dialog.addEventListener("pointerdown", onDown);
      dialog.addEventListener("pointerup", onUp);
    }
    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, [closeCourseDetail]);

  useEffect(() => {
    if (!detailOpen || !detailCourseCode) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setActiveTab("current");

    api
      .getCourseDetail(detailCourseCode, { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) setDetail(res.data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof ApiError ? err.message : "加载课程详情失败");
          setDetail(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [detailOpen, detailCourseCode, dataRevision]);

  useEffect(() => {
    if (!detailOpen || !detail?.offerings?.length || selectedCourses.length === 0) {
      setOfferingConflicts({});
      return;
    }
    const controller = new AbortController();
    api
      .checkCourseConflicts(
        {
          selected_courses: selectedCourses,
          candidate_offering_ids: detail.offerings.map((o) => o.offering_id),
        },
        { signal: controller.signal },
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        const map: Record<string, ConflictStatusItem> = {};
        for (const item of res.data.statuses) map[item.key] = item;
        setOfferingConflicts(map);
      })
      .catch(() => {});

    return () => controller.abort();
  }, [detailOpen, detail, selectedCourses]);

  const currentOfferings = useMemo(
    () =>
      (detail?.offerings || []).filter(
        (o) => o.is_current_term === 1 || (currentTerm && o.term === currentTerm),
      ),
    [detail, currentTerm],
  );

  const summary = detail?.summary;
  const courseName =
    summary?.course_name ||
    detailFallbackRow?.course_name ||
    detail?.courses?.[0]?.course_name ||
    detailCourseCode ||
    "课程详情";
  const courseCode = summary?.course_code || detailCourseCode || "";
  const credits = summary?.credits ?? detailFallbackRow?.credits ?? detail?.courses?.[0]?.credits ?? null;
  const category =
    summary?.category_norm ||
    (detailFallbackRow ? courseCategory(detailFallbackRow) : "") ||
    detail?.courses?.[0]?.category_norm ||
    "未分类";
  const examType = summary?.exam_type || detailFallbackRow?.exam_type || "";
  const hasUnrecoveredFail = summary
    ? summary.has_failed === 1 && summary.is_completed === 0
    : Boolean(
        detailFallbackRow &&
          "has_failed" in detailFallbackRow &&
          detailFallbackRow.has_failed === 1 &&
          detailFallbackRow.is_completed === 0,
      );
  const hasFailedHistory = Boolean(detail?.completed_courses.some((c) => c.is_failed));
  const committedRecords = detail?.committed_courses ?? [];
  const isCommittedActive =
    summary?.is_committed_active === 1 ||
    committedRecords.length > 0 ||
    Boolean(
      detailFallbackRow &&
        "is_committed_active" in detailFallbackRow &&
        detailFallbackRow.is_committed_active === 1,
    );
  const committedTerms =
    summary?.committed_terms ||
    (committedRecords.length > 0
      ? Array.from(new Set(committedRecords.map((c) => c.term).filter(Boolean))).join("、")
      : "") ||
    (detailFallbackRow && "committed_terms" in detailFallbackRow
      ? detailFallbackRow.committed_terms || ""
      : "");

  const offeringToSelection = (o: CourseDetailOffering): CourseSelectionInput => ({
    key: o.key,
    offering_id: o.offering_id,
    course_code: o.course_code || courseCode,
    course_name: o.course_name || courseName,
    credits: o.credits ?? credits,
    category_norm: o.category_norm || category,
    category_raw: o.category_raw,
    exam_type: examType,
    term: o.term,
    offering_term: o.term,
    teacher: o.teacher,
    class_name: o.class_name,
    admin_class: o.admin_class,
    time_raw: o.time_raw,
    location: o.location,
    source: o.source,
    is_online: o.is_online,
    has_time_info: o.has_time_info,
    is_completed: summary?.is_completed ?? 0,
    is_in_curriculum: summary?.is_in_curriculum ?? 0,
    is_required: summary?.is_required ?? 0,
    is_offered_this_term: o.is_current_term,
    slots: o.slots,
  });

  const primaryRow: CourseSelectionInput | null = useMemo(() => {
    if (detailFallbackRow) return detailFallbackRow;
    const first = currentOfferings[0] || detail?.offerings?.[0];
    if (first) return offeringToSelection(first);
    return summary ? { ...summary } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailFallbackRow, currentOfferings, detail, summary]);

  const primaryKey = primaryRow ? courseKey(primaryRow) : "";
  const isPrimarySelected = primaryKey ? selectedKeys.has(primaryKey) : false;
  const isPrimaryInTimetable = primaryKey ? timetableKeys.has(primaryKey) : false;

  const tabs: Array<{ id: DetailTabId; label: string; count: number }> = [
    { id: "current", label: "本学期开课", count: currentOfferings.length },
    { id: "curriculum", label: "培养方案归属", count: detail?.curriculum_plan.length ?? 0 },
    { id: "completed", label: "已修成绩记录", count: detail?.completed_courses.length ?? 0 },
    { id: "history", label: "全部历史开课", count: detail?.offerings.length ?? 0 },
  ];

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const nextIdx =
      e.key === "ArrowRight"
        ? (idx + 1) % tabs.length
        : e.key === "ArrowLeft"
          ? (idx - 1 + tabs.length) % tabs.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? tabs.length - 1
              : -1;
    if (nextIdx === -1) return;
    e.preventDefault();
    setActiveTab(tabs[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  const handleCopyDetails = async () => {
    const lines = [
      `课程：${courseCode} ${courseName}`,
      `学分：${formatCredits(credits)} 学分`,
      `毕业板块：${category}`,
      isCommittedActive
        ? `修读状态：已选定·在修${committedTerms ? `（${committedTerms}）` : ""}`
        : null,
      examType ? `考核方式：${examType}` : null,
      detailFallbackRow?.teacher ? `任课教师：${detailFallbackRow.teacher}` : null,
      detailFallbackRow?.time_raw ? `上课时间：${detailFallbackRow.time_raw}` : null,
      detailFallbackRow?.location ? `上课地点：${detailFallbackRow.location}` : null,
      currentOfferings.length > 0 ? `本学期共开课 ${currentOfferings.length} 个班次` : null,
    ].filter(Boolean);
    const ok = await copyText(lines.join("\n"));
    pushToast(ok ? "已复制课程详情" : "复制失败", ok ? "success" : "error");
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: "any" } as Record<string, string>)}
      className={cn(
        "m-0 ml-auto h-[100dvh] max-h-[100dvh] w-full max-w-[580px] p-0 pb-[var(--safe-bottom)]",
        "border-l border-line bg-elevated text-ink shadow-[var(--shadow-overlay)]",
        "open:flex flex-col overscroll-contain",
        "backdrop:bg-slate-950/50 backdrop:backdrop-blur-[3px] backdrop:overscroll-contain",
      )}
    >
      <header className="shrink-0 border-b border-line bg-surface px-5 py-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-xs font-medium text-ink-tertiary tabular-nums">
                {courseCode || "COURSE"}
              </span>
              <Badge variant="accent" size="xs" className="font-mono">
                {formatCredits(credits)} 学分
              </Badge>
              <Badge variant="neutral" size="xs">{category}</Badge>
            </div>
            <h1 id={titleId} className="text-lg font-bold tracking-tight text-ink leading-snug">
              {courseName}
            </h1>
          </div>
          <button
            type="button"
            onClick={closeCourseDetail}
            aria-label="关闭课程详情抽屉"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-tertiary hover:bg-hover hover:text-ink transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {summary?.is_completed === 1 && <Badge variant="success" size="xs">已修通过</Badge>}
          {hasUnrecoveredFail && (
            <Badge
              variant="danger"
              size="xs"
              icon={<AlertTriangle className="h-3 w-3" aria-hidden="true" />}
            >
              曾挂科·待重修
            </Badge>
          )}
          {isCommittedActive && (
            <Badge
              variant="info"
              size="xs"
              icon={<Pin className="h-3 w-3" aria-hidden="true" />}
              title={committedTerms ? `已选定·在修（${committedTerms}）` : "已选定·在修"}
            >
              {committedTerms ? `已选定·在修（${committedTerms}）` : "已选定·在修"}
            </Badge>
          )}
          {summary?.is_required === 1 && <Badge variant="warning" size="xs">专业必修</Badge>}
          {summary?.is_in_curriculum === 1 && <Badge variant="accent" size="xs">培养方案内</Badge>}
          {summary?.is_offered_this_term === 1 ? (
            <Badge variant="info" size="xs">本学期开课</Badge>
          ) : (
            detail && <Badge variant="outline" size="xs">本学期未开课</Badge>
          )}
          {summary?.is_online === 1 && <Badge variant="info" size="xs">含网课班次</Badge>}
          {examType && <Badge variant="outline" size="xs">{examType}</Badge>}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {primaryRow && (
            <>
              <Button
                variant={isPrimarySelected ? "subtle" : "primary"}
                size="xs"
                onClick={() => {
                  const added = toggleSelected(primaryRow);
                  pushToast(`${added ? "已加入备选" : "已移出备选"}：${courseName}`, added ? "success" : "info");
                }}
                leftIcon={
                  isPrimarySelected ? (
                    <Check className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  )
                }
                className={cn(isPrimarySelected && "border-accent-border text-accent-text")}
              >
                {isPrimarySelected ? "已在当前方案" : "加入当前方案"}
              </Button>

              <Button
                variant={isPrimaryInTimetable ? "subtle" : "secondary"}
                size="xs"
                onClick={() => {
                  const added = toggleTimetable(primaryRow);
                  pushToast(`${added ? "已排入周课表" : "已移出周课表"}：${courseName}`, added ? "success" : "info");
                }}
                leftIcon={
                  isPrimaryInTimetable ? (
                    <CalendarCheck className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                  ) : (
                    <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  )
                }
              >
                {isPrimaryInTimetable ? "已在周课表" : "加入周课表"}
              </Button>
            </>
          )}
          <Button
            variant="ghost"
            size="xs"
            onClick={handleCopyDetails}
            leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
            className="ml-auto"
          >
            复制详情
          </Button>
        </div>
      </header>

      <div
        role="tablist"
        aria-label="课程详细信息分类"
        className="chip-scroller shrink-0 gap-1 border-b border-line bg-surface px-4"
      >
        {tabs.map((tab, idx) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`detail-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={cn(
                "relative flex-none inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium whitespace-nowrap transition-colors",
                selected ? "text-accent-text" : "text-ink-secondary hover:text-ink",
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-mono tabular-nums",
                  tab.id === "completed" && hasFailedHistory
                    ? "bg-danger-soft text-danger-text font-semibold"
                    : selected
                      ? "bg-accent-soft text-accent-text"
                      : "bg-subtle text-ink-tertiary",
                )}
              >
                {tab.count}
              </span>
              {selected && (
                <span aria-hidden="true" className="absolute inset-x-2 bottom-0 border-b-2 border-accent" />
              )}
            </button>
          );
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-4 custom-scroll">
        {loading ? (
          <SkeletonRows count={5} />
        ) : error ? (
          <EmptyState icon={<AlertCircle className="h-5 w-5 text-danger" />} title="加载课程档案失败" description={error} />
        ) : !detail ? (
          <EmptyState title="暂无课程详细数据" />
        ) : (
          <DetailTabPanels
            activeTab={activeTab}
            detail={detail}
            currentOfferings={currentOfferings}
            selectedKeys={selectedKeys}
            timetableKeys={timetableKeys}
            offeringConflicts={offeringConflicts}
            hasSelectionContext={selectedCourses.length > 0}
            onToggleOfferingSelected={(o) => {
              const added = toggleSelected(offeringToSelection(o));
              pushToast(`${added ? "已加入备选" : "已移出备选"}：${o.course_name} (${o.teacher || "班次"})`, added ? "success" : "info");
            }}
            onToggleOfferingTimetable={(o) => {
              const added = toggleTimetable(offeringToSelection(o));
              pushToast(`${added ? "已排入周课表" : "已移出周课表"}：${o.course_name}`, added ? "success" : "info");
            }}
          />
        )}
      </div>
    </dialog>
  );
}
