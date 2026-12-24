import {
  CalendarDays,
  GraduationCap,
  MoreHorizontal,
  Search,
  ShoppingBag,
} from "lucide-react";
import { usePlannerStore } from "@/store/usePlannerStore";
import { cn } from "@/utils/cn";
import { formatCredits } from "@/utils/course";

export function MobileBottomNav() {
  const workspace = usePlannerStore((s) => s.workspace);
  const setWorkspace = usePlannerStore((s) => s.setWorkspace);
  const selectedRailOpen = usePlannerStore((s) => s.selectedRailOpen);
  const setSelectedRailOpen = usePlannerStore((s) => s.setSelectedRailOpen);
  const mobileMoreOpen = usePlannerStore((s) => s.mobileMoreOpen);
  const setMobileMoreOpen = usePlannerStore((s) => s.setMobileMoreOpen);
  const plans = usePlannerStore((s) => s.plans);
  const activePlanId = usePlannerStore((s) => s.activePlanId);
  const timetableData = usePlannerStore((s) => s.timetableData);
  const graduationData = usePlannerStore((s) => s.graduationData);
  const completedSummary = usePlannerStore((s) => s.completedSummary);

  const activePlan = plans.find((p) => p.id === activePlanId) || plans[0];
  const selectedCount = activePlan?.selectedCourses.length ?? 0;
  const timetableCount = activePlan?.timetableCourses.length ?? 0;
  const conflictCount = timetableData?.summary?.conflicts ?? 0;
  const remainingGap = graduationData?.summary?.total_remaining_credits;
  const failedCount = completedSummary?.failed_count ?? 0;

  const isMoreActive =
    mobileMoreOpen || workspace === "completed" || workspace === "data";

  const tabBase =
    "relative flex flex-1 min-w-0 flex-col items-center justify-center gap-0.5 min-h-[50px] px-1 pt-1.5 pb-1 text-[11px] font-medium transition-colors select-none";

  const activeIndicator = (active: boolean) =>
    active ? (
      <span
        aria-hidden="true"
        className="absolute top-0 inset-x-3 h-[2.5px] rounded-b-full bg-accent"
      />
    ) : null;

  return (
    <nav
      aria-label="手机底部主导航"
      className={cn(
        "no-print mobile-bottom-nav lg:hidden fixed inset-x-0 bottom-0 z-35",
        "border-t border-line glass-surface shadow-[0_-4px_20px_rgba(15,23,42,0.06)]",
      )}
    >
      <div className="mx-auto flex max-w-xl items-stretch justify-around">
        {/* 1. 查选课 */}
        <button
          type="button"
          aria-current={
            !selectedRailOpen && !mobileMoreOpen && workspace === "search" ? "page" : undefined
          }
          onClick={() => {
            setSelectedRailOpen(false);
            setMobileMoreOpen(false);
            setWorkspace("search");
          }}
          className={cn(
            tabBase,
            !selectedRailOpen && !mobileMoreOpen && workspace === "search"
              ? "text-accent-text font-semibold"
              : "text-ink-tertiary hover:text-ink",
          )}
        >
          {activeIndicator(!selectedRailOpen && !mobileMoreOpen && workspace === "search")}
          <Search className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="truncate leading-tight">查选课</span>
        </button>

        {/* 2. 周课表 */}
        <button
          type="button"
          aria-current={
            !selectedRailOpen && !mobileMoreOpen && workspace === "timetable" ? "page" : undefined
          }
          onClick={() => {
            setSelectedRailOpen(false);
            setMobileMoreOpen(false);
            setWorkspace("timetable");
          }}
          className={cn(
            tabBase,
            !selectedRailOpen && !mobileMoreOpen && workspace === "timetable"
              ? "text-accent-text font-semibold"
              : "text-ink-tertiary hover:text-ink",
          )}
        >
          {activeIndicator(!selectedRailOpen && !mobileMoreOpen && workspace === "timetable")}
          <span className="relative inline-flex">
            <CalendarDays className="h-5 w-5 shrink-0" aria-hidden="true" />
            {conflictCount > 0 ? (
              <span
                aria-label={`${conflictCount} 处时间冲突`}
                className="absolute -right-1.5 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-danger px-0.5 text-[9px] font-bold text-white tabular-nums"
              >
                !
              </span>
            ) : timetableCount > 0 ? (
              <span className="absolute -right-2 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-accent px-1 text-[9px] font-bold text-ink-inverse tabular-nums">
                {timetableCount > 99 ? "99" : timetableCount}
              </span>
            ) : null}
          </span>
          <span className="truncate leading-tight">周课表</span>
        </button>

        {/* 3. 备选抽屉 */}
        <button
          type="button"
          aria-expanded={selectedRailOpen}
          aria-label={`打开备选清单，当前 ${selectedCount} 门课程`}
          onClick={() => setSelectedRailOpen(!selectedRailOpen)}
          className={cn(
            tabBase,
            selectedRailOpen
              ? "text-accent-text font-semibold"
              : conflictCount > 0
                ? "text-danger-text"
                : "text-ink-tertiary hover:text-ink",
          )}
        >
          {activeIndicator(selectedRailOpen)}
          <span className="relative inline-flex">
            <ShoppingBag className="h-5 w-5 shrink-0" aria-hidden="true" />
            {selectedCount > 0 && (
              <span
                className={cn(
                  "absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold tabular-nums",
                  conflictCount > 0
                    ? "bg-danger text-white"
                    : "bg-accent text-ink-inverse",
                )}
              >
                {selectedCount > 99 ? "99" : selectedCount}
              </span>
            )}
          </span>
          <span className="truncate leading-tight">备选</span>
        </button>

        {/* 4. 毕业进度 */}
        <button
          type="button"
          aria-current={
            !selectedRailOpen && !mobileMoreOpen && workspace === "graduation"
              ? "page"
              : undefined
          }
          onClick={() => {
            setSelectedRailOpen(false);
            setMobileMoreOpen(false);
            setWorkspace("graduation");
          }}
          className={cn(
            tabBase,
            !selectedRailOpen && !mobileMoreOpen && workspace === "graduation"
              ? "text-accent-text font-semibold"
              : "text-ink-tertiary hover:text-ink",
          )}
        >
          {activeIndicator(!selectedRailOpen && !mobileMoreOpen && workspace === "graduation")}
          <span className="relative inline-flex">
            <GraduationCap className="h-5 w-5 shrink-0" aria-hidden="true" />
            {typeof remainingGap === "number" && remainingGap > 0 && (
              <span className="absolute -right-3 -top-1 rounded-full bg-warning px-1 text-[9px] font-bold text-white tabular-nums leading-[14px]">
                {formatCredits(remainingGap)}
              </span>
            )}
          </span>
          <span className="truncate leading-tight">毕业</span>
        </button>

        {/* 5. 更多 */}
        <button
          type="button"
          aria-expanded={mobileMoreOpen}
          aria-label="打开更多工作区与设置"
          onClick={() => setMobileMoreOpen(!mobileMoreOpen)}
          className={cn(
            tabBase,
            isMoreActive ? "text-accent-text font-semibold" : "text-ink-tertiary hover:text-ink",
          )}
        >
          {activeIndicator(isMoreActive)}
          <span className="relative inline-flex">
            <MoreHorizontal className="h-5 w-5 shrink-0" aria-hidden="true" />
            {failedCount > 0 && (
              <span
                aria-label={`${failedCount} 门挂科待重修`}
                className="absolute -right-1.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-surface"
              />
            )}
          </span>
          <span className="truncate leading-tight">更多</span>
        </button>
      </div>
    </nav>
  );
}
