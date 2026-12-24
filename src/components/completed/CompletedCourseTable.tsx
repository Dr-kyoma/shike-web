import { useId } from "react";
import { AlertTriangle, Pencil, RotateCcw, Trash2 } from "lucide-react";
import type { CompletedCourseRecord } from "@/api/types";
import { Badge, Button } from "@/components/common";
import { cn } from "@/utils/cn";
import {
  CompletedCourseMobileList,
  CompletedCreditCell,
  CompletedStatusBadge,
} from "./CompletedCourseMobileList";

export interface CompletedCourseTableProps {
  rows: CompletedCourseRecord[];
  togglingId: number | null;
  onToggleFailed: (row: CompletedCourseRecord) => void;
  onEdit: (row: CompletedCourseRecord) => void;
  onRequestDelete: (row: CompletedCourseRecord) => void;
  onOpenDetail: (row: CompletedCourseRecord) => void;
}

export function CompletedCourseTable({
  rows,
  togglingId,
  onToggleFailed,
  onEdit,
  onRequestDelete,
  onOpenDetail,
}: CompletedCourseTableProps) {
  const captionId = useId();

  return (
    <>
      <div
        tabIndex={0}
        role="region"
        aria-labelledby={captionId}
        className="hidden md:block relative overflow-x-auto rounded-xl border border-line bg-surface shadow-[var(--shadow-xs)] custom-scroll focus-visible:outline-2 focus-visible:outline-accent"
      >
        <table className="w-full min-w-[720px] table-fixed border-separate border-spacing-0 text-left text-[13px]">
          <caption id={captionId} className="visually-hidden">
            已修课程成绩记录表，支持一键切换挂科状态、编辑或删除记录
          </caption>
          <thead className="sticky top-0 z-10 bg-subtle">
            <tr>
              <th scope="col" className="min-w-[170px] border-b border-line px-3 py-2.5 text-xs font-semibold text-ink-secondary">
                课程名称 / 代码
              </th>
              <th scope="col" className="w-[108px] border-b border-line px-2 py-2.5 text-xs font-semibold text-ink-secondary">
                所属学期
              </th>
              <th scope="col" className="w-[92px] border-b border-line px-2 py-2.5 text-xs font-semibold text-ink-secondary">
                毕业板块
              </th>
              <th scope="col" className="w-[68px] border-b border-line px-1.5 py-2.5 text-xs font-semibold text-ink-secondary whitespace-nowrap">
                原/实得
              </th>
              <th scope="col" className="w-[48px] border-b border-line px-1.5 py-2.5 text-xs font-semibold text-ink-secondary whitespace-nowrap">
                成绩
              </th>
              <th scope="col" className="w-[86px] border-b border-line px-1.5 py-2.5 text-xs font-semibold text-ink-secondary">
                状态
              </th>
              <th scope="col" className="w-[148px] border-b border-line px-1.5 py-2.5 text-right text-xs font-semibold text-ink-secondary">
                操作
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row) => {
              const isFailed = row.is_failed || row.status === "failed";
              const isToggling = togglingId === row.id;
              const categoryLabel =
                row.category_norm || (row.is_required === 1 ? "必修" : row.category_raw || "未归类");

              return (
                <tr
                  key={row.id}
                  className={cn(
                    "group transition-colors duration-100",
                    isFailed
                      ? "bg-danger-soft/20 hover:bg-danger-soft/35"
                      : row.status === "pending"
                        ? "bg-warning-soft/10 hover:bg-warning-soft/20"
                        : "hover:bg-hover/65",
                  )}
                >
                  <td className="px-3 py-2.5 align-middle">
                    <div className="min-w-0 space-y-1">
                      {row.course_code ? (
                        <button
                          type="button"
                          onClick={() => onOpenDetail(row)}
                          title={row.course_name}
                          className="block max-w-full truncate text-left font-medium text-ink hover:text-accent-text transition-colors"
                        >
                          {row.course_name}
                        </button>
                      ) : (
                        <div className="truncate font-medium text-ink" title={row.course_name}>
                          {row.course_name}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="font-mono text-[11px] text-ink-tertiary tabular-nums">
                          {row.course_code || "无代码"}
                        </span>
                        <Badge
                          variant={row.is_required === 1 ? "warning" : "neutral"}
                          size="xs"
                          className="px-1.5 py-0 text-[10px]"
                        >
                          {row.is_required === 1 ? "必修" : "选修"}
                        </Badge>
                        {row.is_manual && (
                          <Badge variant="accent" size="xs" className="px-1.5 py-0 text-[10px]">
                            补录
                          </Badge>
                        )}
                        {row.has_manual_override && !row.is_manual && (
                          <Badge variant="info" size="xs" className="px-1.5 py-0 text-[10px]">
                            手动调整
                          </Badge>
                        )}
                      </div>
                    </div>
                  </td>

                  <td className="px-2 py-2.5 align-middle text-xs text-ink-secondary">
                    <span className="block truncate tabular-nums" title={row.term}>
                      {row.term || "—"}
                    </span>
                  </td>

                  <td className="px-2 py-2.5 align-middle">
                    <Badge
                      variant="neutral"
                      size="xs"
                      className="max-w-full truncate"
                      title={row.category_raw || categoryLabel}
                    >
                      {categoryLabel}
                    </Badge>
                  </td>

                  <td className="px-1.5 py-2.5 align-middle">
                    <CompletedCreditCell row={row} />
                  </td>

                  <td className="px-1.5 py-2.5 align-middle font-mono text-xs tabular-nums">
                    <span
                      className={cn(
                        "font-semibold",
                        isFailed
                          ? "text-danger-text"
                          : row.status === "pending"
                            ? "text-ink-muted"
                            : "text-ink",
                      )}
                    >
                      {row.score || "—"}
                    </span>
                  </td>

                  <td className="px-1.5 py-2.5 align-middle">
                    <CompletedStatusBadge row={row} />
                  </td>

                  <td className="px-1.5 py-2.5 align-middle text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-0.5">
                      <Button
                        variant={isFailed ? "secondary" : "danger-soft"}
                        size="xs"
                        loading={isToggling}
                        onClick={() => onToggleFailed(row)}
                        leftIcon={
                          isFailed ? (
                            <RotateCcw className="h-3 w-3 text-success-text" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          )
                        }
                        className="px-1.5"
                      >
                        {isFailed ? "取消挂科" : "标为挂科"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`编辑 ${row.course_name}`}
                        title="编辑记录"
                        onClick={() => onEdit(row)}
                        className="min-w-6.5 min-h-6.5"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`删除 ${row.course_name}`}
                        title="删除记录"
                        onClick={() => onRequestDelete(row)}
                        className="min-w-6.5 min-h-6.5 text-ink-tertiary hover:text-danger-text hover:bg-danger-soft/50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <CompletedCourseMobileList
        rows={rows}
        togglingId={togglingId}
        onToggleFailed={onToggleFailed}
        onEdit={onEdit}
        onRequestDelete={onRequestDelete}
        onOpenDetail={onOpenDetail}
      />
    </>
  );
}
