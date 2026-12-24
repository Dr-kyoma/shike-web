import { STORAGE_KEYS } from "./constants";

export type ThemeMode = "light" | "dark" | "system";

export function readStoredTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.THEME);
    if (raw === "light" || raw === "dark" || raw === "system") return raw;
  } catch {
    // ignore storage restriction
  }
  return "system";
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function resolveEffectiveTheme(mode: ThemeMode): "light" | "dark" {
  if (mode === "light" || mode === "dark") return mode;
  return getSystemPrefersDark() ? "dark" : "light";
}

export function applyThemeToDocument(mode: ThemeMode): "light" | "dark" {
  const effective = resolveEffectiveTheme(mode);
  const root = document.documentElement;
  root.setAttribute("data-theme", effective);
  root.classList.toggle("dark", effective === "dark");

  const csMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (csMeta) {
    csMeta.content = mode === "system" ? "light dark" : mode;
  }

  const tcMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (tcMeta) {
    tcMeta.content = effective === "dark" ? "#0b0e14" : "#f8fafc";
  }

  return effective;
}

export function persistTheme(mode: ThemeMode): void {
  try {
    localStorage.setItem(STORAGE_KEYS.THEME, mode);
  } catch {
    // ignore storage errors
  }
}
