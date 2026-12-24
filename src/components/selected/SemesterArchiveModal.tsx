import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertCircle, Archive, CalendarRange, Info, Loader2 } from "lucide-react";
import { api, ApiError } from "@/api/client";
import type {
  ArchiveCourseItemInput,
  CommittedCourseItem,
  CommittedTermSummary,
  SelectedCourseItem,
} from "@/api/types";
import { Badge, Button, Dialog, EmptyState } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { cn } from "@/utils/cn";
import { courseCategory, formatCredits, toNumber } from "@/utils/course";
import { ArchiveCourseRow, type ArchiveDraftRow } from "./ArchiveCourseRow";

const FAIL_SCORE_KEYWORDS = new Set(["不及格", "不通过", "挂科", "缺考", "f", "F"]);
const CUSTOM_TERM_VALUE = "__custom__";

function inferFailedFromScore(score: string): boolean {
  const clean = score.trim();
  if (!clean) return false;
  if (FAIL_SCORE_KEYWORDS.has(clean)) return true;
  const num = Number(clean);
  return Number.isFinite(num) && num < 60;
}

function buildDraftRows(
  committed: CommittedCourseItem[],
  planCourses: SelectedCourseItem[],
): ArchiveDraftRow[] {
  const map = new Map<string, ArchiveDraftRow>();

  for (const c of committed) {
    map.set(c.course_key, {
      key: c.course_key,
      course_code: c.course_code || "",
      course_name: c.course_name || "未命名课程",
      credits: toNumber(c.credits),
      category_raw: c.category_raw || c.category_norm || "",
      category_norm: c.category_norm || courseCategory(c),
      isCommitted: true,
      checked: true,
      isFailed: false,
      failTouched: false,
      score: "",
    });
  }

  for (const s of planCourses) {
    if (map.has(s.key)) continue;
    map.set(s.key, {
      key: s.key,
      course_code: s.course_code || "",
      course_name: s.course_name || "未命名课程",
      credits: toNumber(s.credits),
      category_raw: s.category_raw || s.category || s.category_norm || "",
      category_norm: s.category_norm || courseCategory(s),
      isCommitted: false,
      checked: false,
      isFailed: false,
      failTouched: false,
      score: "",
    });
  }

  return Array.from(map.values());
}

export function SemesterArchiveModal() {
  const open = usePlannerStore((s) => s.archiveModalOpen);
  const setOpen = usePlannerStore((s) => s.setArchiveModalOpen);
  const currentTerm = usePlannerStore((s) => s.currentTerm);
  const terms = usePlannerStore((s) => s.terms);
  const storeSummary = usePlannerStore((s) => s.committedTermsSummary);
  const archiveSemesterCourses = usePlannerStore((s) => s.archiveSemesterCourses);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const termListId = useId();
  const selectId = useId();
  const userPickedTermRef = useRef(false);

  const [selectedTerm, setSelectedTerm] = useState("");
  const [customMode, setCustomMode] = useState(false);
  const [customTermDraft, setCustomTermDraft] = useState("");
  const [rows, setRows] = useState<ArchiveDraftRow[]>([]);
  const [loadingTerm, setLoadingTerm] = useState(false);
  const [clearUncommitted, setClearUncommitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Initialize smart default archive term on modal open; clean up on close
  useEffect(() => {
    if (!open) {
      setSelectedTerm("");
      setCustomMode(false);
      setCustomTermDraft("");
      setRows([]);
      setLoadingTerm(false);
      setErrorMsg(null);
      setSubmitting(false);
      userPickedTermRef.current = false;
      return;
    }

    const state = usePlannerStore.getState();
    const activeSummary = (state.committedTermsSummary || []).filter((s) => s.count > 0);
    const currentHasCommitted =
      state.committedCourses.length > 0 ||
      activeSummary.some((s) => s.term === state.currentTerm);

    const initialTerm = currentHasCommitted
      ? state.currentTerm
      : activeSummary[0]?.term ||
        state.currentTerm ||
        state.committedTerm ||
        state.terms[0] ||
        "";

    setSelectedTerm(initialTerm);
    setCustomMode(!initialTerm);
    setCustomTermDraft("");
    setClearUncommitted(false);
    setErrorMsg(null);
    setSubmitting(false);
    userPickedTermRef.current = false;
  }, [open]);

  // Fetch committed courses + local term plan candidates whenever target preset term changes
  useEffect(() => {
    if (!open || customMode || !selectedTerm.trim()) return;

    const controller = new AbortController();
    const target = selectedTerm.trim();
    const state = usePlannerStore.getState();
    const localPlanCourses = state.getTermPlanCourses(target);

    // Seed immediately when matching already-loaded currentTerm to prevent loading flash
    const isCurrentLoaded = target === state.currentTerm && state.committedTerm === state.currentTerm;
    if (isCurrentLoaded) {
      setRows(buildDraftRows(state.committedCourses, localPlanCourses));
      setLoadingTerm(false);
    } else {
      setRows([]);
      setLoadingTerm(true);
    }
    setErrorMsg(null);

    api
      .getCommitted(target, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        const freshSummary = (res.committed_terms_summary || []).filter((s) => s.count > 0);
        if (res.committed_terms_summary) {
          usePlannerStore.setState({ committedTermsSummary: res.committed_terms_summary });
        }

        // If user opened modal before bootstrap populated summary and currentTerm has 0 committed
        // while another term has pending unarchived courses, smoothly surface that term!
        if (
          !userPickedTermRef.current &&
          (res.items || []).length === 0 &&
          freshSummary.length > 0 &&
          freshSummary[0].term !== target
        ) {
          setSelectedTerm(freshSummary[0].term);
          return;
        }

        const latestPlanCourses = usePlannerStore.getState().getTermPlanCourses(target);
        setRows(buildDraftRows(res.items || [], latestPlanCourses));
        setLoadingTerm(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setLoadingTerm(false);
        setRows(
          buildDraftRows(
            isCurrentLoaded ? usePlannerStore.getState().committedCourses : [],
            localPlanCourses,
          ),
        );
        setErrorMsg(err instanceof ApiError ? err.message : "加载该学期正式选定课程失败");
      });

    return () => controller.abort();
  }, [open, selectedTerm, customMode]);

  const effectiveSummary = useMemo(
    () => storeSummary.filter((s) => s.count > 0),
    [storeSummary],
  );

  const summaryByTerm = useMemo(() => {
    const map = new Map<string, CommittedTermSummary>();
    for (const item of effectiveSummary) {
      map.set(item.term, item);
    }
    return map;
  }, [effectiveSummary]);

  // Build ordered deduplicated options: unarchived committed terms first, then currentTerm, then all known terms
  const termSelectOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ term: string; summary?: CommittedTermSummary; isCurrent: boolean }> = [];

    const pushTerm = (t: string) => {
      const clean = t.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      list.push({
        term: clean,
        summary: summaryByTerm.get(clean),
        isCurrent: Boolean(currentTerm && clean === currentTerm),
      });
    };

    for (const item of effectiveSummary) pushTerm(item.term);
    if (currentTerm) pushTerm(currentTerm);
    if (selectedTerm && !customMode) pushTerm(selectedTerm);
    for (const t of terms) pushTerm(t);

    return list;
  }, [effectiveSummary, summaryByTerm, currentTerm, selectedTerm, customMode, terms]);

  const effectiveTerm = (customMode ? customTermDraft : selectedTerm).trim();
  const isArchivingOtherTerm = Boolean(effectiveTerm && currentTerm && effectiveTerm !== currentTerm);

  const checkedRows = useMemo(() => rows.filter((r) => r.checked), [rows]);
  const committedRowCount = useMemo(() => rows.filter((r) => r.isCommitted).length, [rows]);
  const uncommittedRowCount = rows.length - committedRowCount;
  const failedCheckedCount = useMemo(
    () => checkedRows.filter((r) => r.isFailed).length,
    [checkedRows],
  );
  const earnedCredits = useMemo(
    () =>
      Math.round(
        checkedRows.reduce((sum, r) => sum + (r.isFailed ? 0 : r.credits), 0) * 100,
      ) / 100,
    [checkedRows],
  );

  const handleSelectPresetTerm = (nextTerm: string) => {
    userPickedTermRef.current = true;
    setCustomMode(false);
    setSelectedTerm(nextTerm);
    setClearUncommitted(false);
    setErrorMsg(null);
  };

  const handleSelectChange = (value: string) => {
    userPickedTermRef.current = true;
    if (value === CUSTOM_TERM_VALUE) {
      setCustomMode(true);
      setCustomTermDraft(selectedTerm || currentTerm || "");
      setErrorMsg(null);
      return;
    }
    handleSelectPresetTerm(value);
  };

  const updateRow = (key: string, patch: Partial<ArchiveDraftRow>) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const handleSubmit = async () => {
    if (!effectiveTerm) {
      setErrorMsg("请选择或填写归档目标学期（如 2026-2027学年第一学期）");
      return;
    }
    if (checkedRows.length === 0) {
      setErrorMsg("请至少勾选 1 门要转入已修的课程");
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const items: ArchiveCourseItemInput[] = checkedRows.map((r) => ({
        course_key: r.key,
        key: r.key,
        course_code: r.course_code,
        course_name: r.course_name,
        credits: r.credits,
        category_raw: r.category_raw || r.category_norm,
        score: r.score.trim(),
        is_failed: r.isFailed ? true : r.failTouched ? false : undefined,
      }));

      const res = await archiveSemesterCourses({
        term: effectiveTerm,
        items,
        clearUncommittedInPlan: clearUncommitted,
      });

      const failSuffix = res.failed_count > 0 ? `（含 ${res.failed_count} 门挂科）` : "";
      pushToast(
        `已归档 ${res.archived_count} 门课程至「${res.term}」已修记录${failSuffix}`,
        "success",
        4200,
      );
      setOpen(false);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "结课归档失败，请重试";
      setErrorMsg(msg);
      pushToast(msg, "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={() => !submitting && setOpen(false)}
      title="结课转入已修课程"
      subtitle="支持按学期切换归档，将正式选定课程批量写入已修成绩台账，实时联动毕业学分与重修标记"
      size="lg"
      footer={
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary tabular-nums">
            <span>
              已勾选 <strong className="text-ink">{checkedRows.length}</strong> 门
            </span>
            <span>·</span>
            <span>
              预计实得 <strong className="text-success-text">{formatCredits(earnedCredits)}</strong> 分
            </span>
            {failedCheckedCount > 0 && (
              <Badge variant="danger" size="xs" dot>
                含 {failedCheckedCount} 门挂科
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <Button
              variant="secondary"
              size="sm"
              disabled={submitting}
              onClick={() => setOpen(false)}
            >
              取消
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={submitting}
              disabled={loadingTerm || checkedRows.length === 0 || !effectiveTerm}
              leftIcon={<Archive className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={() => void handleSubmit()}
            >
              确认归档 ({checkedRows.length})
            </Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        {/* Archive Term Selector */}
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1 min-w-0 space-y-1">
              <label
                htmlFor={selectId}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary"
              >
                <CalendarRange className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                归档学期选择
              </label>
              <select
                id={selectId}
                aria-label="选择归档目标学期"
                disabled={submitting}
                value={customMode ? CUSTOM_TERM_VALUE : selectedTerm}
                onChange={(e) => handleSelectChange(e.target.value)}
                className="h-9 w-full rounded-lg border border-line-default bg-surface px-3 text-sm font-medium text-ink transition-colors hover:border-line-strong"
              >
                {termSelectOptions.map((opt) => {
                  const countText = opt.summary
                    ? `${opt.summary.count} 门已选定 · ${formatCredits(opt.summary.total_credits)} 分`
                    : "0 门已选定";
                  const currentTag = opt.isCurrent ? "当前学期 · " : "";
                  return (
                    <option key={opt.term} value={opt.term}>
                      {opt.term}（{currentTag}
                      {countText}）
                    </option>
                  );
                })}
                <option value={CUSTOM_TERM_VALUE}>自定义输入其他学期…</option>
              </select>
            </div>

            {rows.length > 0 && !loadingTerm && (
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {committedRowCount > 0 && (
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() =>
                      setRows((prev) => prev.map((r) => ({ ...r, checked: r.isCommitted })))
                    }
                  >
                    仅选正式选定 ({committedRowCount})
                  </Button>
                )}
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => setRows((prev) => prev.map((r) => ({ ...r, checked: true })))}
                >
                  全选
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => setRows((prev) => prev.map((r) => ({ ...r, checked: false })))}
                >
                  全不选
                </Button>
              </div>
            )}
          </div>

          {customMode && (
            <div className="space-y-1">
              <label className="text-[11px] text-ink-tertiary block">
                自定义归档学期名称
              </label>
              <input
                type="text"
                list={termListId}
                value={customTermDraft}
                onChange={(e) => setCustomTermDraft(e.target.value)}
                placeholder="例如：2026-2027学年第一学期"
                autoFocus
                className="h-9 w-full rounded-lg border border-accent bg-surface px-3 text-sm text-ink placeholder:text-ink-muted"
              />
              <datalist id={termListId}>
                {terms.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
          )}

          {/* Pending Unarchived Terms Quick-Select Pills */}
          {effectiveSummary.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] font-medium text-ink-tertiary mr-0.5">
                待归档在修学期：
              </span>
              {effectiveSummary.map((item) => {
                const isActive = !customMode && selectedTerm === item.term;
                return (
                  <button
                    key={item.term}
                    type="button"
                    aria-pressed={isActive}
                    disabled={submitting}
                    onClick={() => handleSelectPresetTerm(item.term)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors max-w-full",
                      isActive
                        ? "border-info-border bg-info-soft text-info-text shadow-xs"
                        : "border-line-default bg-surface text-ink-secondary hover:bg-hover hover:text-ink",
                    )}
                  >
                    <span className="truncate max-w-[200px]">{item.term}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.25 font-mono text-[10px] font-semibold tabular-nums shrink-0",
                        isActive ? "bg-info/15 text-info-text" : "bg-subtle text-ink-tertiary",
                      )}
                    >
                      {item.count} 门
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {isArchivingOtherTerm && (
          <div className="flex items-start gap-2 rounded-xl border border-info-border bg-info-soft/50 px-3.5 py-2.5 text-xs text-info-text">
            <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              正在归档非当前学期 <strong className="font-semibold">「{effectiveTerm}」</strong> 的课程；归档完成后将写入该学期的已修成绩并自动移出对应选定记录，不会更改您当前浏览的「{currentTerm}」。
            </span>
          </div>
        )}

        {!loadingTerm && rows.length > 0 && committedRowCount === 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-info-border bg-info-soft/50 px-3.5 py-2.5 text-xs text-info-text">
            <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              该学期暂无「正式选定」课程。您可以直接勾选下方备选方案中的课程进行归档，或先切换上方待归档学期。
            </span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger-border bg-danger-soft/60 px-3.5 py-2.5 text-xs text-danger-text"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {loadingTerm ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-line bg-surface py-10 text-xs text-ink-tertiary">
            <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
            <span>正在加载「{selectedTerm}」的正式选定课程…</span>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            compact
            icon={<Archive className="h-5 w-5 text-ink-muted" />}
            title="该学期暂无可归档的课程"
            description="请切换上方学期查看其他待归档课程，或先在查选课中添加备选并标记「正式选定」，也可前往「已修课程」手动补录。"
          />
        ) : (
          <div className="rounded-xl border border-line divide-y divide-line max-h-[320px] overflow-y-auto custom-scroll bg-surface">
            {rows.map((row) => (
              <ArchiveCourseRow
                key={row.key}
                row={row}
                onToggleChecked={(checked) => updateRow(row.key, { checked })}
                onScoreChange={(score) =>
                  updateRow(row.key, {
                    score,
                    isFailed: !row.failTouched ? inferFailedFromScore(score) : row.isFailed,
                  })
                }
                onToggleFailed={() =>
                  updateRow(row.key, { isFailed: !row.isFailed, failTouched: true })
                }
              />
            ))}
          </div>
        )}

        {!loadingTerm && rows.length > 0 && uncommittedRowCount > 0 && (
          <label className="flex items-start gap-2.5 rounded-xl border border-line bg-subtle/40 px-3.5 py-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={clearUncommitted}
              onChange={(e) => setClearUncommitted(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-line-strong accent-[var(--accent)]"
            />
            <span className="text-xs leading-relaxed">
              <span className="font-medium text-ink block">
                {isArchivingOtherTerm
                  ? `归档后同时清空「${effectiveTerm}」方案中未选定的纯备选课程`
                  : "归档后同时清空本方案中未选定的纯备选课程"}
              </span>
              <span className="text-ink-tertiary">
                已归档的课程会自动从该学期方案、周课表与正式选定列表移出；未勾选此项时，其余纯备选课程会继续保留。
              </span>
            </span>
          </label>
        )}
      </div>
    </Dialog>
  );
}
