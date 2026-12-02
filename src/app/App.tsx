import { Suspense, useEffect, useState } from "react";
import { CircleHelp, Pin, PinOff } from "lucide-react";
import { Tour } from "@/features/onboarding/Tour";
import { ROUTES } from "./routes";
import { useUi } from "./uiStore";
import { call } from "@/shared/api/ipc";
import { EVENTS, useTauriEvent } from "@/shared/api/events";
import { useSettingsStore, useSettingsSync } from "@/features/settings/store";
import { IconButton } from "@/shared/ui/primitives";
import { ResizeHandles, Titlebar } from "@/shared/ui/Titlebar";
import { Toaster, toast } from "@/shared/ui/toast";
import { cn } from "@/shared/lib/cn";
import type { Alert } from "@/shared/types";
import { UpdateBanner } from "@/features/updates/UpdateBanner";
import { remindersApi } from "@/features/reminders/api";
import { useQuery } from "@/shared/hooks/useQuery";

export function App() {
  const settings = useSettingsSync();
  const update = useSettingsStore((s) => s.update);
  const { route, setRoute, requestQuickAdd } = useUi();

  useTauriEvent<string>(EVENTS.navigate, (r) => setRoute(r));
  useTauriEvent(EVENTS.quickAdd, () => requestQuickAdd());
  useTauriEvent<Alert>(EVENTS.alertFired, (a) => {
    if (document.visibilityState === "visible") toast.info(a.body);
  });

  // Ctrl/Cmd + 1..N switches pages, Ctrl/Cmd + N adds a task.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= ROUTES.length) {
        e.preventDefault();
        setRoute(ROUTES[n - 1]!.id);
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        requestQuickAdd();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setRoute, requestQuickAdd]);

  const active = ROUTES.find((r) => r.id === route) ?? ROUTES[0]!;
  const Page = active.component;
  const pinned = settings?.alwaysOnTop ?? false;
  const missed = useQuery(remindersApi.missed, ["reminders", "tasks", "routines"]);
  const missedCount = missed.data?.length ?? 0;
  const [tourOpen, setTourOpen] = useState(false);
  const [tourRoute, setTourRoute] = useState<string | null>(null);
  // Re-check on tab switches and when the window regains focus, so the badge
  // can never drift from what Daily shows.
  const reloadMissed = missed.reload;
  useEffect(() => {
    void reloadMissed();
  }, [route, reloadMissed]);
  useEffect(() => {
    const onFocus = () => void reloadMissed();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reloadMissed]);

  return (
    <div className="h-full p-2">
      <ResizeHandles />
      <div className="window-glass relative flex h-full flex-col overflow-hidden">
        <Titlebar
          onClose={() => void call("main_close")}
          left={
            <div className="flex items-center gap-2 pl-1">
              <span className="font-pixel text-[15px] leading-none tracking-wide text-accent">tickbit</span>
            </div>
          }
          title={<span className="text-faint font-normal">· {active.label}</span>}
          right={
            <IconButton
              label={pinned ? "Unpin from top" : "Keep on top"}
              size="sm"
              active={pinned}
              onClick={() => void update((s) => ({ ...s, alwaysOnTop: !s.alwaysOnTop }))}
            >
              {pinned ? <Pin size={13} /> : <PinOff size={13} />}
            </IconButton>
          }
        />
        <div className="flex min-h-0 flex-1">
          <nav className="flex w-[52px] shrink-0 flex-col items-center gap-1 pb-3 pt-1">
            {ROUTES.map((r, i) => {
              const Icon = r.icon;
              const help = r.id === "settings" && (
                <button
                  key="help"
                  title="Take the tour"
                  aria-label="Take the tour"
                  onClick={() => setTourOpen(true)}
                  className={cn(
                    "mt-auto flex size-9 items-center justify-center rounded-xl transition-colors duration-150",
                    tourOpen ? "bg-surface-3 text-fg" : "text-faint hover:bg-surface-2 hover:text-fg",
                  )}
                >
                  <CircleHelp size={17} strokeWidth={1.9} />
                </button>
              );
              const on = r.id === active.id;
              return [
                help,
                <button
                  key={r.id}
                  title={`${r.label}  (Ctrl+${i + 1})`}
                  aria-label={r.label}
                  aria-current={on ? "page" : undefined}
                  onClick={() => setRoute(r.id)}
                  className={cn(
                    "group relative flex size-9 items-center justify-center rounded-xl transition-colors duration-150",
                    on ? "bg-surface-3 text-fg" : "text-faint hover:bg-surface-2 hover:text-fg",
                    tourRoute === r.id && "ring-2 ring-accent/70",
                  )}
                >
                  <span
                    className={cn(
                      "absolute -left-[7px] h-4 w-[3px] rounded-r-full bg-accent transition-[opacity,transform] duration-200",
                      on ? "opacity-100" : "scale-y-0 opacity-0",
                    )}
                  />
                  <Icon size={17} strokeWidth={on ? 2.2 : 1.9} />
                  {r.id === "daily" && missedCount > 0 && (
                    <span
                      aria-label={`${missedCount} missed`}
                      className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[9.5px] font-bold leading-none text-white"
                    >
                      {missedCount > 9 ? "9+" : missedCount}
                    </span>
                  )}
                </button>,
              ];
            })}
          </nav>
          <main className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden pb-4 pl-1 pr-3">
            <UpdateBanner />
            <Suspense fallback={null}>
              <div key={active.id} className="animate-fade-up">
                <Page />
              </div>
            </Suspense>
          </main>
        </div>
        {tourOpen && <Tour shortcut={settings?.globalShortcut ?? ""} onClose={() => setTourOpen(false)} onStep={setTourRoute} />}
      </div>
      <Toaster />
    </div>
  );
}

// Escape hides the window when nothing else handles it.
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !document.querySelector("[role=dialog]")) {
    const el = document.activeElement as HTMLElement | null;
    if (el && el.tagName !== "BODY") el.blur();
    else void call("main_hide");
  }
});
