import { Fragment } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Info, Lightbulb } from "lucide-react";
import { Badge } from "@/components/common";
import { cn } from "@/utils/cn";
import type {
  ManualBadgeItem,
  ManualCallout,
  ManualFaqItem,
  ManualFeatureCard,
  ManualShortcutItem,
  ManualStepItem,
} from "./manualTypes";

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function HighlightText({ text, query }: { text: string; query: string }) {
  const tokens = query
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return <>{text}</>;

  const pattern = new RegExp(`(${tokens.map(escapeRegExp).join("|")})`, "gi");
  const parts = text.split(pattern);
  const lowerTokens = tokens.map((t) => t.toLowerCase());

  return (
    <>
      {parts.map((part, idx) =>
        lowerTokens.includes(part.toLowerCase()) ? (
          <mark
            key={idx}
            className="rounded bg-warning-soft px-0.5 text-ink font-medium ring-1 ring-warning-border/80"
          >
            {part}
          </mark>
        ) : (
          <Fragment key={idx}>{part}</Fragment>
        ),
      )}
    </>
  );
}

const CALLOUT_STYLE: Record<
  ManualCallout["tone"],
  { box: string; title: string; icon: typeof Info }
> = {
  info: {
    box: "border-info-border bg-info-soft/50 text-info-text",
    title: "text-info-text",
    icon: Info,
  },
  tip: {
    box: "border-accent-border bg-accent-soft/55 text-accent-text",
    title: "text-accent-text",
    icon: Lightbulb,
  },
  warning: {
    box: "border-warning-border bg-warning-soft/55 text-warning-text",
    title: "text-warning-text",
    icon: AlertTriangle,
  },
  success: {
    box: "border-success-border bg-success-soft/55 text-success-text",
    title: "text-success-text",
    icon: CheckCircle2,
  },
};

export function ManualStepsBlock({ steps, query }: { steps: ManualStepItem[]; query: string }) {
  return (
    <ol className="space-y-2.5">
      {steps.map((item) => (
        <li
          key={item.step}
          className="flex items-start gap-2.5 rounded-lg border border-line/80 bg-subtle/40 p-3"
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-ink-inverse font-mono text-xs font-bold">
            {item.step}
          </span>
          <div className="min-w-0 space-y-0.5">
            <div className="text-[13px] font-semibold text-ink">
              <HighlightText text={item.title} query={query} />
            </div>
            <p className="text-xs text-ink-secondary leading-relaxed">
              <HighlightText text={item.detail} query={query} />
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ManualCardsBlock({ cards, query }: { cards: ManualFeatureCard[]; query: string }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {cards.map((card) => (
        <div
          key={card.title}
          className="rounded-lg border border-line bg-subtle/35 p-3 space-y-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-xs font-semibold text-ink">
              <HighlightText text={card.title} query={query} />
            </span>
            {card.tag && (
              <Badge variant={card.tone || "neutral"} size="xs">
                <HighlightText text={card.tag} query={query} />
              </Badge>
            )}
          </div>
          <p className="text-xs text-ink-secondary leading-relaxed">
            <HighlightText text={card.description} query={query} />
          </p>
        </div>
      ))}
    </div>
  );
}

export function ManualBadgesBlock({ badges, query }: { badges: ManualBadgeItem[]; query: string }) {
  return (
    <div className="space-y-2">
      {badges.map((badge) => (
        <div
          key={badge.label}
          className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-lg border border-line/80 bg-subtle/35 px-3 py-2"
        >
          <Badge variant={badge.tone} size="sm" className="shrink-0 w-fit">
            <HighlightText text={badge.label} query={query} />
          </Badge>
          <p className="text-xs text-ink-secondary leading-relaxed">
            <HighlightText text={badge.meaning} query={query} />
          </p>
        </div>
      ))}
    </div>
  );
}

export function ManualShortcutsBlock({
  shortcuts,
  query,
}: {
  shortcuts: ManualShortcutItem[];
  query: string;
}) {
  return (
    <div className="divide-y divide-line rounded-lg border border-line overflow-hidden">
      {shortcuts.map((sc) => (
        <div
          key={sc.keys.join("+")}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-subtle/25 px-3 py-2.5 text-xs"
        >
          <div className="flex items-center gap-1 shrink-0">
            {sc.keys.map((k, idx) => (
              <Fragment key={`${k}-${idx}`}>
                {idx > 0 && <span className="text-ink-muted">+</span>}
                <kbd className="inline-flex min-w-[24px] items-center justify-center rounded-md border border-line-default bg-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-ink shadow-xs">
                  {k}
                </kbd>
              </Fragment>
            ))}
          </div>
          <div className="min-w-0 flex-1 sm:text-right space-y-0.5">
            <div className="font-medium text-ink">
              <HighlightText text={sc.action} query={query} />
            </div>
            <div className="text-[11px] text-ink-tertiary">
              <HighlightText text={sc.scope} query={query} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ManualFaqBlock({ faqs, query }: { faqs: ManualFaqItem[]; query: string }) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const isSearching = tokens.length > 0;

  return (
    <div className="space-y-2">
      {faqs.map((faq, idx) => {
        const faqMatched =
          isSearching &&
          tokens.every((t) => `${faq.question} ${faq.answer}`.toLowerCase().includes(t));
        return (
          <details
            key={faq.question}
            open={faqMatched || (!isSearching && idx === 0)}
            className="group rounded-lg border border-line bg-subtle/30 open:bg-surface transition-colors"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-xs sm:text-[13px] font-semibold text-ink select-none">
              <span>
                <HighlightText text={faq.question} query={query} />
              </span>
              <ChevronDown
                className="h-4 w-4 shrink-0 text-ink-tertiary transition-transform group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <p className="border-t border-line/70 px-3 py-2.5 text-xs text-ink-secondary leading-relaxed">
              <HighlightText text={faq.answer} query={query} />
            </p>
          </details>
        );
      })}
    </div>
  );
}

export function ManualCalloutBlock({ callout, query }: { callout: ManualCallout; query: string }) {
  const style = CALLOUT_STYLE[callout.tone];
  const Icon = style.icon;
  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed",
        style.box,
      )}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0 space-y-0.5">
        <div className={cn("font-semibold", style.title)}>
          <HighlightText text={callout.title} query={query} />
        </div>
        <p className="text-ink-secondary">
          <HighlightText text={callout.body} query={query} />
        </p>
      </div>
    </div>
  );
}
