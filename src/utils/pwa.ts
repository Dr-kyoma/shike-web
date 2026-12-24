export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export interface PwaStatusSnapshot {
  supported: boolean;
  registered: boolean;
  updateAvailable: boolean;
  canInstall: boolean;
  installed: boolean;
}

type PwaListener = (snapshot: PwaStatusSnapshot) => void;
type CatalogUpdateListener = (info: { hash?: string; generatedAt?: string }) => void;

let swRegistration: ServiceWorkerRegistration | null = null;
let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
let isRegistered = false;
let hasUpdate = false;
let isInstalled = false;
let initialized = false;

const listeners = new Set<PwaListener>();
const catalogListeners = new Set<CatalogUpdateListener>();

function getSnapshot(): PwaStatusSnapshot {
  const supported = typeof navigator !== "undefined" && "serviceWorker" in navigator;
  return {
    supported,
    registered: isRegistered,
    updateAvailable: hasUpdate,
    canInstall: Boolean(deferredInstallPrompt),
    installed: isInstalled,
  };
}

function emitStatus(): void {
  const snap = getSnapshot();
  for (const fn of listeners) {
    try {
      fn(snap);
    } catch {
      // ignore subscriber failure
    }
  }
}

export function getPwaStatus(): PwaStatusSnapshot {
  return getSnapshot();
}

export function subscribePwaStatus(listener: PwaListener): () => void {
  listeners.add(listener);
  listener(getSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function subscribeCatalogSwUpdate(listener: CatalogUpdateListener): () => void {
  catalogListeners.add(listener);
  return () => {
    catalogListeners.delete(listener);
  };
}

export function registerPwa(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  if (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  ) {
    isInstalled = true;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event as BeforeInstallPromptEvent;
    emitStatus();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    isInstalled = true;
    emitStatus();
  });

  if (!("serviceWorker" in navigator)) return;

  // Listen for SW messages (e.g., newer public catalog detected)
  navigator.serviceWorker.addEventListener("message", (event) => {
    const data = event.data as { type?: string; hash?: string; generatedAt?: string } | null;
    if (data?.type === "CATALOG_UPDATED") {
      for (const fn of catalogListeners) {
        try {
          fn({ hash: data.hash, generatedAt: data.generatedAt });
        } catch {
          // ignore
        }
      }
    }
  });

  let hadController = Boolean(navigator.serviceWorker.controller);
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  // Skip SW registration in Vite dev server to avoid stale HMR caching
  if (import.meta.env.DEV) return;

  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js", { scope: "./" })
      .then((reg) => {
        swRegistration = reg;
        isRegistered = true;

        if (reg.waiting) {
          hasUpdate = true;
        }

        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              hasUpdate = true;
              emitStatus();
            }
          });
        });

        emitStatus();
      })
      .catch(() => {
        // Service worker registration failed (e.g. insecure HTTP or restricted in-app WebView)
      });
  });
}

export function applyAppUpdate(): void {
  if (swRegistration?.waiting) {
    swRegistration.waiting.postMessage({ type: "SKIP_WAITING" });
    return;
  }
  if (typeof window !== "undefined") {
    window.location.reload();
  }
}

export async function promptPwaInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferredInstallPrompt) return "unavailable";
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  emitStatus();
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "accepted") {
      isInstalled = true;
      emitStatus();
    }
    return choice.outcome;
  } catch {
    return "dismissed";
  }
}
