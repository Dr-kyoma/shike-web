import { useEffect, useId, useState } from "react";
import { BookOpen, CheckCircle2, Clock, ExternalLink, ShieldCheck } from "lucide-react";
import { STORAGE_KEYS } from "@/utils/constants";
import { safeLinkHref } from "@/utils/course";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

const MANDATORY_READ_SECONDS = 10;

export interface NoticeParagraphLink {
  text?: string;
  link?: {
    label?: string;
    href?: string;
  };
  suffix?: string;
}

export interface NoticeSection {
  title?: string;
  class_name?: string;
  paragraphs?: Array<string | NoticeParagraphLink>;
  items?: string[];
  after_items?: string[];
}

export interface NoticeConfig {
  title?: string;
  subtitle?: string;
  sections?: NoticeSection[];
}

const FALLBACK_NOTICE: NoticeConfig = {
  title: "使用须知与免责声明",
  subtitle: "拾课 Web 为纯浏览器本地运行工具，所有个人成绩与选课方案均仅保存在当前设备本地。",
  sections: [
    {
      title: "一、工具性质与数据核对",
      paragraphs: [
        "本工具仅作为个人选课规划、毕业学分核对与课表排课的本地辅助参考，不代表学校教务系统，不具备官方效力。",
        "所有课程开课信息、学分归属、时间冲突及毕业审核要求，均请以学校官方教务系统与学院最新通知为准。",
      ],
    },
    {
      title: "二、数据本地存储与公开透明说明",
      class_name: "privacy-note",
      paragraphs: [
        "本手机/网页版为 100% 纯静态前端应用（无后端服务器、无云端数据库）；你导入的个人成绩单、培养方案、毕业学分要求、正式选定与选课方案全部在你的手机或电脑浏览器本地解析并保存（IndexedDB / localStorage），不会向任何服务器上传任何个人数据，不同设备与不同用户间数据完全隔离。",
        {
          text: "源码与预置公共数据完全公开可查：本项目全部代码、预置全校公共课表及零隐私审计脚本均托管在 GitHub 公开仓库 ",
          link: {
            label: "https://github.com/Dr-kyoma/shike-web",
            href: "https://github.com/Dr-kyoma/shike-web",
          },
          suffix: "，欢迎随时公开核查。",
        },
        "温馨提示：清理浏览器站点数据或更换设备会清空本地数据，建议在「数据管理」中随时导出全量个人快照 (.json) 留存备份。",
      ],
    },
  ],
};

export interface NoticeDialogProps {
  open: boolean;
  mandatory?: boolean;
  onClose: () => void;
  fetchNotice?: () => Promise<NoticeConfig | null>;
}

export function NoticeDialog({
  open,
  mandatory = false,
  onClose,
  fetchNotice,
}: NoticeDialogProps) {
  const [notice, setNotice] = useState<NoticeConfig>(FALLBACK_NOTICE);
  const [loaded, setLoaded] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    open && mandatory ? MANDATORY_READ_SECONDS : 0,
  );
  const [dontShowAgain, setDontShowAgain] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.HIDE_NOTICE) === "1";
    } catch {
      return false;
    }
  });
  const checkboxId = useId();

  useEffect(() => {
    if (!open || !mandatory) {
      setSecondsLeft(0);
      return;
    }
    setSecondsLeft(MANDATORY_READ_SECONDS);
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, mandatory]);

  useEffect(() => {
    if (!open) return;
    try {
      setDontShowAgain(localStorage.getItem(STORAGE_KEYS.HIDE_NOTICE) === "1");
    } catch {
      setDontShowAgain(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open || loaded) return;
    let active = true;
    const load = async () => {
      try {
        if (fetchNotice) {
          const data = await fetchNotice();
          if (active && data && (data.title || data.sections?.length)) {
            setNotice(data);
            setLoaded(true);
            return;
          }
        }
      } catch {
        // Fallback to static relative ./notice.json
      }
      try {
        const res = await fetch("./notice.json");
        if (res.ok) {
          const data = (await res.json()) as NoticeConfig;
          if (active && (data.title || data.sections?.length)) {
            setNotice(data);
            setLoaded(true);
            return;
          }
        }
      } catch {
        // Keep embedded fallback
      }
      if (active) setLoaded(true);
    };
    void load();
    return () => {
      active = false;
    };
  }, [open, loaded, fetchNotice]);

  const isCountdownLocked = Boolean(mandatory && secondsLeft > 0);
  const progressPercent = mandatory
    ? Math.min(100, Math.max(0, ((MANDATORY_READ_SECONDS - secondsLeft) / MANDATORY_READ_SECONDS) * 100))
    : 100;

  const handleClose = () => {
    if (isCountdownLocked) return;
    try {
      if (dontShowAgain) {
        localStorage.setItem(STORAGE_KEYS.HIDE_NOTICE, "1");
      } else {
        localStorage.removeItem(STORAGE_KEYS.HIDE_NOTICE);
      }
    } catch {
      // ignore storage errors
    }
    onClose();
  };

  const confirmLabel = mandatory
    ? secondsLeft > 0
      ? `请先仔细阅读（${secondsLeft} 秒后可同意）`
      : "我已阅读并同意，进入使用"
    : "我已阅读并知晓";

  return (
    <Dialog
      open={open}
      onClose={mandatory ? () => {} : handleClose}
      dismissible={!mandatory}
      title={notice.title || "使用须知与隐私说明"}
      subtitle={notice.subtitle || "请在使用前仔细阅读相关说明。"}
      size="lg"
      footer={
        <>
          <div className="flex flex-col gap-1 min-w-0">
            <label
              htmlFor={checkboxId}
              className="inline-flex items-center gap-2 text-xs text-ink-secondary select-none cursor-pointer min-h-[36px]"
            >
              <input
                id={checkboxId}
                type="checkbox"
                checked={dontShowAgain}
                onChange={(e) => setDontShowAgain(e.target.checked)}
                className="h-4 w-4 rounded border-line-default accent-accent"
              />
              <span>下次打开不再自动弹出</span>
            </label>
            {mandatory && (
              <p className="text-[11px] text-ink-tertiary leading-snug">
                {secondsLeft > 0
                  ? "需完整阅读满 10 秒后方可同意进入"
                  : "已满阅读时长，点击右侧按钮确认并进入工作台"}
              </p>
            )}
          </div>
          <Button
            variant="primary"
            size="sm"
            disabled={isCountdownLocked}
            onClick={handleClose}
            autoFocus={!mandatory}
            className="w-full sm:w-auto tabular-nums mobile-touch-btn"
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-[13px] leading-relaxed text-ink-secondary">
        {mandatory && (
          <div
            className={
              secondsLeft > 0
                ? "rounded-xl border border-warning-border bg-warning-soft/55 px-3.5 py-2.5 space-y-2"
                : "rounded-xl border border-success-border bg-success-soft/55 px-3.5 py-2.5"
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={
                  secondsLeft > 0
                    ? "inline-flex items-center gap-1.5 text-xs font-semibold text-warning-text"
                    : "inline-flex items-center gap-1.5 text-xs font-semibold text-success-text"
                }
              >
                {secondsLeft > 0 ? (
                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {secondsLeft > 0
                    ? "首次进入需完整阅读满 10 秒后方可同意使用"
                    : "已满 10 秒阅读要求，请点击下方按钮确认进入"}
                </span>
              </span>
              {secondsLeft > 0 && (
                <span className="rounded-full border border-warning-border bg-surface/85 px-2 py-0.5 font-mono text-[11px] font-semibold text-warning-text tabular-nums">
                  {secondsLeft} 秒
                </span>
              )}
            </div>
            {secondsLeft > 0 && (
              <div
                aria-hidden="true"
                className="h-1.5 w-full overflow-hidden rounded-full bg-warning-border/40"
              >
                <div
                  className="h-full rounded-full bg-warning transition-[width] duration-700 ease-linear"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            )}
            <span role="status" aria-live="polite" className="visually-hidden">
              {secondsLeft === 0 ? "已完整阅读满 10 秒，现在可以点击我已阅读并同意进入使用" : ""}
            </span>
          </div>
        )}

        {(notice.sections || []).map((section, idx) => {
          const isAuthorNote = section.class_name === "author-note";
          const isPrivacyNote =
            section.class_name === "privacy-note" ||
            section.class_name === "transparency-note";
          return (
            <section
              key={idx}
              className={
                isAuthorNote
                  ? "rounded-xl border border-accent-border bg-accent-soft/60 p-4 space-y-2"
                  : isPrivacyNote
                    ? "rounded-xl border border-success-border bg-success-soft/45 p-4 space-y-2"
                    : "space-y-2"
              }
            >
              {section.title && (
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  {isAuthorNote && <BookOpen className="h-4 w-4 text-accent" aria-hidden="true" />}
                  {isPrivacyNote && (
                    <ShieldCheck className="h-4 w-4 text-success-text shrink-0" aria-hidden="true" />
                  )}
                  {section.title}
                </h2>
              )}

              {Array.isArray(section.paragraphs) &&
                section.paragraphs.map((paragraph, pIdx) => {
                  if (typeof paragraph === "string") {
                    return (
                      <p key={pIdx} className="text-ink-secondary">
                        {paragraph}
                      </p>
                    );
                  }
                  const href = paragraph.link?.href ? safeLinkHref(paragraph.link.href) : "";
                  return (
                    <p key={pIdx} className="text-ink-secondary">
                      {paragraph.text || ""}
                      {paragraph.link && href && (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-accent-text underline underline-offset-2 hover:opacity-80"
                        >
                          {paragraph.link.label || href}
                          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                        </a>
                      )}
                      {paragraph.suffix || ""}
                    </p>
                  );
                })}

              {Array.isArray(section.items) && section.items.length > 0 && (
                <ol className="list-decimal pl-5 space-y-1 text-ink-secondary">
                  {section.items.map((item, iIdx) => (
                    <li key={iIdx}>{item}</li>
                  ))}
                </ol>
              )}

              {Array.isArray(section.after_items) &&
                section.after_items.map((after, aIdx) => (
                  <p key={aIdx} className="text-ink-secondary">
                    {after}
                  </p>
                ))}
            </section>
          );
        })}
      </div>
    </Dialog>
  );
}
