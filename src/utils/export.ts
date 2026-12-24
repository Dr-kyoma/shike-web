import { valueText } from "./course";
import { detectMobileEnv } from "./mobileEnv";

export interface ExportPreviewPayload {
  kind: "image" | "file";
  title: string;
  filename: string;
  dataUrl?: string;
  textContent?: string;
  blob?: Blob;
  hint?: string;
}

type ExportPreviewHandler = (payload: ExportPreviewPayload) => void;

let previewHandler: ExportPreviewHandler | null = null;

export function registerExportPreviewHandler(handler: ExportPreviewHandler | null): void {
  previewHandler = handler;
}

export function triggerExportPreview(payload: ExportPreviewPayload): boolean {
  if (!previewHandler) return false;
  previewHandler(payload);
  return true;
}

export async function copyText(text: string): Promise<boolean> {
  const value = valueText(text).trim();
  if (!value) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fallback below
  }
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand("copy");
  textarea.remove();
  return ok;
}

export function triggerRawBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadBlob(
  filename: string,
  blob: Blob,
  options?: { textFallback?: string; title?: string; forceDirect?: boolean },
): void {
  const env = detectMobileEnv();
  // Always attempt standard browser download first (works on desktop & normal mobile browsers)
  triggerRawBlobDownload(filename, blob);

  // Inside WeChat / QQ in-app WebViews, blob downloads are frequently intercepted silently.
  // Surface a helpful fallback dialog with open-in-browser tip + copyable text when available.
  if (!options?.forceDirect && (env.isWeChat || env.isQQ) && previewHandler) {
    previewHandler({
      kind: "file",
      title: options?.title || `导出文件：${filename}`,
      filename,
      blob,
      textContent: options?.textFallback,
      hint: "检测到当前处于微信/QQ 内置浏览器，若文件下载被拦截，请点击右上角「···」选择「在默认浏览器中打开」后再导出，或直接复制下方文本内容。",
    });
  }
}

export function downloadJsonFile(filename: string, data: unknown, title?: string): void {
  const text = JSON.stringify(data, null, 2);
  const blob = new Blob([text], {
    type: "application/json;charset=utf-8",
  });
  downloadBlob(filename, blob, {
    textFallback: text,
    title: title || `导出 JSON 文件：${filename}`,
  });
}

export function downloadTextFile(
  filename: string,
  text: string,
  mime = "text/plain;charset=utf-8",
  withBom = true,
  title?: string,
): void {
  const content = withBom ? `\ufeff${text}` : text;
  const blob = new Blob([content], { type: mime });
  downloadBlob(filename, blob, {
    textFallback: text,
    title: title || `导出文件：${filename}`,
  });
}

export function exportImageDataUrl(options: {
  filename: string;
  dataUrl: string;
  blob: Blob | null;
  title?: string;
}): void {
  const env = detectMobileEnv();
  if ((env.isMobileDevice || env.isInAppBrowser) && previewHandler) {
    previewHandler({
      kind: "image",
      title: options.title || "高清课表图片已生成",
      filename: options.filename,
      dataUrl: options.dataUrl,
      blob: options.blob ?? undefined,
      hint: env.isInAppBrowser
        ? "长按上方高清课表图片即可直接保存到手机相册或转发给同学。"
        : "长按上方图片可保存到手机相册，或点击下方按钮直接下载 PNG 文件。",
    });
    return;
  }

  if (options.blob) {
    triggerRawBlobDownload(options.filename, options.blob);
    return;
  }

  const a = document.createElement("a");
  a.href = options.dataUrl;
  a.download = options.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
