import type { FilterOptionsData, SearchFilterState } from "@/api/types";
import { Button } from "@/components/common";
import { cn } from "@/utils/cn";

export interface AdvancedFilterPanelProps {
  panelId: string;
  filters: SearchFilterState;
  filterOptions: FilterOptionsData | null;
  advancedCount: number;
  onPatchFilters: (patch: Partial<SearchFilterState>) => void;
  onToggleCategory: (cat: string) => void;
  onClearAdvanced: () => void;
}

type TriState = "all" | "1" | "0";

function boolToTri(val: boolean | null): TriState {
  if (val === true) return "1";
  if (val === false) return "0";
  return "all";
}

function triToBool(val: string): boolean | null {
  if (val === "1") return true;
  if (val === "0") return false;
  return null;
}

export function AdvancedFilterPanel({
  panelId,
  filters,
  filterOptions,
  advancedCount,
  onPatchFilters,
  onToggleCategory,
  onClearAdvanced,
}: AdvancedFilterPanelProps) {
  const creditBoundsMin = filterOptions?.credit_min ?? 0;
  const creditBoundsMax = Math.max(6, filterOptions?.credit_max ?? 6);
  const currentMin = filters.credit_min ?? creditBoundsMin;
  const currentMax = filters.credit_max ?? creditBoundsMax;

  return (
    <div
      id={panelId}
      className="rounded-xl border border-line bg-subtle/40 p-3.5 sm:p-4 space-y-4 min-w-0"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink">多维精准筛选</span>
        <Button
          variant="ghost"
          size="xs"
          onClick={onClearAdvanced}
          disabled={advancedCount === 0}
        >
          清空高级条件
        </Button>
      </div>

      {/* Graduation Category Multi-Select */}
      {filterOptions && filterOptions.category_norm.length > 0 && (
        <fieldset className="space-y-1.5 min-w-0">
          <legend className="text-xs font-medium text-ink-secondary">
            毕业要求板块（可多选）
          </legend>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {filterOptions.category_norm.map((cat) => {
              const active = filters.category_norm.includes(cat);
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onToggleCategory(cat)}
                  className={cn(
                    "rounded-md border px-2.5 py-1.5 sm:py-1 text-xs transition-colors",
                    active
                      ? "border-accent-border bg-accent-soft text-accent-text font-medium"
                      : "border-line bg-surface text-ink-secondary hover:bg-hover hover:text-ink",
                  )}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      {/* Curriculum Status, Term, Text & Credit Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 min-w-0">
        <div className="space-y-1 sm:col-span-2 lg:col-span-2 min-w-0">
          <span id="adv-curriculum-label" className="block text-xs font-medium text-ink-secondary">
            培养方案
          </span>
          <div
            role="group"
            aria-labelledby="adv-curriculum-label"
            className="grid grid-cols-3 gap-1 min-h-9 sm:h-8.5 rounded-lg border border-line-default bg-surface p-0.5"
          >
            {(
              [
                { value: null, label: "全部" },
                { value: true, label: "是 · 方案内" },
                { value: false, label: "否 · 方案外" },
              ] as const
            ).map((opt) => {
              const active = filters.is_in_curriculum === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onPatchFilters({ is_in_curriculum: opt.value })}
                  className={cn(
                    "flex items-center justify-center rounded-md px-1.5 sm:px-2 py-1 text-xs whitespace-nowrap transition-colors",
                    active
                      ? "bg-accent-soft text-accent-text border border-accent-border font-semibold shadow-xs"
                      : "border border-transparent text-ink-secondary hover:bg-hover hover:text-ink font-medium",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1 min-w-0">
          <label htmlFor="adv-offering-term" className="block text-xs font-medium text-ink-secondary">
            实际开课学期
          </label>
          <select
            id="adv-offering-term"
            value={filters.offering_term[0] || ""}
            onChange={(e) =>
              onPatchFilters({
                offering_term: e.target.value ? [e.target.value] : [],
              })
            }
            className="w-full h-9 sm:h-8.5 rounded-lg border border-line-default bg-surface px-2.5 text-xs text-ink"
          >
            <option value="">全部开课学期</option>
            {(filterOptions?.offering_term || []).map((term) => (
              <option key={term} value={term}>
                {term}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1 min-w-0">
          <label htmlFor="adv-teacher" className="block text-xs font-medium text-ink-secondary">
            任课教师
          </label>
          <input
            id="adv-teacher"
            type="text"
            value={filters.teacher}
            onChange={(e) => onPatchFilters({ teacher: e.target.value })}
            placeholder="输入教师姓名"
            autoCorrect="off"
            spellCheck={false}
            className="w-full h-9 sm:h-8.5 rounded-lg border border-line-default bg-surface px-2.5 text-xs text-ink placeholder:text-ink-muted"
          />
        </div>

        <div className="space-y-1 min-w-0">
          <label htmlFor="adv-location" className="block text-xs font-medium text-ink-secondary">
            校区 / 上课地点
          </label>
          <input
            id="adv-location"
            type="text"
            value={filters.location}
            onChange={(e) => onPatchFilters({ location: e.target.value })}
            placeholder="例如：麦庐、蛟桥、翼轸楼"
            autoCorrect="off"
            spellCheck={false}
            className="w-full h-9 sm:h-8.5 rounded-lg border border-line-default bg-surface px-2.5 text-xs text-ink placeholder:text-ink-muted"
          />
        </div>

        <div className="space-y-1 min-w-0">
          <label htmlFor="adv-admin-class" className="block text-xs font-medium text-ink-secondary">
            行政班级
          </label>
          <input
            id="adv-admin-class"
            type="text"
            value={filters.admin_class}
            onChange={(e) => onPatchFilters({ admin_class: e.target.value })}
            placeholder="例如：软件241、财管241"
            autoCorrect="off"
            spellCheck={false}
            className="w-full h-9 sm:h-8.5 rounded-lg border border-line-default bg-surface px-2.5 text-xs text-ink placeholder:text-ink-muted"
          />
        </div>

        {/* Dual Credit Range Slider */}
        <div className="space-y-1 sm:col-span-2 lg:col-span-2 min-w-0">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-ink-secondary">学分范围</span>
            <span className="font-mono tabular-nums text-accent-text font-medium">
              {filters.credit_min === null && filters.credit_max === null
                ? "全部学分"
                : `${currentMin} – ${currentMax} 学分`}
            </span>
          </div>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-h-9 sm:min-h-8.5 rounded-lg border border-line bg-surface px-2.5 py-1.5">
            <label className="flex items-center gap-1.5 text-xs text-ink-tertiary flex-1 min-w-[120px] sm:min-w-0">
              <span className="shrink-0 whitespace-nowrap">最低</span>
              <input
                type="range"
                aria-label="最低学分"
                min={creditBoundsMin}
                max={creditBoundsMax}
                step={0.5}
                value={currentMin}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onPatchFilters({
                    credit_min: val <= creditBoundsMin ? null : Math.min(val, currentMax),
                  });
                }}
                className="flex-1 min-w-0 w-full accent-accent"
              />
              <span className="min-w-[2.25rem] shrink-0 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                {currentMin}
              </span>
            </label>
            <span className="shrink-0 text-ink-muted" aria-hidden="true">~</span>
            <label className="flex items-center gap-1.5 text-xs text-ink-tertiary flex-1 min-w-[120px] sm:min-w-0">
              <span className="shrink-0 whitespace-nowrap">最高</span>
              <input
                type="range"
                aria-label="最高学分"
                min={creditBoundsMin}
                max={creditBoundsMax}
                step={0.5}
                value={currentMax}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onPatchFilters({
                    credit_max: val >= creditBoundsMax ? null : Math.max(val, currentMin),
                  });
                }}
                className="flex-1 min-w-0 w-full accent-accent"
              />
              <span className="min-w-[2.25rem] shrink-0 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                {currentMax}
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Boolean Attributes */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {(
          [
            ["adv-completed", "是否已修", "is_completed", "已修过", "未修过"],
            ["adv-required", "是否必修", "is_required", "必修课", "非必修"],
            ["adv-online", "授课方式", "is_online", "线上网课", "线下实体"],
            ["adv-has-time", "排课时间", "has_time_info", "有明确时间", "无明确时间"],
          ] as const
        ).map(([id, label, field, yesLabel, noLabel]) => (
          <div key={id} className="space-y-1 min-w-0">
            <label htmlFor={id} className="block text-[11px] font-medium text-ink-tertiary">
              {label}
            </label>
            <select
              id={id}
              value={boolToTri(filters[field])}
              onChange={(e) => onPatchFilters({ [field]: triToBool(e.target.value) })}
              className="w-full h-9 sm:h-8 rounded-lg border border-line-default bg-surface px-2 text-xs text-ink"
            >
              <option value="all">全部</option>
              <option value="1">{yesLabel}</option>
              <option value="0">{noLabel}</option>
            </select>
          </div>
        ))}
      </div>
    </div>
  );
}
