import { AlertTriangle, CheckCircle2, Clock, Globe, HelpCircle } from "lucide-react";
import type { RowConflictInfo } from "@/api/types";
import { Badge, Tooltip } from "@/components/common";
import { cn } from "@/utils/cn";

export interface ConflictBadgeProps {
  conflict: RowConflictInfo | null | undefined;
  hasSelectionContext?: boolean;
  compact?: boolean;
  className?: string;
}

export function ConflictBadge({
  conflict,
  hasSelectionContext = false,
  compact = false,
  className,
}: ConflictBadgeProps) {
  if (!conflict) {
    if (!hasSelectionContext) {
      return (
        <Badge variant="outline" size="xs" className={cn("text-ink-muted", className)}>
          未选课对照
        </Badge>
      );
    }
    return (
      <Badge variant="neutral" size="xs" className={className}>
        待检测
      </Badge>
    );
  }

  if (conflict.status === "conflict" || conflict.has_conflict) {
    const conflictNames = conflict.conflict_with?.length
      ? conflict.conflict_with.join("、")
      : "已选课程";
    const tooltipText = [
      `冲突课程：${conflictNames}`,
      conflict.conflict_time ? `冲突时间：${conflict.conflict_time}` : null,
      conflict.message && !conflict.message.includes(conflictNames) ? conflict.message : null,
    ]
      .filter(Boolean)
      .join("\n");

    return (
      <Tooltip content={tooltipText} side="top">
        <Badge
          variant="danger"
          size="xs"
          icon={<AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />}
          className={cn("cursor-help", className)}
        >
          {compact ? "冲突" : "时间冲突"}
        </Badge>
      </Tooltip>
    );
  }

  if (conflict.status === "already_selected") {
    return (
      <Badge
        variant="accent"
        size="xs"
        icon={<CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />}
        className={className}
      >
        已在方案
      </Badge>
    );
  }

  if (conflict.status === "online") {
    return (
      <Tooltip content="线上网课不占用线下固定节次，无时间冲突" side="top">
        <Badge
          variant="info"
          size="xs"
          icon={<Globe className="h-3 w-3 shrink-0" aria-hidden="true" />}
          className={cn("cursor-help", className)}
        >
          网课免排
        </Badge>
      </Tooltip>
    );
  }

  if (conflict.status === "unknown_time") {
    return (
      <Tooltip content={conflict.message || "缺少完整周次或节次信息，无法判定冲突"} side="top">
        <Badge
          variant="warning"
          size="xs"
          icon={<HelpCircle className="h-3 w-3 shrink-0" aria-hidden="true" />}
          className={cn("cursor-help", className)}
        >
          {compact ? "时间未知" : "无明确时间"}
        </Badge>
      </Tooltip>
    );
  }

  return (
    <Tooltip content="与当前已选方案无时间重叠" side="top">
      <Badge
        variant="success"
        size="xs"
        icon={<Clock className="h-3 w-3 shrink-0" aria-hidden="true" />}
        className={cn("cursor-help", className)}
      >
        无冲突
      </Badge>
    </Tooltip>
  );
}
