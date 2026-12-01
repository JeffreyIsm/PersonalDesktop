import { useEffect } from "react";
import { create } from "zustand";
import { call } from "@/shared/api/ipc";
import { useDataChanged } from "@/shared/api/events";
import type { AppInfo, AppSettings } from "@/shared/types";

interface SettingsState {
  settings: AppSettings | null;
  info: AppInfo | null;
  load: () => Promise<void>;
  update: (patch: (s: AppSettings) => AppSettings) => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: null,
  info: null,
  load: async () => {
    const [settings, info] = await Promise.all([
      call<AppSettings>("settings_get"),
      get().info ? Promise.resolve(get().info) : call<AppInfo>("app_info").catch(() => null),
    ]);
    set({ settings, info });
  },
  update: async (patch) => {
    const current = get().settings;
    if (!current) return;
    const optimistic = patch(structuredClone(current));
    set({ settings: optimistic });
    try {
      const saved = await call<AppSettings>("settings_update", { settings: optimistic });
      set({ settings: saved });
    } catch (e) {
      set({ settings: current });
      throw e;
    }
  },
}));

/** Applies theme, accent and window opacity to the document. */
export function applyAppearance(s: AppSettings | null) {
  if (!s) return;
  const root = document.documentElement;
  const dark = s.theme === "system" ? window.matchMedia("(prefers-color-scheme: dark)").matches : s.theme === "dark";
  root.dataset.theme = dark ? "dark" : "light";
  root.dataset.accent = s.accent;
  root.style.setProperty("--win-opacity", String(s.windowOpacity));
}

/** Loads settings, keeps them in sync across windows, and applies the theme. */
export function useSettingsSync() {
  const { settings, load } = useSettingsStore();
  useEffect(() => {
    void load();
  }, [load]);
  useDataChanged(["settings"], () => void load());
  useEffect(() => {
    applyAppearance(settings);
    if (settings?.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyAppearance(settings);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [settings]);
  return settings;
}
