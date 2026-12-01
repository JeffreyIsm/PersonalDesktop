import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { call } from "@/shared/api/ipc";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { EVENTS, useDataChanged } from "@/shared/api/events";
import { cn } from "@/shared/lib/cn";
import type { Appearance, AppSettings } from "@/shared/types";
import { SpriteCanvas } from "../components/SpriteCanvas";
import { resolveAnimation, type MascotProject } from "../engine/format";
import { decodeMascot, type Mascot } from "../engine/model";
import { SpeechBubble } from "./SpeechBubble";
import { useDevicePixelRatio } from "@/shared/hooks/useDevicePixelRatio";
import { playSound, soundFor, type SoundSlot } from "../sound";

type Phase = "hidden" | "enter" | "shown" | "exit";

const CLICK_LINES = ["Hehe!", "Hi there!", "You're doing great!", "Need a break? Stretch!", "I'm cheering for you!"];

function pick<T>(xs: T[]): T | undefined {
  return xs[Math.floor(Math.random() * xs.length)];
}

export function OverlayApp() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [mascot, setMascot] = useState<Mascot | null>(null);
  const [current, setCurrent] = useState<Appearance | null>(null);
  const [phase, setPhase] = useState<Phase>("hidden");
  const [event, setEvent] = useState("idle");
  const [eventNonce, setEventNonce] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [corner, setCorner] = useState("bottom-right");
  const queue = useRef<Appearance[]>([]);
  const cache = useRef(new Map<string, Mascot>());
  const spriteRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  /** Last hit regions sent to Rust, to skip identical reports. */
  const lastRegions = useRef("");
  const timer = useRef<number | undefined>(undefined);
  const active = useRef(false);
  const leaving = useRef(false);

  const loadSettings = useCallback(() => call<AppSettings>("settings_get").then(setSettings).catch(() => {}), []);

  const loadMascotFor = useCallback(async (id: string | null): Promise<Mascot | null> => {
    const key = id ?? "__active__";
    const hit = cache.current.get(key);
    if (hit) return hit;
    const raw = id ? await call<MascotProject>("mascot_get", { id }) : await call<MascotProject | null>("mascot_get_active");
    if (!raw) return null;
    const m = decodeMascot(raw);
    cache.current.set(key, m);
    return m;
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);
  useDataChanged(["settings"], () => {
    cache.current.delete("__active__");
    void loadSettings();
  });
  useDataChanged(["mascots"], () => cache.current.clear());

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const sfx = useCallback((slot: SoundSlot) => {
    const snd = settingsRef.current?.mascot.sound;
    if (snd?.enabled) playSound(soundFor(slot, snd.picks), snd.volume);
  }, []);

  const play = useCallback((ev: string) => {
    setEvent(ev);
    setEventNonce((n) => n + 1);
  }, []);

  /** Puts an appearance on screen: mascot, corner, animation and sound. */
  /** True once the user responds to the current visit (click, ✕, Done, Snooze, Open). */
  const interacted = useRef(false);

  const present = useCallback(
    (next: Appearance, m: Mascot) => {
      interacted.current = false;
      setMascot(m);
      setCurrent(next);
      if (next.corner) setCorner(next.corner);
      play(next.event);
      const snd = settingsRef.current?.mascot.sound;
      if (next.kind === "scheduled") sfx("reminder");
      else if (next.kind === "celebration") sfx("celebrate");
      else if (next.kind === "preview" || snd?.randomVisits) sfx("visit");
    },
    [play, sfx],
  );

  const showNext = useCallback(async () => {
    leaving.current = false;
    const next = queue.current.shift();
    if (!next) {
      active.current = false;
      setCurrent(null);
      setPhase("hidden");
      lastRegions.current = "";
      void call("mascot_overlay_hit_regions", { rects: [] });
      void call("mascot_overlay_done");
      return;
    }
    const m = await loadMascotFor(next.mascotId).catch(() => null);
    if (!m) return showNext();
    present(next, m);
    setPhase("enter");
    // A timer rather than requestAnimationFrame: rAF can stall while the window
    // was hidden, which would leave the mascot stuck invisible.
    window.setTimeout(() => setPhase((p) => (p === "enter" ? "shown" : p)), 30);
  }, [loadMascotFor, present]);

  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    window.clearTimeout(timer.current);
    setPhase("exit");
    window.setTimeout(() => void showNext(), 240);
  }, [showNext]);

  const onAppear = (a: Appearance) => {
    // Previews are user-initiated: show them right away instead of queueing.
    if (a.kind === "preview") {
      queue.current = queue.current.filter((q) => q.kind !== "preview");
      if (active.current && current) {
        // A reminder that was showing comes back after the preview.
        if (current.kind === "scheduled") queue.current.unshift(current);
        if (leaving.current) {
          queue.current.unshift(a); // already exiting: shows right after
          return;
        }
        // Swap in place (no exit/enter); the visit timer restarts with the new appearance.
        void loadMascotFor(a.mascotId)
          .then((m) => m && present(a, m))
          .catch(() => {});
        return;
      }
    }
    queue.current.push(a);
    if (!active.current) {
      active.current = true;
      void showNext();
    }
  };
  const onHide = () => {
    queue.current = [];
    active.current = false;
    leaving.current = false;
    window.clearTimeout(timer.current);
    setCurrent(null);
    setPhase("hidden");
  };

  // Report "ready" only after the listeners exist; otherwise the first
  // appearance sent to a freshly created window would be lost.
  const handlers = useRef({ appear: onAppear, hide: onHide, layout: setCorner });
  handlers.current = { appear: onAppear, hide: onHide, layout: setCorner };
  useEffect(() => {
    let fns: UnlistenFn[] = [];
    let cancelled = false;
    Promise.all([
      listen<Appearance>(EVENTS.mascotAppear, (e) => handlers.current.appear(e.payload)),
      listen(EVENTS.mascotHide, () => handlers.current.hide()),
      listen<string>(EVENTS.mascotLayout, (e) => handlers.current.layout(e.payload)),
    ]).then((list) => {
      if (cancelled) return list.forEach((f) => f());
      fns = list;
      void call("mascot_overlay_ready");
    });
    return () => {
      cancelled = true;
      fns.forEach((f) => f());
    };
  }, []);

  // Auto-dismiss after the appearance's duration; paused while hovered.
  useEffect(() => {
    if (phase !== "shown" || !current || hovered) return;
    timer.current = window.setTimeout(() => {
      // A reminder that leaves without any response becomes a missed reminder.
      if (current.kind === "scheduled" && current.alert && !interacted.current) {
        void call("mascot_overlay_missed", { alert: current.alert });
      }
      leave();
    }, current.durationMs);
    return () => window.clearTimeout(timer.current);
  }, [phase, current, hovered, leave]);

  // Size the OS window to fit the sprite and bubble.
  // Sizes and regions go to Rust in *physical* pixels. devicePixelRatio is the
  // page's real zoom (display scaling × Windows text size), which the OS-level
  // scale factor alone does not capture.
  const dpr = useDevicePixelRatio();
  const scale = settings?.mascot.scale ?? 4;
  const spriteW = (mascot?.width ?? 32) * scale;
  const spriteH = (mascot?.height ?? 32) * scale;
  useEffect(() => {
    void call("mascot_overlay_resize", { width: Math.max(spriteW + 40, 300) * dpr, height: (spriteH + 176) * dpr });
  }, [spriteW, spriteH, dpr]);

  // Report interactive regions so the rest of the window is click-through.
  useLayoutEffect(() => {
    if (phase === "hidden") return;
    const report = () => {
      // Exactly the interactive elements (the ✕ sticks out of the bubble, so it
      // is its own region), with a few pixels of slack, in physical pixels.
      const PAD = 4;
      const elements: [string, HTMLElement | null][] = [
        ["sprite", spriteRef.current],
        ["bubble", bubbleRef.current],
        ["close", closeRef.current],
      ];
      const rects = elements.flatMap(([label, el]) => {
        if (!el) return [];
        const r = el.getBoundingClientRect();
        return [
          {
            label,
            x: Math.round((r.x - PAD) * dpr),
            y: Math.round((r.y - PAD) * dpr),
            w: Math.round((r.width + 2 * PAD) * dpr),
            h: Math.round((r.height + 2 * PAD) * dpr),
          },
        ];
      });
      // Only tell Rust when something actually moved (resize observers and
      // re-renders fire far more often than the layout changes).
      const key = JSON.stringify(rects);
      if (key === lastRegions.current) return;
      lastRegions.current = key;
      void call("mascot_overlay_hit_regions", { rects });
    };
    report();
    // Re-measure once the entrance transition has settled.
    const settle = window.setTimeout(report, 360);
    const ro = new ResizeObserver(report);
    [spriteRef.current, bubbleRef.current, closeRef.current].forEach((el) => el && ro.observe(el));
    return () => {
      window.clearTimeout(settle);
      ro.disconnect();
    };
  }, [phase, current, mascot, scale, dpr]);

  const top = corner.startsWith("top");
  const left = corner.endsWith("left");

  const onSpriteClick = () => {
    interacted.current = true;
    if (!mascot || !current) return;
    play("click");
    if (settings?.mascot.sound.clicks) sfx("click");
    const lines = mascot.messages.click?.length ? mascot.messages.click : CLICK_LINES;
    setCurrent({ ...current, message: pick(lines) ?? "Hi!", alert: current.alert, durationMs: Math.max(4000, current.durationMs / 2) });
  };

  const dismiss = () => {
    interacted.current = true;
    if (settings?.mascot.sound.clicks) sfx("dismiss");
    if (current) void call("mascot_overlay_dismissed", { kind: current.kind });
    if (current?.alert) void call("mascot_overlay_action", { action: "dismiss", alert: current.alert });
    leave();
  };

  const act = (action: "done" | "snooze" | "open") => {
    interacted.current = true;
    if (!current) return;
    // For "done", the backend queues a celebration appearance right after this one.
    void call("mascot_overlay_action", { action, alert: current.alert });
    leave();
  };

  if (!current || !mascot || phase === "hidden") return null;

  const visible = phase === "shown";
  const animId = resolveAnimation(mascot, event);

  return (
    <div
      className={cn("flex h-screen w-screen flex-col p-3", top ? "justify-start" : "justify-end", left ? "items-start" : "items-end")}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        className={cn("flex flex-col gap-2 transition-[opacity,transform] duration-300", top ? "flex-col-reverse" : "flex-col", left ? "items-start" : "items-end")}
        style={{
          opacity: visible ? 1 : 0,
          transform: visible ? "none" : `translateY(${top ? -18 : 18}px) scale(0.92)`,
          transitionTimingFunction: visible ? "cubic-bezier(0.34, 1.56, 0.64, 1)" : "cubic-bezier(0.4, 0, 1, 1)",
          transformOrigin: `${left ? "left" : "right"} ${top ? "top" : "bottom"}`,
        }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <div ref={bubbleRef} className="max-w-[300px]">
          <SpeechBubble
            key={current.message}
            message={current.message}
            alert={current.alert}
            tail={left ? "left" : "right"}
            tailUp={top}
            closeRef={closeRef}
            onAction={act}
            onClose={dismiss}
          />
        </div>
        <div
          ref={spriteRef}
          className="cursor-pointer select-none"
          style={{ marginInline: 8 }}
          onClick={onSpriteClick}
          onDoubleClick={() => act("open")}
          onContextMenu={(e) => {
            e.preventDefault();
            dismiss();
          }}
          title="Click me · double-click to open TickBit · right-click to dismiss"
        >
          <SpriteCanvas mascot={mascot} animationId={animId} scale={scale} restartKey={eventNonce} onEnd={() => event !== "idle" && play("idle")} />
        </div>
      </div>
    </div>
  );
}
