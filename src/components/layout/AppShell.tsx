import { useEffect, type ReactNode } from "react";
import { api } from "@/api/client";
import type { WorkspaceId } from "@/api/types";
import {
  ExportFallbackDialog,
  NoticeDialog,
  PwaUpdateBanner,
  ToastViewport,
} from "@/components/common";
import { SelectedCartRail } from "@/components/selected/SelectedCartRail";
import { SemesterArchiveModal } from "@/components/selected/SemesterArchiveModal";
import { parseWorkspaceFromHash } from "@/store/planStorage";
import { usePlannerStore } from "@/store/usePlannerStore";
import { STORAGE_KEYS } from "@/utils/constants";
import { registerExportPreviewHandler } from "@/utils/export";
import { subscribeCatalogSwUpdate, subscribePwaStatus } from "@/utils/pwa";
import { applyThemeToDocument, readStoredTheme } from "@/utils/theme";
import { CommandPalette } from "./CommandPalette";
import { MobileBottomNav } from "./MobileBottomNav";
import { MobileMoreSheet } from "./MobileMoreSheet";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

const PAGE_TITLES: Record<WorkspaceId, string> = {
  search: "查选课 · 拾课 Web",
  timetable: "周课表 · 拾课 Web",
  graduation: "毕业进度 · 拾课 Web",
  completed: "已修课程 · 拾课 Web",
  data: "数据与快照 · 拾课 Web",
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return target.isContentEditable;
}

export interface AppShellProps {
  children: ReactNode;
  overlays?: ReactNode;
}

export function AppShell({ children, overlays }: AppShellProps) {
  const workspace = usePlannerStore((s) => s.workspace);
  const setWorkspace = usePlannerStore((s) => s.setWorkspace);
  const theme = usePlannerStore((s) => s.theme);
  const setTheme = usePlannerStore((s) => s.setTheme);
  const noticeOpen = usePlannerStore((s) => s.noticeOpen);
  const noticeMandatory = usePlannerStore((s) => s.noticeMandatory);
  const closeNotice = usePlannerStore((s) => s.closeNotice);
  const selectedRailOpen = usePlannerStore((s) => s.selectedRailOpen);
  const openExportPreview = usePlannerStore((s) => s.openExportPreview);
  const setPwaUpdateAvailable = usePlannerStore((s) => s.setPwaUpdateAvailable);
  const setCatalogUpdateAvailable = usePlannerStore((s) => s.setCatalogUpdateAvailable);
  const toasts = usePlannerStore((s) => s.toasts);
  const dismissToast = usePlannerStore((s) => s.dismissToast);
  const bootstrap = usePlannerStore((s) => s.bootstrap);

  // Initial local engine bootstrap
  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  // Wire global WeChat/mobile export preview handler
  useEffect(() => {
    registerExportPreviewHandler(openExportPreview);
    return () => registerExportPreviewHandler(null);
  }, [openExportPreview]);

  // Subscribe to Service Worker app & catalog update signals
  useEffect(() => {
    const unsubPwa = subscribePwaStatus((status) => {
      if (status.updateAvailable) {
        setPwaUpdateAvailable(true);
      }
    });
    const unsubCatalog = subscribeCatalogSwUpdate((info) => {
      setCatalogUpdateAvailable(true, {
        remoteHash: info.hash || "",
        remoteGeneratedAt: info.generatedAt,
      });
    });
    return () => {
      unsubPwa();
      unsubCatalog();
    };
  }, [setPwaUpdateAvailable, setCatalogUpdateAvailable]);

  // Keep document title synchronized with current workspace
  useEffect(() => {
    document.title = PAGE_TITLES[workspace] || "拾课 · 手机选课助手";
  }, [workspace]);

  // Static-host safe hash routing (#search, #timetable, #graduation, #completed, #data)
  useEffect(() => {
    const handleHashChange = () => {
      const next = parseWorkspaceFromHash(window.location.hash);
      if (next && next !== usePlannerStore.getState().workspace) {
        setWorkspace(next, { syncUrl: false });
      }
    };
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, [setWorkspace]);

  // Listen to OS dark mode changes + cross-tab theme storage updates
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleMediaChange = () => {
      if (usePlannerStore.getState().theme === "system") {
        const effective = applyThemeToDocument("system");
        usePlannerStore.setState({ effectiveTheme: effective });
      }
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.THEME) {
        setTheme(readStoredTheme());
      }
    };
    media.addEventListener("change", handleMediaChange);
    window.addEventListener("storage", handleStorage);
    return () => {
      media.removeEventListener("change", handleMediaChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, [theme, setTheme]);

  // Global keyboard shortcuts: Ctrl+K, Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const state = usePlannerStore.getState();
      if (state.noticeOpen && state.noticeMandatory) {
        const keyLower = e.key.toLowerCase();
        if (
          e.key === "Escape" ||
          ((e.ctrlKey || e.metaKey) && (keyLower === "k" || keyLower === "z" || keyLower === "y")) ||
          (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey)
        ) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      const key = e.key.toLowerCase();
      if (key === "k") {
        e.preventDefault();
        const curr = usePlannerStore.getState().commandPaletteOpen;
        usePlannerStore.getState().setCommandPaletteOpen(!curr);
        return;
      }

      if (isEditableElement(e.target)) return;

      if (key === "z" && !e.shiftKey) {
        if (usePlannerStore.getState().canUndo()) {
          e.preventDefault();
          usePlannerStore.getState().undo();
        }
      } else if ((key === "z" && e.shiftKey) || key === "y") {
        if (usePlannerStore.getState().canRedo()) {
          e.preventDefault();
          usePlannerStore.getState().redo();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-canvas text-ink">
      <a href="#main-content" className="skip-link visually-hidden">
        跳至主工作区内容
      </a>

      <Sidebar />

      <div className="flex flex-1 min-w-0 flex-col overflow-hidden">
        <Topbar />

        <div className="flex flex-1 min-h-0 overflow-hidden">
          <main
            id="main-content"
            tabIndex={-1}
            className="mobile-main-scroll flex-1 min-w-0 overflow-y-auto custom-scroll focus:outline-none"
          >
            <div className="mobile-main-inner mx-auto w-full max-w-[1440px] p-3 sm:p-5">
              <PwaUpdateBanner />
              {children}
            </div>
          </main>

          {(workspace !== "data" || selectedRailOpen) && <SelectedCartRail />}
        </div>
      </div>

      {/* Mobile Bottom Tab Bar & More Sheet (< lg) */}
      <MobileBottomNav />
      <MobileMoreSheet />

      {/* Overlays & Global Modals */}
      {overlays}
      <SemesterArchiveModal />
      <CommandPalette />
      <ExportFallbackDialog />
      <NoticeDialog
        open={noticeOpen}
        mandatory={noticeMandatory}
        onClose={closeNotice}
        fetchNotice={() => api.getNotice()}
      />
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
