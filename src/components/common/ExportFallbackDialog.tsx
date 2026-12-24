import { Check, Copy, Download, ExternalLink, ImageDown, Smartphone } from "lucide-react";
import { useState } from "react";
import { usePlannerStore } from "@/store/usePlannerStore";
import { copyText, triggerRawBlobDownload } from "@/utils/export";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

export function ExportFallbackDialog() {
  const payload = usePlannerStore((s) => s.exportPreview);
  const closeExportPreview = usePlannerStore((s) => s.closeExportPreview);
  const pushToast = usePlannerStore((s) => s.pushToast);

  const [copied, setCopied] = useState(false);

  const handleDirectDownload = () => {
    if (!payload) return;
    if (payload.blob) {
      triggerRawBlobDownload(payload.filename, payload.blob);
      pushToast(`已尝试下载 ${payload.filename}`, "info", 2400);
      return;
    }
    if (payload.dataUrl) {
      const a = document.createElement("a");
      a.href = payload.dataUrl;
      a.download = payload.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      pushToast(`已尝试下载 ${payload.filename}`, "info", 2400);
    }
  };

  const handleCopyText = async () => {
    if (!payload?.textContent) return;
    const ok = await copyText(payload.textContent);
    if (ok) {
      setCopied(true);
      pushToast("已复制完整导出文本内容", "success", 2400);
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      pushToast("复制失败，请长按下方文本框手动全选复制", "error");
    }
  };

  return (
    <Dialog
      open={Boolean(payload)}
      onClose={closeExportPreview}
      title={payload?.title || "导出文件"}
      subtitle={payload?.filename}
      size={payload?.kind === "image" ? "lg" : "md"}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          {payload?.textContent && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleCopyText()}
              leftIcon={
                copied ? (
                  <Check className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )
              }
            >
              {copied ? "已复制文本" : "一键复制文本"}
            </Button>
          )}
          {(payload?.blob || payload?.dataUrl) && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleDirectDownload}
              leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              直接下载文件
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={closeExportPreview}>
            完成
          </Button>
        </div>
      }
    >
      {payload?.kind === "image" && payload.dataUrl ? (
        <div className="space-y-3">
          <div className="flex items-start gap-2 rounded-xl border border-accent-border bg-accent-soft/50 px-3.5 py-2.5 text-xs text-accent-text">
            <ImageDown className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              {payload.hint || "长按上方图片即可保存到手机相册，或点击下方按钮直接下载 PNG 文件。"}
            </p>
          </div>
          <div className="overflow-hidden rounded-xl border border-line bg-white p-1.5 shadow-xs">
            <img
              src={payload.dataUrl}
              alt={payload.title}
              className="block w-full h-auto rounded-lg select-auto"
            />
          </div>
          <p className="text-center text-xs font-medium text-ink-secondary">
            长按上方图片即可保存到手机相册
          </p>
        </div>
      ) : payload ? (
        <div className="space-y-3">
          <div className="flex items-start gap-2.5 rounded-xl border border-warning-border bg-warning-soft/55 px-3.5 py-3 text-xs text-warning-text">
            <Smartphone className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <div className="font-semibold">微信 / QQ 浏览器下载提示</div>
              <p className="leading-relaxed">
                若微信拦截了下载，请点右上角「···」选择「在默认浏览器中打开」，即可直接保存{" "}
                <code className="font-mono">{payload.filename}</code> 文件。
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-line bg-subtle/50 px-3 py-2 text-xs text-ink-secondary">
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-ink-tertiary" aria-hidden="true" />
            <span>系统已自动尝试触发浏览器下载；如果未弹出保存提示，可使用上方步骤或一键复制文本。</span>
          </div>

          {payload.textContent && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-ink">纯文本预览（可直接复制）</div>
              <textarea
                readOnly
                value={
                  payload.textContent.length > 8000
                    ? `${payload.textContent.slice(0, 8000)}\n\n...（完整内容共 ${payload.textContent.length} 字符，请点击「一键复制文本」）`
                    : payload.textContent
                }
                rows={7}
                aria-label="导出文件内容文本预览"
                className="w-full rounded-xl border border-line bg-subtle/50 p-3 font-mono text-[11px] leading-relaxed text-ink focus:outline-none"
              />
            </div>
          )}
        </div>
      ) : null}
    </Dialog>
  );
}
