import { create } from "zustand";

interface UiState {
  route: string;
  /** Incremented to ask the Tasks page to open the quick-add editor. */
  quickAddNonce: number;
  /** A date the Calendar should open on (consumed when it mounts). */
  calendarFocus: string | null;
  setRoute: (route: string) => void;
  requestQuickAdd: () => void;
  openCalendar: (date: string) => void;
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

export const useUi = create<UiState>((set, get) => ({
  route: params.get("quickadd") ? "tasks" : initialRoute,
  quickAddNonce: params.get("quickadd") ? 1 : 0,
  calendarFocus: null,
  setRoute: (route) => {
    try {
      localStorage.setItem("tickbit.route", route);
    } catch {
      /* storage unavailable */
    }
    set({ route });
  },
  requestQuickAdd: () => set((s) => ({ route: "tasks", quickAddNonce: s.quickAddNonce + 1 })),
  openCalendar: (date) => {
    set({ calendarFocus: date });
    get().setRoute("calendar");
  },
}));
