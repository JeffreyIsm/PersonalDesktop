import { create } from "zustand";

interface UiState {
  route: string;
  /** Incremented to ask the Tasks page to open the quick-add editor. */
  quickAddNonce: number;
  setRoute: (route: string) => void;
  requestQuickAdd: () => void;
}

const initialRoute = (() => {
  try {
    return localStorage.getItem("daybit.route") ?? "daily";
  } catch {
    return "daily";
  }
})();

export const useUi = create<UiState>((set) => ({
  route: initialRoute,
  quickAddNonce: 0,
  setRoute: (route) => {
    try {
      localStorage.setItem("daybit.route", route);
    } catch {
      /* storage unavailable */
    }
    set({ route });
  },
  requestQuickAdd: () => set((s) => ({ route: "tasks", quickAddNonce: s.quickAddNonce + 1 })),
}));
