import { useState } from "react";
import { Eraser, ExternalLink, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import { api, ApiError } from "@/api/client";
import { Button, Card, Dialog } from "@/components/common";
import { usePlannerStore } from "@/store/usePlannerStore";
import { STORAGE_KEYS } from "@/utils/constants";

type ConfirmKind = "plan" | "reset_public" | "clear_personal" | "all_local" | null;

export function LocalToolsCards() {
  const openNotice = usePlannerStore((s) => s.openNotice);
  const clearSelected = usePlannerStore((s) => s.clearSelected);
  const clearRecentSearches = usePlannerStore((s) => s.clearRecentSearches);
  const clearRecentViewed = usePlannerStore((s) => s.clearRecentViewed);
  const notifyDatabaseMutated = usePlannerStore((s) => s.notifyDatabaseMutated);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const [confirmKind, setConfirmKind] = useState<ConfirmKind>(null);
  const [busy, setBusy] = useState(false);

  const handleClearSearchCache = () => {
    clearRecentSearches();
    clearRecentViewed();
    try {
      localStorage.removeItem(STORAGE_KEYS.SEARCH_DRAFT);
    } catch {
      // ignore
    }
    pushToast("已清空搜索草稿、最近搜索与最近查看缓存", "success");
  };

  const handleExecuteConfirm = async () => {
    if (!confirmKind) return;
    setBusy(true);
    try {
      if (confirmKind === "plan") {
        clearSelected();
        pushToast("已清空当前方案的备选与课表状态（个人教务数据不受影响）", "warning");
      } else if (confirmKind === "reset_public") {
        await api.resetPublicOverlay();
        await notifyDatabaseMutated();
        pushToast("已恢复为站点预置公共课表目录（个人数据已完整保留）", "success");
      } else if (confirmKind === "clear_personal") {
        await api.clearPersonalDatabase();
        await notifyDatabaseMutated();
        pushToast("已清空 IndexedDB 中的个人成绩、培养方案、毕业校准与正式选定记录", "warning");
      } else if (confirmKind === "all_local") {
        await api.clearPersonalDatabase();
        await api.resetPublicOverlay();
        try {
          const keys: string[] = [];
          for (let i = 0; i < localStorage.length; i += 1) {
            const k = localStorage.key(i);
            if (k?.startsWith("course_planner_")) keys.push(k);
          }
          keys.forEach((k) => localStorage.removeItem(k));
        } catch {
          // ignore
        }
        clearSelected();
        clearRecentSearches();
        clearRecentViewed();
        await notifyDatabaseMutated();
        pushToast("已彻底清空本设备全部本地个人数据与缓存，已恢复出厂预置课表", "warning");
      }
      setConfirmKind(null);
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : "操作失败，请重试", "error");
    } finally {
      setBusy(false);
    }
  };

  const confirmCopy: Record<Exclude<ConfirmKind, null>, { title: string; subtitle: string; action: string }> = {
    plan: {
      title: "清空当前方案的备选与课表？",
      subtitle: "仅清空当前方案的备选清单与周课表，不影响个人成绩单、培养方案与毕业校准。",
      action: "确认清空方案",
    },
    reset_public: {
      title: "恢复为站点预置公共课表？",
      subtitle: "将移除您在浏览器中手动上传覆盖的公共学期课表，恢复为内置最新预置目录；所有个人成绩与方案不受影响。",
      action: "确认恢复预置目录",
    },
    clear_personal: {
      title: "清空全部个人教务数据？",
      subtitle: "将清空当前浏览器 IndexedDB 中保存的已修课程、挂科标记、培养方案、毕业要求校准与正式选定记录。建议先导出全量个人快照备份。",
      action: "确认清空个人数据",
    },
    all_local: {
      title: "彻底重置本设备全部本地数据？",
      subtitle: "将清除全部个人教务表、所有选课方案、自定义公共课表覆盖与浏览器缓存，恢复为首次打开的纯净预置状态。",
      action: "确认彻底重置",
    },
  };

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card padding="md" className="space-y-3">
          <div>
            <h3 className="text-xs font-semibold text-ink flex items-center gap-1.5">
              <Eraser className="h-3.5 w-3.5 text-ink-tertiary" aria-hidden="true" />
              本地数据重置与缓存清理
            </h3>
            <p className="text-xs text-ink-tertiary mt-0.5 leading-relaxed">
              所有数据均存储在当前设备浏览器（IndexedDB / localStorage），清理前建议先使用上方「一键导出全量个人快照」备份。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="xs" onClick={handleClearSearchCache}>
              清空查课缓存
            </Button>
            <Button variant="secondary" size="xs" onClick={() => setConfirmKind("plan")}>
              清空备选和课表
            </Button>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => setConfirmKind("reset_public")}
              leftIcon={<RotateCcw className="h-3 w-3" aria-hidden="true" />}
            >
              恢复预置课表
            </Button>
            <Button
              variant="danger-soft"
              size="xs"
              onClick={() => setConfirmKind("clear_personal")}
              leftIcon={<Trash2 className="h-3 w-3" aria-hidden="true" />}
            >
              清空个人数据
            </Button>
            <Button variant="danger-soft" size="xs" onClick={() => setConfirmKind("all_local")}>
              重置全部本地状态
            </Button>
          </div>
        </Card>

        <Card padding="md" className="space-y-3">
          <div>
            <h3 className="text-xs font-semibold text-ink flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-success" aria-hidden="true" />
              纯前端隐私架构与使用须知
            </h3>
            <p className="text-xs text-ink-tertiary mt-0.5 leading-relaxed">
              个人成绩单、培养方案与选课方案 100% 留存当前设备浏览器本地（IndexedDB / localStorage），零云端上传；全部源码与预置公共课表（
              <code className="font-mono text-[11px] text-ink">public-catalog.json</code>
              ）托管于公开仓库，随时可查。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://github.com/Dr-kyoma/shike-web"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 min-h-6.5 px-2.5 py-1 rounded-[6px] border border-accent-border bg-accent-soft/60 text-xs font-medium text-accent-text hover:bg-accent-soft transition-colors whitespace-nowrap"
            >
              <span>核查公开源码仓库 (GitHub)</span>
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
            </a>
            <Button variant="secondary" size="xs" onClick={() => openNotice(false)}>
              查看使用须知与隐私声明
            </Button>
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                try {
                  localStorage.removeItem(STORAGE_KEYS.HIDE_NOTICE);
                } catch {
                  // ignore
                }
                pushToast("已恢复首次打开自动弹出须知", "success");
              }}
            >
              恢复首次弹出
            </Button>
          </div>
        </Card>
      </div>

      <Dialog
        open={Boolean(confirmKind)}
        onClose={() => !busy && setConfirmKind(null)}
        title={confirmKind ? confirmCopy[confirmKind].title : ""}
        subtitle={confirmKind ? confirmCopy[confirmKind].subtitle : ""}
        size="sm"
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button
            variant="secondary"
            size="sm"
            autoFocus
            disabled={busy}
            onClick={() => setConfirmKind(null)}
          >
            取消
          </Button>
          <Button
            variant="danger"
            size="sm"
            loading={busy}
            onClick={() => void handleExecuteConfirm()}
          >
            {confirmKind ? confirmCopy[confirmKind].action : "确认"}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
