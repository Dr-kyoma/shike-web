import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Search, X, Zap } from "lucide-react";
import { api, ApiError } from "@/api/client";
import type { CourseSearchRow, SearchResponse, SearchSortBy } from "@/api/types";
import { Badge, Button, Card, EmptyState, SkeletonRows } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { cn } from "@/utils/cn";
import { csvEscape, formatCredits } from "@/utils/course";
import { copyText, downloadTextFile } from "@/utils/export";
import { CourseResultCards } from "./CourseResultCards";
import { CourseResultTable } from "./CourseResultTable";
import { SearchFilterBar } from "./SearchFilterBar";
import { SearchRecentChips, SearchResultsToolbar } from "./SearchResultsToolbar";

export function SearchWorkspace() {
  const searchFilters = usePlannerStore((s) => s.searchFilters);
  const setSearchFilters = usePlannerStore((s) => s.setSearchFilters);
  const resetSearchFilters = usePlannerStore((s) => s.resetSearchFilters);
  const searchNonce = usePlannerStore((s) => s.searchNonce);
  const dataRevision = usePlannerStore((s) => s.dataRevision);
  const filterOptions = usePlannerStore((s) => s.filterOptions);
  const resultView = usePlannerStore((s) => s.resultView);
  const setResultView = usePlannerStore((s) => s.setResultView);
  const recentSearches = usePlannerStore((s) => s.recentSearches);
  const addRecentSearch = usePlannerStore((s) => s.addRecentSearch);
  const clearRecentSearches = usePlannerStore((s) => s.clearRecentSearches);
  const recentViewed = usePlannerStore((s) => s.recentViewed);
  const clearRecentViewed = usePlannerStore((s) => s.clearRecentViewed);
  const plans = usePlannerStore((s) => s.plans);
  const activePlanId = usePlannerStore((s) => s.activePlanId);
  const toggleSelected = usePlannerStore((s) => s.toggleSelected);
  const openCourseDetail = usePlannerStore((s) => s.openCourseDetail);
  const setHoveredCourse = usePlannerStore((s) => s.setHoveredCourse);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === activePlanId) || plans[0],
    [plans, activePlanId],
  );
  const selectedCourses = activePlan?.selectedCourses || [];
  const selectedKeys = useMemo(() => new Set(selectedCourses.map((c) => c.key)), [selectedCourses]);

  const [keywordInput, setKeywordInput] = useState(searchFilters.any_keyword);
  const [result, setResult] = useState<SearchResponse | null>(null);
  const [accumulatedRows, setAccumulatedRows] = useState<CourseSearchRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");

  const abortRef = useRef<AbortController | null>(null);
  const appendNextRef = useRef(false);

  useEffect(() => {
    setKeywordInput(searchFilters.any_keyword);
  }, [searchFilters.any_keyword]);

  useEffect(() => {
    if (keywordInput === searchFilters.any_keyword) return;
    const timer = window.setTimeout(() => {
      setSearchFilters({ any_keyword: keywordInput });
    }, 170);
    return () => window.clearTimeout(timer);
  }, [keywordInput, searchFilters.any_keyword, setSearchFilters]);

  useEffect(() => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const isAppend = appendNextRef.current && searchFilters.page > 1;
    appendNextRef.current = false;
    if (isAppend) setLoadingMore(true);
    else setLoading(true);
    setError(null);

    api
      .searchCourses(
        {
          any_keyword: searchFilters.any_keyword.trim() || undefined,
          course_code: searchFilters.course_code.trim() || undefined,
          course_name: searchFilters.course_name.trim() || undefined,
          category_norm: searchFilters.category_norm.length ? searchFilters.category_norm : undefined,
          category_raw: searchFilters.category_raw.length ? searchFilters.category_raw : undefined,
          source: searchFilters.source.length ? searchFilters.source : undefined,
          term: searchFilters.term.length ? searchFilters.term : undefined,
          curriculum_term: searchFilters.curriculum_term.length
            ? searchFilters.curriculum_term
            : undefined,
          offering_term: searchFilters.offering_term.length
            ? searchFilters.offering_term
            : undefined,
          completed_term: searchFilters.completed_term.length
            ? searchFilters.completed_term
            : undefined,
          teacher: searchFilters.teacher.trim() || undefined,
          class_name: searchFilters.class_name.trim() || undefined,
          admin_class: searchFilters.admin_class.trim() || undefined,
          location: searchFilters.location.trim() || undefined,
          credit_min: searchFilters.credit_min,
          credit_max: searchFilters.credit_max,
          is_completed: searchFilters.is_completed,
          is_in_curriculum: searchFilters.is_in_curriculum,
          is_offered_this_term: searchFilters.is_offered_this_term,
          is_required: searchFilters.is_required,
          is_online: searchFilters.is_online,
          has_time_info: searchFilters.has_time_info,
          hide_conflicts: searchFilters.hide_conflicts,
          sort_by: searchFilters.sort_by,
          sort_dir: searchFilters.sort_dir,
          page: searchFilters.page,
          page_size: searchFilters.page_size,
          selected_courses: selectedCourses,
        },
        { signal: controller.signal },
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setResult(res);
        setAccumulatedRows((prev) => (isAppend ? [...prev, ...res.rows] : res.rows));
        setStatusAnnouncement(`找到 ${res.total} 条记录，耗时 ${res.query_ms.toFixed(1)} 毫秒`);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof ApiError ? err.message : "课程搜索请求失败");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          setLoadingMore(false);
        }
      });

    return () => controller.abort();
  }, [searchFilters, selectedCourses, searchNonce, dataRevision]);

  const handleSubmitKeyword = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (keywordInput.trim()) addRecentSearch(keywordInput.trim());
      setSearchFilters({ any_keyword: keywordInput, page: 1 });
    },
    [keywordInput, addRecentSearch, setSearchFilters],
  );

  const handleSort = useCallback(
    (column: SearchSortBy) => {
      const nextDir =
        searchFilters.sort_by === column && searchFilters.sort_dir === "asc" ? "desc" : "asc";
      setSearchFilters({ sort_by: column, sort_dir: nextDir, page: 1 });
      setStatusAnnouncement(`已按列排序（${nextDir === "asc" ? "升序" : "降序"}）`);
    },
    [searchFilters.sort_by, searchFilters.sort_dir, setSearchFilters],
  );

  const handleToggleSelect = useCallback(
    (row: CourseSearchRow) => {
      const added = toggleSelected(row);
      pushToast(
        `${added ? "已加入备选" : "已移出备选"}：${row.course_name || row.course_code}`,
        added ? "success" : "info",
        2400,
      );
    },
    [toggleSelected, pushToast],
  );

  const handleOpenDetail = useCallback(
    (row: CourseSearchRow) => {
      if (!row.course_code) {
        pushToast("该记录缺少课程代码，无法查看完整档案", "warning");
        return;
      }
      openCourseDetail(row.course_code, row);
    },
    [openCourseDetail, pushToast],
  );

  const handleCopySummary = async () => {
    if (accumulatedRows.length === 0) {
      pushToast("当前无搜索结果可复制", "warning");
      return;
    }
    const slice = accumulatedRows.slice(0, 50);
    const text = [
      `拾课 · 课程搜索结果摘要（共匹配 ${result?.total ?? accumulatedRows.length} 条，展示前 ${slice.length} 条）：`,
      ...slice.map(
        (r, i) =>
          `${i + 1}. [${r.course_code || "无代码"}] ${r.course_name} (${formatCredits(r.credits)}学分, ${r.category_norm || "未分类"}) - ${r.teacher || "教师未填"} ${r.time_raw || ""}`,
      ),
    ].join("\n");
    const ok = await copyText(text);
    pushToast(ok ? `已复制前 ${slice.length} 条结果摘要` : "复制失败", ok ? "success" : "error");
  };

  const handleExportCsv = () => {
    if (accumulatedRows.length === 0) {
      pushToast("当前无搜索结果可导出", "warning");
      return;
    }
    const headers = [
      "课程代码", "课程名称", "学分", "毕业要求板块", "考核方式",
      "任课教师", "上课时间", "地点", "行政班级", "已修", "必修", "网课",
    ];
    const lines = [
      headers.join(","),
      ...accumulatedRows.map((r) =>
        [
          csvEscape(r.course_code), csvEscape(r.course_name), csvEscape(formatCredits(r.credits)),
          csvEscape(r.category_norm || r.category_raw), csvEscape(r.exam_type),
          csvEscape(r.teacher), csvEscape(r.time_raw), csvEscape(r.location),
          csvEscape(r.admin_class), r.is_completed === 1 ? "是" : "否",
          r.is_required === 1 ? "是" : "否", r.is_online === 1 ? "是" : "否",
        ].join(","),
      ),
    ];
    downloadTextFile("course_search_results.csv", lines.join("\n"), "text/csv;charset=utf-8");
    pushToast(`已导出当前 ${accumulatedRows.length} 条记录 CSV`, "success");
  };

  const totalPages = result?.total_pages ?? 1;

  return (
    <div className="space-y-4">
      <div role="status" aria-live="polite" className="visually-hidden">
        {statusAnnouncement}
      </div>

      <Card elevated padding="md" className="space-y-3">
        <search>
          <form onSubmit={handleSubmitKeyword} className="space-y-3">
            <div className="relative flex items-center gap-2 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-tertiary"
                  aria-hidden="true"
                />
                <label htmlFor="workspace-search-input" className="visually-hidden">
                  检索全校课程（代码、名称、教师、地点、时间）
                </label>
                <input
                  id="workspace-search-input"
                  type="search"
                  value={keywordInput}
                  onChange={(e) => setKeywordInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault();
                  }}
                  placeholder="搜课程名、代码、教师或地点..."
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="search"
                  className="w-full h-11 sm:h-10 rounded-xl border border-line-default bg-surface pl-9 pr-10 sm:pr-24 text-sm text-ink placeholder:text-ink-muted transition-colors focus:border-accent"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                  {keywordInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setKeywordInput("");
                        setSearchFilters({ any_keyword: "" });
                      }}
                      aria-label="清空搜索词"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-tertiary hover:bg-hover hover:text-ink"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {result && (
                    <Badge
                      variant="success"
                      size="xs"
                      icon={<Zap className="h-2.5 w-2.5" aria-hidden="true" />}
                      className="hidden sm:inline-flex font-mono"
                      title="浏览器本地引擎极速检索耗时"
                    >
                      {result.query_ms.toFixed(1)} ms
                    </Badge>
                  )}
                </div>
              </div>
              <Button type="submit" variant="primary" size="md" loading={loading} className="shrink-0 h-11 sm:h-10">
                搜索
              </Button>
            </div>

            <SearchFilterBar
              filters={searchFilters}
              filterOptions={filterOptions}
              hasSelectionContext={selectedCourses.length > 0}
              onPatchFilters={setSearchFilters}
              onResetFilters={() => {
                setKeywordInput("");
                resetSearchFilters();
              }}
            />
          </form>
        </search>

        <SearchRecentChips
          recentSearches={recentSearches}
          recentViewed={recentViewed}
          onSelectSearch={(kw) => {
            setKeywordInput(kw);
            setSearchFilters({ any_keyword: kw, page: 1 });
          }}
          onClearSearches={clearRecentSearches}
          onSelectViewed={(code) => openCourseDetail(code)}
          onClearViewed={clearRecentViewed}
        />
      </Card>

      <SearchResultsToolbar
        total={result?.total ?? 0}
        stats={result?.stats}
        resultView={resultView}
        onChangeView={setResultView}
        onCopySummary={handleCopySummary}
        onExportCsv={handleExportCsv}
      />

      {error ? (
        <EmptyState
          title="检索服务暂时不可用"
          description={error}
          action={
            <Button variant="primary" size="sm" onClick={() => setSearchFilters({ page: 1 })}>
              重试检索
            </Button>
          }
        />
      ) : loading && accumulatedRows.length === 0 ? (
        <SkeletonRows count={8} />
      ) : accumulatedRows.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" />}
          title="没有找到符合条件的课程"
          description="请尝试放宽筛选条件、切换当前学期，或清空冲突隐藏过滤后重新查看。"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setKeywordInput("");
                resetSearchFilters();
              }}
            >
              重置全部筛选条件
            </Button>
          }
        />
      ) : (
        <div className={cn("space-y-3 transition-opacity", loading && "opacity-65")}>
          {resultView === "table" ? (
            <CourseResultTable
              rows={accumulatedRows}
              sortBy={searchFilters.sort_by}
              sortDir={searchFilters.sort_dir}
              selectedKeys={selectedKeys}
              hasSelectionContext={selectedCourses.length > 0}
              onSort={handleSort}
              onToggleSelect={handleToggleSelect}
              onOpenDetail={handleOpenDetail}
              onHoverRow={setHoveredCourse}
            />
          ) : (
            <CourseResultCards
              rows={accumulatedRows}
              selectedKeys={selectedKeys}
              hasSelectionContext={selectedCourses.length > 0}
              onToggleSelect={handleToggleSelect}
              onOpenDetail={handleOpenDetail}
              onHoverRow={setHoveredCourse}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-xs text-ink-secondary">
            <span className="tabular-nums">
              已显示 <strong className="text-ink">{accumulatedRows.length}</strong> / 共{" "}
              <strong className="text-ink">{result?.total ?? 0}</strong> 条记录（第{" "}
              {searchFilters.page} / {Math.max(1, totalPages)} 页）
            </span>

            <div className="flex items-center gap-2">
              {result?.has_more && (
                <Button
                  variant="secondary"
                  size="xs"
                  loading={loadingMore}
                  onClick={() => {
                    appendNextRef.current = true;
                    setSearchFilters({ page: searchFilters.page + 1 });
                  }}
                >
                  追加加载下一页
                </Button>
              )}

              <div className="inline-flex items-center gap-1">
                <Button
                  variant="outline"
                  size="xs"
                  disabled={searchFilters.page <= 1 || loading}
                  onClick={() => setSearchFilters({ page: Math.max(1, searchFilters.page - 1) })}
                  leftIcon={<ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  上一页
                </Button>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={!result?.has_more || loading}
                  onClick={() => setSearchFilters({ page: searchFilters.page + 1 })}
                  rightIcon={<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  下一页
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
