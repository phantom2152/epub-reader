import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { prefs } from "./prefs";

export type AppTheme = "light" | "dark" | "system";

export const APP_THEME_KEY = "app-theme";

export function isAppTheme(value: string | null): value is AppTheme {
  return value === "light" || value === "dark" || value === "system";
}

export function getAppTheme(): AppTheme {
  const saved = prefs.getItem(APP_THEME_KEY);
  return isAppTheme(saved) ? saved : "dark";
}

export function saveAppTheme(theme: AppTheme) {
  prefs.setItem(APP_THEME_KEY, theme);
}

export async function applyNativeAppTheme(theme: AppTheme) {
  if (!isTauri()) return;
  await getCurrentWindow().setTheme(theme === "system" ? null : theme);
}
