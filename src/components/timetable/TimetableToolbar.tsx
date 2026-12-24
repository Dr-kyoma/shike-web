import { useRef } from "react";
import {
  CalendarArrowDown,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FileImage,
  Grid3X3,
  Layers,
  Plus,
  Printer,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge, Button, Card } from "@/components/common";
import type { TimetableMobileViewMode } from "@/store/types";
import { cn } from "@/utils/cn";
import { TOTAL_WEEKS } from "@/utils/constants";

export interface TimetableToolbarProps {
  viewMode: TimetableMobileViewMode;
  allWeeksMode: boolean;
  selectedWeek: number;
  distinctScheduledCount: number;
  conflictCount: number;
  onlineCount: number;
  previewCourseCount: number;
  showPlanOverlay: boolean;
  hasTimetableCourses: boolean;
  weekCounts: Record<string, number>;
  importing: boolean;
  exportingPng: boolean;
  onChangeViewMode: (mode: TimetableMobileViewMode) => void;
  onSelectAllWeeks: () => void;
  onSelectWeek: (week: number) => void;
  onTogglePlanOverlay: () => void;
  onAddAllSelected: () => void;
  onImportFile: (file: File) => void;
  onOpenIcsDialog: () => void;
  onExportPng: () => void;
  onPrint: () => void;
  onCopyWeek: () => void;
  onOpenManual: () => void;
  onOpenClearConfirm: () => void;
}

export function TimetableToolbar({
  viewMode,
  allWeeksMode,
  selectedWeek,
  distinctScheduledCount,
  conflictCount,
  onlineCount,
  previewCourseCount,
  showPlanOverlay,
  hasTimetableCourses,
  weekCounts,
  importing,
  exportingPng,
  onChangeViewMode,
  onSelectAllWeeks,
  onSelectWeek,
  onTogglePlanOverlay,
  onAddAllSelected,
  onImportFile,
  onOpenIcsDialog,
  onExportPng,
  onPrint,
  onCopyWeek,
  onOpenManual,
  onOpenClearConfirm,
}: TimetableToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <Card elevated padding="md" className="space-y-3 no-print">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Segmented View Toggle: 按日视图 vs 全周网格 */}
          <div
            role="group"
            aria-label="课表视图切换"
            className="inline-flex rounded-lg border border-line bg-subtle p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewMode === "day"}
              onClick={() => onChangeViewMode("day")}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                viewMode === "day"
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-secondary hover:text-ink",
              )}
            >
              <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
              按日视图
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "grid"}
              onClick={() => onChangeViewMode("grid")}
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                viewMode === "grid"
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-secondary hover:text-ink",
              )}
            >
              <Grid3X3 className="h-3.5 w-3.5" aria-hidden="true" />
              全周网格
            </button>
          </div>

          <Badge variant="neutral" size="sm">
            {allWeeksMode ? "全学期排课" : `第 ${selectedWeek} 周`}
            <strong className="text-ink ml-1">{distinctScheduledCount} 门</strong>
          </Badge>
          <Badge variant={conflictCount > 0 ? "danger" : "success"} size="sm">
            冲突 {conflictCount}
          </Badge>
          <Badge variant="info" size="sm" className="hidden sm:inline-flex">
            网课/无固定时间 {onlineCount}
          </Badge>
          <button
            type="button"
            aria-pressed={showPlanOverlay}
            onClick={onTogglePlanOverlay}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
              showPlanOverlay
                ? "border-accent-border bg-accent-soft text-accent-text"
                : "border-line bg-surface text-ink-secondary hover:bg-hover",
            )}
          >
            {showPlanOverlay ? (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            叠加备选预览
            {previewCourseCount > 0 && (
              <span className="font-mono text-[11px]">({previewCourseCount})</span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            variant="primary"
            size="xs"
            onClick={onAddAllSelected}
            leftIcon={<CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            备选全排入
          </Button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportFile(file);
              e.target.value = "";
            }}
            className="visually-hidden"
            aria-label="选择要导入的课表文件"
          />
          <Button
            variant="secondary"
            size="xs"
            loading={importing}
            onClick={() => fileInputRef.current?.click()}
            leftIcon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            导入课表
          </Button>

          <Button
            variant="secondary"
            size="xs"
            onClick={onOpenIcsDialog}
            leftIcon={<CalendarArrowDown className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            导出 .ics
          </Button>

          <Button
            variant="secondary"
            size="xs"
            loading={exportingPng}
            onClick={onExportPng}
            leftIcon={<FileImage className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            导出 PNG
          </Button>

          <Button
            variant="secondary"
            size="xs"
            className="hidden sm:inline-flex"
            onClick={onPrint}
            leftIcon={<Printer className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            打印
          </Button>

          <Button
            variant="ghost"
            size="xs"
            onClick={onCopyWeek}
            leftIcon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            复制
          </Button>

          <Button
            variant="outline"
            size="xs"
            onClick={onOpenManual}
            leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            手动录入
          </Button>

          {hasTimetableCourses && (
            <Button
              variant="danger-soft"
              size="xs"
              onClick={onOpenClearConfirm}
              leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              清空
            </Button>
          )}
        </div>
      </div>

      {/* Week Selector Pill Strip */}
      <div className="flex items-center gap-1.5 pt-2 border-t border-line">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="上一周"
          disabled={allWeeksMode || selectedWeek <= 1}
          onClick={() => onSelectWeek(selectedWeek - 1)}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>

        <div
          role="region"
          tabIndex={0}
          aria-label="周次切换"
          className="chip-scroller flex-1 gap-1 py-0.5"
        >
          <button
            type="button"
            aria-pressed={allWeeksMode}
            onClick={onSelectAllWeeks}
            className={cn(
              "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 sm:py-1 text-[11px] font-medium transition-colors whitespace-nowrap",
              allWeeksMode
                ? "border-accent bg-accent text-ink-inverse shadow-xs"
                : "border-line bg-surface text-ink-secondary hover:bg-hover hover:text-ink",
            )}
          >
            <Layers className="h-3 w-3" aria-hidden="true" />
            全学期
          </button>

          {Array.from({ length: TOTAL_WEEKS }, (_, i) => i + 1).map((week) => {
            const active = !allWeeksMode && selectedWeek === week;
            const count = weekCounts[String(week)] || 0;
            return (
              <button
                key={week}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectWeek(week)}
                title={`第 ${week} 周（${count} 节次）`}
                className={cn(
                  "relative min-w-[38px] sm:min-w-[34px] inline-flex flex-col items-center justify-center rounded-lg border px-1.5 py-1.5 sm:py-1 text-[11px] font-mono tabular-nums transition-colors",
                  active
                    ? "border-accent bg-accent text-ink-inverse font-semibold shadow-xs"
                    : "border-line bg-surface text-ink-secondary hover:bg-hover hover:text-ink",
                )}
              >
                <span>W{week}</span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 h-1 w-1 rounded-full",
                    count > 0 ? (active ? "bg-ink-inverse" : "bg-accent") : "bg-transparent",
                  )}
                />
              </button>
            );
          })}
        </div>

        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="下一周"
          disabled={allWeeksMode || selectedWeek >= TOTAL_WEEKS}
          onClick={() => onSelectWeek(selectedWeek + 1)}
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </Card>
  );
}
