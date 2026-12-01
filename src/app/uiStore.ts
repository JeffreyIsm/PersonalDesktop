import { create } from "zustand";

interface UiState {
  route: string;
  /** Incremented to ask the Tasks page to open the quick-add editor. */
  quickAddNonce: number;
  setRoute: (route: string) => void;
  requestQuickAdd: () => void;
}

const params = new URLSearchParams(typeof location === "undefined" ? "" : location.search);

const initialRoute = (() => {
  const fromUrl = params.get("route");
  if (fromUrl) return fromUrl;
  try {
    return localStorage.getItem("tickbit.route") ?? "daily";
  } catch {
    return "daily";
  }
})();

export const useUi = create<UiState>((set) => ({
  route: params.get("quickadd") ? "tasks" : initialRoute,
  quickAddNonce: params.get("quickadd") ? 1 : 0,
  setRoute: (route) => {
    try {
      localStorage.setItem("tickbit.route", route);
    } catch {
      /* storage unavailable */
    }
    set({ route });
  },
  requestQuickAdd: () => set((s) => ({ route: "tasks", quickAddNonce: s.quickAddNonce + 1 })),
}));
