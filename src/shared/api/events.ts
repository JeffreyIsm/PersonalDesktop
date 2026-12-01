/** Event names emitted by the backend. Keep in sync with src-tauri/src/core/events.rs. */
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useEffect, useRef } from "react";

export const EVENTS = {
  dataChanged: "data://changed",
  alertFired: "alerts://fired",
  navigate: "app://navigate",
  quickAdd: "app://quick-add",
  dayChanged: "app://day-changed",
  mascotAppear: "mascot://appear",
  mascotHide: "mascot://hide",
  mascotLayout: "mascot://layout",
  studioOpen: "studio://open",
  updateStatus: "update://status",
} as const;

export type Domain = "tasks" | "routines" | "reminders" | "mascots" | "settings";

/** Subscribes to a backend event for the lifetime of the component. */
export function useTauriEvent<T>(event: string, handler: (payload: T) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    let unlisten: UnlistenFn | undefined;
    let cancelled = false;
    listen<T>(event, (e) => ref.current(e.payload)).then((fn) => {
      if (cancelled) fn();
      else unlisten = fn;
    });
    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, [event]);
}

/** Runs `handler` whenever any window changes data in one of `domains`. */
export function useDataChanged(domains: Domain[], handler: () => void) {
  const key = domains.join(",");
  useTauriEvent<{ domain: Domain }>(EVENTS.dataChanged, (p) => {
    if (key.split(",").includes(p.domain)) handler();
  });
}
