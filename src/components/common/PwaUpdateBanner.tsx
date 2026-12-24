import { useState } from "react";
import { RefreshCw, Sparkles, X } from "lucide-react";
import { api } from "@/api/client";
import { usePlannerStore } from "@/store/usePlannerStore";
import { applyAppUpdate } from "@/utils/pwa";
import { Button } from "./Button";

export function PwaUpdateBanner() {
  const pwaUpdateAvailable = usePlannerStore((s) => s.pwaUpdateAvailable);
  const setPwaUpdateAvailable = usePlannerStore((s) => s.setPwaUpdateAvailable);
  const catalogUpdateAvailable = usePlannerStore((s) => s.catalogUpdateAvailable);
  const catalogUpdateInfo = usePlannerStore((s) => s.catalogUpdateInfo);
  const setCatalogUpdateAvailable = usePlannerStore((s) => s.setCatalogUpdateAvailable);
  const notifyDatabaseMutated = usePlannerStore((s) => s.notifyDatabaseMutated);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const [updating, setUpdating] = useState(false);

  if (!pwaUpdateAvailable && !catalogUpdateAvailable) return null;

  const isAppUpdate = pwaUpdateAvailable;

  const handleUpdate = async () => {
    if (isAppUpdate) {
      applyAppUpdate();
      return;
    }
    setUpdating(true);
    try {
      const res = await api.applyCatalogUpdate();
      setCatalogUpdateAvailable(false, null);
      await notifyDatabaseMutated();
      pushToast(
        res.updated
          ? `公共课表已同步至最新版（索引耗时 ${res.rebuild_ms.toFixed(1)} ms）`
          : "当前已是最新公共课表目录",
        "success",
      );
    } catch {
      window.location.reload();
    } finally {
      setUpdating(false);
    }
  };

  const handleDismiss = () => {
    if (isAppUpdate) setPwaUpdateAvailable(false);
    else setCatalogUpdateAvailable(false, null);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent-border bg-accent-soft/65 px-3.5 py-2.5 text-xs text-accent-text"
    >
      <div className="flex items-center gap-2 min-w-0">
        <Sparkles className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
        <span className="font-medium leading-snug">
          {isAppUpdate
            ? "检测到拾课 Web 新版本已就绪，刷新即可应用最新优化与修复。"
            : `检测到最新公共课表目录已发布${
                catalogUpdateInfo?.remoteHash ? ` (#${catalogUpdateInfo.remoteHash.slice(0, 6)})` : ""
              }，点击同步最新开课数据（完整保留本地个人记录）。`}
        </span>
      </div>

      <div className="flex items-center gap-1.5 ml-auto">
        <Button
          variant="primary"
          size="xs"
          loading={updating}
          onClick={() => void handleUpdate()}
          leftIcon={<RefreshCw className="h-3 w-3" aria-hidden="true" />}
        >
          立即更新
        </Button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="稍后更新"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-accent-text/80 hover:bg-accent-soft hover:text-accent-text"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
