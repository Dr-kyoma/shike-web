import { useId, useState } from "react";
import { ChevronDown, ChevronUp, RotateCcw, SlidersHorizontal, Sparkles, X } from "lucide-react";
import type { FilterOptionsData, SearchFilterState } from "@/api/types";
import { Badge, Button } from "@/components/common";
import { cn } from "@/utils/cn";
import { AdvancedFilterPanel } from "./AdvancedFilterPanel";

export interface SearchFilterBarProps {
  filters: SearchFilterState;
  filterOptions: FilterOptionsData | null;
  hasSelectionContext: boolean;
  onPatchFilters: (patch: Partial<SearchFilterState>) => void;
  onResetFilters: () => void;
}

function countAdvancedFilters(f: SearchFilterState): number {
  let count = 0;
  if (f.category_norm.length > 0) count += f.category_norm.length;
  if (f.offering_term.length > 0) count += 1;
  if (f.credit_min !== null || f.credit_max !== null) count += 1;
  if (f.teacher.trim()) count += 1;
  if (f.location.trim()) count += 1;
  if (f.admin_class.trim()) count += 1;
  if (f.is_completed !== null) count += 1;
  if (f.is_in_curriculum !== null) count += 1;
  if (f.is_required !== null) count += 1;
  if (f.is_online !== null) count += 1;
  if (f.has_time_info !== null) count += 1;
  return count;
}

export function SearchFilterBar({
  filters,
  filterOptions,
  hasSelectionContext,
  onPatchFilters,
  onResetFilters,
}: SearchFilterBarProps) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const panelId = useId();
  const advancedCount = countAdvancedFilters(filters);

  const isOnlyThisTerm = filters.is_offered_this_term === true;
  const isOnlyUncompleted = filters.is_completed === false;
  const isHideConflicts = filters.hide_conflicts;
  const isInCurriculum = filters.is_in_curriculum === true;
  const isOutsideCurriculum = filters.is_in_curriculum === false;
  const isUncompletedRequiredThisTerm =
    filters.is_offered_this_term === true &&
    filters.is_completed === false &&
    filters.is_required === true;
  const isGenEdOnline = filters.is_online === true && filters.is_offered_this_term === true;

  const toggleCategory = (cat: string) => {
    const exists = filters.category_norm.includes(cat);
    onPatchFilters({
      category_norm: exists
        ? filters.category_norm.filter((c) => c !== cat)
        : [...filters.category_norm, cat],
    });
  };

  const clearAdvancedOnly = () => {
    onPatchFilters({
      category_norm: [],
      curriculum_term: [],
      offering_term: [],
      credit_min: null,
      credit_max: null,
      teacher: "",
      location: "",
      admin_class: "",
      is_completed: null,
      is_in_curriculum: null,
      is_required: null,
      is_online: null,
      has_time_info: null,
    });
  };

  const chipClass = (active: boolean) =>
    cn(
      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 sm:py-1 text-xs font-medium whitespace-nowrap transition-colors select-none mobile-touch-btn",
      active
        ? "border-accent-border bg-accent-soft text-accent-text"
        : "border-line bg-surface text-ink-secondary hover:border-line-default hover:bg-hover hover:text-ink",
    );

  return (
    <div className="space-y-2.5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-start gap-2 min-w-0">
        {/* Single-row horizontally scrollable chip strip on mobile with snap */}
        <div
          role="region"
          tabIndex={0}
          aria-label="快捷筛选标签"
          className="chip-scroller gap-1.5 sm:gap-2 flex-1 min-w-0 py-0.5 sm:flex-wrap sm:overflow-visible"
        >
          <span className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-ink-tertiary mr-0.5">
            <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            快捷筛选
          </span>

          <button
            type="button"
            aria-pressed={isOnlyThisTerm}
            onClick={() => onPatchFilters({ is_offered_this_term: isOnlyThisTerm ? null : true })}
            className={chipClass(isOnlyThisTerm)}
          >
            仅本学期开课
          </button>

          <button
            type="button"
            aria-pressed={isOnlyUncompleted}
            onClick={() => onPatchFilters({ is_completed: isOnlyUncompleted ? null : false })}
            className={chipClass(isOnlyUncompleted)}
          >
            仅未修
          </button>

          <button
            type="button"
            aria-pressed={isHideConflicts}
            onClick={() => onPatchFilters({ hide_conflicts: !isHideConflicts })}
            title={
              hasSelectionContext
                ? "自动过滤与当前方案已选课程时间冲突的班次"
                : "加入备选课程后可实时过滤时间冲突班次"
            }
            className={chipClass(isHideConflicts)}
          >
            隐藏时间冲突
          </button>

          <button
            type="button"
            aria-pressed={isUncompletedRequiredThisTerm}
            onClick={() =>
              onPatchFilters(
                isUncompletedRequiredThisTerm
                  ? { is_required: null, is_completed: null }
                  : { is_offered_this_term: true, is_completed: false, is_required: true },
              )
            }
            className={chipClass(isUncompletedRequiredThisTerm)}
          >
            本学期未修必修
          </button>

          <button
            type="button"
            aria-pressed={isGenEdOnline}
            onClick={() =>
              onPatchFilters(
                isGenEdOnline
                  ? { is_online: null }
                  : { is_offered_this_term: true, is_online: true },
              )
            }
            className={chipClass(isGenEdOnline)}
          >
            通识网课
          </button>

          <button
            type="button"
            aria-pressed={isInCurriculum}
            onClick={() => onPatchFilters({ is_in_curriculum: isInCurriculum ? null : true })}
            className={chipClass(isInCurriculum)}
          >
            培养方案内
          </button>

          <button
            type="button"
            aria-pressed={isOutsideCurriculum}
            onClick={() => onPatchFilters({ is_in_curriculum: isOutsideCurriculum ? null : false })}
            className={chipClass(isOutsideCurriculum)}
          >
            方案外
          </button>
        </div>

        {/* Advanced Filter & Reset Controls */}
        <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0">
          <Button
            variant={advancedOpen || advancedCount > 0 ? "subtle" : "outline"}
            size="xs"
            aria-expanded={advancedOpen}
            aria-controls={panelId}
            onClick={() => setAdvancedOpen((v) => !v)}
            className="mobile-touch-btn"
            leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
            rightIcon={
              advancedOpen ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )
            }
          >
            高级筛选
            {advancedCount > 0 && (
              <Badge variant="accent" size="xs" className="ml-0.5 px-1.5 py-0">
                {advancedCount}
              </Badge>
            )}
          </Button>

          {(advancedCount > 0 || filters.any_keyword || filters.hide_conflicts) && (
            <Button
              variant="ghost"
              size="xs"
              className="mobile-touch-btn"
              onClick={onResetFilters}
              leftIcon={<RotateCcw className="h-3 w-3" aria-hidden="true" />}
            >
              重置
            </Button>
          )}
        </div>
      </div>

      {filters.category_norm.length > 0 && !advancedOpen && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-ink-tertiary">当前板块：</span>
          {filters.category_norm.map((cat) => (
            <Badge key={cat} variant="accent" size="sm" className="gap-1 pr-1">
              <span>{cat}</span>
              <button
                type="button"
                onClick={() => toggleCategory(cat)}
                aria-label={`移除板块筛选 ${cat}`}
                className="rounded-full p-0.5 hover:bg-accent-soft-hover"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </Badge>
          ))}
        </div>
      )}

      {advancedOpen && (
        <AdvancedFilterPanel
          panelId={panelId}
          filters={filters}
          filterOptions={filterOptions}
          advancedCount={advancedCount}
          onPatchFilters={onPatchFilters}
          onToggleCategory={toggleCategory}
          onClearAdvanced={clearAdvancedOnly}
        />
      )}
    </div>
  );
}
