import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/utils/cn";
import { formatCredits } from "@/utils/course";

export interface CartAlertItem {
  type: "conflict" | "warn";
  text: string;
}

export interface CreditBudgetBarProps {
  totalCredits: number;
  creditLimit: number;
  selectedCount: number;
  inTimetableCount: number;
  committedCount: number;
  committedCredits: number;
  alerts: CartAlertItem[];
  onChangeLimit: (limit: number) => void;
}

export function CreditBudgetBar({
  totalCredits,
  creditLimit,
  selectedCount,
  inTimetableCount,
  committedCount,
  committedCredits,
  alerts,
  onChangeLimit,
}: CreditBudgetBarProps) {
  const [limitDraft, setLimitDraft] = useState<string | null>(null);
  const [alertsExpanded, setAlertsExpanded] = useState(false);

  const exceededCredits = Math.max(0, Math.round((totalCredits - creditLimit) * 100) / 100);
  const remainingCredits = Math.max(0, Math.round((creditLimit - totalCredits) * 100) / 100);
  const progressPct = creditLimit > 0 ? Math.min(100, (totalCredits / creditLimit) * 100) : 0;

  const progressBarTone =
    exceededCredits > 0 ? "bg-danger" : progressPct >= 85 ? "bg-warning" : "bg-accent";

  return (
    <div className="rounded-xl border border-line bg-surface p-3 space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <span className="text-lg font-bold tracking-tight text-ink tabular-nums">
            {formatCredits(totalCredits)}
          </span>
          <span className="text-xs text-ink-tertiary ml-1 tabular-nums">
            / {formatCredits(creditLimit)} 学分
          </span>
        </div>
        <label className="inline-flex items-center gap-1 text-[11px] text-ink-tertiary">
          <span>上限</span>
          <input
            type="number"
            min={1}
            max={60}
            step={0.5}
            value={limitDraft !== null ? limitDraft : String(creditLimit)}
            onChange={(e) => setLimitDraft(e.target.value)}
            onBlur={() => {
              if (limitDraft !== null) {
                const val = Number.parseFloat(limitDraft);
                if (Number.isFinite(val) && val > 0) onChangeLimit(val);
                setLimitDraft(null);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                (e.currentTarget as HTMLInputElement).blur();
              }
            }}
            aria-label="学分上限"
            className="w-12 rounded-md border border-line-default bg-subtle/60 px-1.5 py-0.5 text-center text-xs font-mono text-ink tabular-nums"
          />
        </label>
      </div>

      <div
        className="h-2 w-full overflow-hidden rounded-full bg-subtle"
        role="progressbar"
        aria-label="学分预算进度"
        aria-valuenow={Math.round(totalCredits * 10) / 10}
        aria-valuemin={0}
        aria-valuemax={creditLimit}
      >
        <div
          className={cn("h-full rounded-full transition-all duration-300 ease-out", progressBarTone)}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-tertiary tabular-nums">
        <span className="truncate">
          共 <strong className="text-ink">{selectedCount}</strong> 门 · 选定{" "}
          <strong className={committedCount > 0 ? "text-success-text" : "text-ink"}>
            {committedCount}
          </strong>
          {committedCount > 0 && (
            <span className="text-success-text/80"> ({formatCredits(committedCredits)}分)</span>
          )}{" "}
          · 课表 <strong className="text-ink">{inTimetableCount}</strong>
        </span>
        {exceededCredits > 0 ? (
          <span className="font-semibold text-danger-text shrink-0">
            超 {formatCredits(exceededCredits)} 分
          </span>
        ) : (
          <span className="shrink-0">余 {formatCredits(remainingCredits)} 分</span>
        )}
      </div>

      {alerts.length > 0 && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setAlertsExpanded((v) => !v)}
            aria-expanded={alertsExpanded}
            className={cn(
              "w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
              alerts.some((a) => a.type === "conflict")
                ? "bg-danger-soft text-danger-text border border-danger-border"
                : "bg-warning-soft text-warning-text border border-warning-border",
            )}
          >
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{alerts.length} 条选课提醒</span>
            </span>
            <span className="text-[11px] opacity-80">{alertsExpanded ? "收起" : "展开"}</span>
          </button>
          {alertsExpanded && (
            <ul className="mt-1.5 max-h-36 overflow-y-auto custom-scroll space-y-1 rounded-lg border border-line bg-subtle/50 p-2 text-[11px] text-ink-secondary">
              {alerts.map((a, idx) => (
                <li
                  key={idx}
                  className={cn(
                    "leading-snug",
                    a.type === "conflict" ? "text-danger-text font-medium" : "text-warning-text",
                  )}
                >
                  • {a.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
