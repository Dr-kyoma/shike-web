import { useRef } from "react";
import {
  CalendarPlus,
  ClipboardCopy,
  Download,
  FileSpreadsheet,
  Trash2,
  Upload,
} from "lucide-react";
import { Button, Tooltip } from "@/components/common";

export interface CartFooterActionsProps {
  hasCourses: boolean;
  onSyncTimetable: () => void;
  onCopySummary: () => void;
  onExportCsv: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File | undefined) => void;
  onRequestClear: () => void;
}

export function CartFooterActions({
  hasCourses,
  onSyncTimetable,
  onCopySummary,
  onExportCsv,
  onExportBackup,
  onImportBackup,
  onRequestClear,
}: CartFooterActionsProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="px-3 py-2.5 border-t border-line bg-surface/80 space-y-2 shrink-0">
      <Button
        variant="primary"
        size="sm"
        className="w-full"
        disabled={!hasCourses}
        leftIcon={<CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />}
        onClick={onSyncTimetable}
      >
        全部同步排入周课表
      </Button>

      <div className="grid grid-cols-5 gap-1">
        <Tooltip content="复制清单摘要" side="top" wrapperClassName="block w-full">
          <Button
            variant="ghost"
            size="xs"
            className="w-full px-1"
            onClick={onCopySummary}
            aria-label="复制备选清单摘要"
          >
            <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip content="导出 CSV 表格" side="top" wrapperClassName="block w-full">
          <Button
            variant="ghost"
            size="xs"
            className="w-full px-1"
            onClick={onExportCsv}
            aria-label="导出备选课程 CSV"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip content="导出方案备份 JSON" side="top" wrapperClassName="block w-full">
          <Button
            variant="ghost"
            size="xs"
            className="w-full px-1"
            onClick={onExportBackup}
            aria-label="导出 JSON 备份"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip content="导入备份 JSON (兼容 v1/v2)" side="top" wrapperClassName="block w-full">
          <Button
            variant="ghost"
            size="xs"
            className="w-full px-1"
            onClick={() => fileInputRef.current?.click()}
            aria-label="导入 JSON 备份"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </Tooltip>
        <Tooltip content="清空当前方案" side="top" wrapperClassName="block w-full">
          <Button
            variant="ghost"
            size="xs"
            className="w-full px-1 text-danger-text hover:bg-danger-soft"
            disabled={!hasCourses}
            onClick={onRequestClear}
            aria-label="清空当前方案备选课"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </Tooltip>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="visually-hidden"
        aria-label="选择备选课程备份 JSON 文件"
        onChange={(e) => {
          onImportBackup(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
