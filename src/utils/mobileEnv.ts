export interface MobileEnvInfo {
  isWeChat: boolean;
  isQQ: boolean;
  isInAppBrowser: boolean;
  isIOS: boolean;
  isIOSSafari: boolean;
  isAndroid: boolean;
  isMobileDevice: boolean;
  isStandalonePwa: boolean;
  isCoarsePointer: boolean;
}

export function detectMobileEnv(): MobileEnvInfo {
  if (typeof navigator === "undefined" || typeof window === "undefined") {
    return {
      isWeChat: false,
      isQQ: false,
      isInAppBrowser: false,
      isIOS: false,
      isIOSSafari: false,
      isAndroid: false,
      isMobileDevice: false,
      isStandalonePwa: false,
      isCoarsePointer: false,
    };
  }

  const ua = navigator.userAgent || "";
  const isWeChat = /MicroMessenger/i.test(ua);
  const isQQ = /\bQQ\/|\bQQBrowser|MQQBrowser/i.test(ua) && !isWeChat;
  const isInAppBrowser = isWeChat || isQQ || /\bWeibo\b|\bDingTalk\b|\bLark\b/i.test(ua);
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isIOSSafari =
    isIOS &&
    /Safari/i.test(ua) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua) &&
    !isInAppBrowser;
  const isMobileDevice = isIOS || isAndroid || /Mobile|Tablet/i.test(ua);
  const isStandalonePwa = Boolean(
    window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
  );
  const isCoarsePointer = Boolean(window.matchMedia?.("(pointer: coarse)").matches);

  return {
    isWeChat,
    isQQ,
    isInAppBrowser,
    isIOS,
    isIOSSafari,
    isAndroid,
    isMobileDevice,
    isStandalonePwa,
    isCoarsePointer,
  };
}

export function isMobileViewport(breakpointPx = 768): boolean {
  if (typeof window === "undefined") return false;
  return window.innerWidth < breakpointPx;
}

export function isSmallDesktopHiddenViewport(): boolean {
  return isMobileViewport(1024);
}
