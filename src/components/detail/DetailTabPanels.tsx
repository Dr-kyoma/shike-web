import { AlertTriangle, BookOpen, CheckCircle2, Clock, GraduationCap, History, MapPin, Pin, Sparkles, User } from "lucide-react";
import type {
  CommittedCourseItem,
  ConflictStatusItem,
  CourseDetailData,
  CourseDetailOffering,
} from "@/api/types";
import { Badge, EmptyState } from "@/components/common";
import { formatCredits } from "@/utils/course";
import { OfferingCard } from "./OfferingCard";

function CommittedRecordsSection({ records }: { records: CommittedCourseItem[] }) {
  if (records.length === 0) return null;

  return (
    <section
      aria-label="跨学期正式选定在修记录"
      className="rounded-xl border border-info-border/70 bg-info-soft/30 p-3.5 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-info-text">
          <Pin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          已正式选定·在修记录（{records.length}）
        </span>
        <span className="text-[11px] text-ink-tertiary">跨学期锁定毕业进度 · 结课后可归档转入已修</span>
      </div>

      <div className="space-y-2">
        {records.map((item) => (
          <div
            key={`${item.term}-${item.course_key}-${item.id}`}
            className="rounded-lg border border-info-border/50 bg-surface px-3 py-2 space-y-1 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <Badge variant="info" size="xs">
                  {item.term || "未注明学期"}
                </Badge>
                <span className="font-medium text-ink truncate">{item.course_name}</span>
              </div>
              <Badge variant="info" size="xs" className="shrink-0 font-mono">
                {formatCredits(item.credits)} 学分
              </Badge>
            </div>
            {(item.teacher || item.time_raw || item.location) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-tertiary">
                {item.teacher && (
                  <span className="inline-flex items-center gap-1">
                    <User className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {item.teacher}
                  </span>
                )}
                {item.time_raw && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {item.time_raw}
                  </span>
                )}
                {item.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {item.location}
                  </span>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export type DetailTabId = "current" | "curriculum" | "completed" | "history";

export interface DetailTabPanelsProps {
  activeTab: DetailTabId;
  detail: CourseDetailData;
  currentOfferings: CourseDetailOffering[];
  selectedKeys: Set<string>;
  timetableKeys: Set<string>;
  offeringConflicts: Record<string, ConflictStatusItem>;
  hasSelectionContext: boolean;
  onToggleOfferingSelected: (o: CourseDetailOffering) => void;
  onToggleOfferingTimetable: (o: CourseDetailOffering) => void;
}

export function DetailTabPanels({
  activeTab,
  detail,
  currentOfferings,
  selectedKeys,
  timetableKeys,
  offeringConflicts,
  hasSelectionContext,
  onToggleOfferingSelected,
  onToggleOfferingTimetable,
}: DetailTabPanelsProps) {
  const committedCourses = detail.committed_courses ?? [];
  const curriculumCategoryNorm =
    detail.summary?.is_in_curriculum === 1 ? (detail.summary.category_norm || "").trim() : "";

  if (activeTab === "current") {
    return (
      <div role="tabpanel" aria-labelledby="detail-tab-current" className="space-y-3">
        <CommittedRecordsSection records={committedCourses} />
        {currentOfferings.length === 0 ? (
          <EmptyState
            compact
            icon={<Sparkles className="h-4 w-4" />}
            title="本学期暂无开课班次"
            description="可切换至「全部历史开课」查看往期开课情况，或核对顶部当前学期设置。"
          />
        ) : (
          currentOfferings.map((offering) => (
            <OfferingCard
              key={offering.key}
              offering={offering}
              curriculumCategoryNorm={curriculumCategoryNorm}
              isSelected={selectedKeys.has(offering.key)}
              isInTimetable={timetableKeys.has(offering.key)}
              conflict={offeringConflicts[offering.key] || null}
              hasSelectionContext={hasSelectionContext}
              onToggleSelected={onToggleOfferingSelected}
              onToggleTimetable={onToggleOfferingTimetable}
            />
          ))
        )}
      </div>
    );
  }

  if (activeTab === "curriculum") {
    return (
      <div role="tabpanel" aria-labelledby="detail-tab-curriculum" className="space-y-3">
        {detail.curriculum_plan.length === 0 ? (
          <EmptyState
            compact
            icon={<BookOpen className="h-4 w-4" />}
            title="未出现在专业培养方案中"
            description="该课程可能属于通识选修或跨专业课程。"
          />
        ) : (
          detail.curriculum_plan.map((item, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-line bg-surface p-3.5 grid grid-cols-2 gap-3 text-xs"
            >
              <div>
                <span className="text-ink-tertiary block">建议修读学期</span>
                <strong className="text-ink">{item.term || "未注明"}</strong>
              </div>
              <div>
                <span className="text-ink-tertiary block">方案学分</span>
                <strong className="text-accent-text font-mono tabular-nums">
                  {formatCredits(item.credits)} 分
                </strong>
              </div>
              <div className="col-span-2">
                <span className="text-ink-tertiary block">原始课程类别</span>
                <span className="text-ink">{item.category_raw || "未注明"}</span>
              </div>
              <div>
                <span className="text-ink-tertiary block">课程属性 / 地位</span>
                <span className="text-ink">
                  {item.course_status || (item.is_required === 1 ? "必修" : "选修")}
                </span>
              </div>
              <div>
                <span className="text-ink-tertiary block">考核与学时</span>
                <span className="text-ink">
                  {[
                    item.exam_type,
                    item.hours_total ? `总${item.hours_total}学时` : "",
                    item.hours_weekly ? `周${item.hours_weekly}学时` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    );
  }

  if (activeTab === "completed") {
    return (
      <div role="tabpanel" aria-labelledby="detail-tab-completed" className="space-y-3">
        <CommittedRecordsSection records={committedCourses} />
        {detail.completed_courses.length === 0 ? (
          <EmptyState
            compact
            icon={<GraduationCap className="h-4 w-4" />}
            title="暂无已修成绩记录"
            description={
              committedCourses.length > 0
                ? "该课程当前正处于正式选定·在修状态，结课归档后将在此显示成绩记录。"
                : "你尚未修读过该课程。"
            }
          />
        ) : (
          detail.completed_courses.map((item, idx) => {
            const isFailed = item.is_failed || item.status === "failed";
            const isPending = !isFailed && item.status === "pending";
            return (
              <div
                key={item.id ?? idx}
                className={
                  isFailed
                    ? "rounded-xl border border-danger-border bg-danger-soft/35 p-3.5 flex items-center justify-between gap-3"
                    : isPending
                      ? "rounded-xl border border-warning-border bg-warning-soft/30 p-3.5 flex items-center justify-between gap-3"
                      : "rounded-xl border border-success-border bg-success-soft/35 p-3.5 flex items-center justify-between gap-3"
                }
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isFailed ? (
                      <Badge
                        variant="danger"
                        size="xs"
                        icon={<AlertTriangle className="h-3 w-3" aria-hidden="true" />}
                      >
                        挂科 · 0 分
                      </Badge>
                    ) : isPending ? (
                      <Badge
                        variant="warning"
                        size="xs"
                        icon={<Clock className="h-3 w-3" aria-hidden="true" />}
                      >
                        待出分
                      </Badge>
                    ) : (
                      <Badge
                        variant="success"
                        size="xs"
                        icon={<CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                      >
                        已修通过
                      </Badge>
                    )}
                    {item.has_manual_override && (
                      <Badge variant="info" size="xs">手动调整</Badge>
                    )}
                    <span className="text-xs text-ink-secondary">{item.term || "未知学期"}</span>
                  </div>
                  <p className="text-sm font-semibold text-ink truncate">{item.course_name}</p>
                  <p className="text-xs text-ink-tertiary">{item.category_raw || "未注明原始类别"}</p>
                </div>
                <div className="text-right shrink-0 space-y-0.5">
                  <div
                    className={
                      isFailed
                        ? "text-base font-bold font-mono tabular-nums text-danger-text"
                        : isPending
                          ? "text-sm font-semibold font-mono tabular-nums text-warning-text"
                          : "text-base font-bold font-mono tabular-nums text-success-text"
                    }
                  >
                    {isFailed ? item.score || "不及格" : isPending ? "待出分" : item.score || "通过"}
                  </div>
                  {isFailed ? (
                    <div className="text-xs tabular-nums flex items-center justify-end gap-1.5">
                      {item.credits !== null && (
                        <span className="font-mono text-ink-muted line-through">
                          原 {formatCredits(item.credits)}
                        </span>
                      )}
                      <span className="font-semibold text-danger-text">实得 0 学分</span>
                    </div>
                  ) : (
                    <div className="text-xs text-ink-secondary tabular-nums">
                      实得 {formatCredits(item.effective_credits ?? item.earned_credits ?? item.credits)} 学分
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    );
  }

  return (
    <div role="tabpanel" aria-labelledby="detail-tab-history" className="space-y-3">
      {detail.offerings.length === 0 ? (
        <EmptyState compact icon={<History className="h-4 w-4" />} title="暂无开课班次历史记录" />
      ) : (
        detail.offerings.map((offering) => (
          <OfferingCard
            key={offering.key}
            offering={offering}
            curriculumCategoryNorm={curriculumCategoryNorm}
            isSelected={selectedKeys.has(offering.key)}
            isInTimetable={timetableKeys.has(offering.key)}
            conflict={offeringConflicts[offering.key] || null}
            hasSelectionContext={hasSelectionContext}
            onToggleSelected={onToggleOfferingSelected}
            onToggleTimetable={onToggleOfferingTimetable}
          />
        ))
      )}

      {detail.import_issues.length > 0 && (
        <div className="rounded-xl border border-warning-border bg-warning-soft/30 p-3 space-y-1.5">
          <div className="text-xs font-semibold text-warning-text">
            数据导入提示 ({detail.import_issues.length})
          </div>
          {detail.import_issues.map((issue, idx) => (
            <p key={idx} className="text-xs text-ink-secondary">
              · [{issue.issue_type}] {issue.message}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
