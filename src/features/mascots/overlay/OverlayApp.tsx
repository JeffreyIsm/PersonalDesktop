import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { call } from "@/shared/api/ipc";
import { EVENTS, useDataChanged, useTauriEvent } from "@/shared/api/events";
import { cn } from "@/shared/lib/cn";
import type { Appearance, AppSettings } from "@/shared/types";
import { SpriteCanvas } from "../components/SpriteCanvas";
import { resolveAnimation, type MascotProject } from "../engine/format";
import { decodeMascot, type Mascot } from "../engine/model";
import { SpeechBubble } from "./SpeechBubble";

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
  const queue = useRef<Appearance[]>([]);
  const cache = useRef(new Map<string, Mascot>());
  const spriteRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const active = useRef(false);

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
    void call("mascot_overlay_ready");
  }, [loadSettings]);
  useDataChanged(["settings"], () => {
    cache.current.delete("__active__");
    void loadSettings();
  });
  useDataChanged(["mascots"], () => cache.current.clear());

  const play = useCallback((ev: string) => {
    setEvent(ev);
    setEventNonce((n) => n + 1);
  }, []);

  const showNext = useCallback(async () => {
    const next = queue.current.shift();
    if (!next) {
      active.current = false;
      setCurrent(null);
      setPhase("hidden");
      void call("mascot_overlay_hit_regions", { rects: [] });
      void call("mascot_overlay_done");
      return;
    }
    const m = await loadMascotFor(next.mascotId).catch(() => null);
    if (!m) return showNext();
    setMascot(m);
    setCurrent(next);
    play(next.event);
    setPhase("enter");
    requestAnimationFrame(() => requestAnimationFrame(() => setPhase("shown")));
  }, [loadMascotFor, play]);

  const leave = useCallback(() => {
    window.clearTimeout(timer.current);
    setPhase("exit");
    window.setTimeout(() => void showNext(), 240);
  }, [showNext]);

  useTauriEvent<Appearance>(EVENTS.mascotAppear, (a) => {
    queue.current.push(a);
    if (!active.current) {
      active.current = true;
      void showNext();
    }
  });
  useTauriEvent(EVENTS.mascotHide, () => {
    queue.current = [];
    active.current = false;
    window.clearTimeout(timer.current);
    setCurrent(null);
    setPhase("hidden");
  });

  // Auto-dismiss after the appearance's duration; paused while hovered.
  useEffect(() => {
    if (phase !== "shown" || !current || hovered) return;
    timer.current = window.setTimeout(leave, current.durationMs);
    return () => window.clearTimeout(timer.current);
  }, [phase, current, hovered, leave]);

  // Size the OS window to fit the sprite and bubble.
  const scale = settings?.mascot.scale ?? 4;
  const spriteW = (mascot?.width ?? 32) * scale;
  const spriteH = (mascot?.height ?? 32) * scale;
  useEffect(() => {
    void call("mascot_overlay_resize", { width: Math.max(spriteW + 40, 300), height: spriteH + 176 });
  }, [spriteW, spriteH]);

  // Report interactive regions so the rest of the window is click-through.
  useLayoutEffect(() => {
    if (phase === "hidden") return;
    const report = () => {
      const rects = [spriteRef.current, bubbleRef.current]
        .filter((el): el is HTMLDivElement => !!el)
        .map((el) => el.getBoundingClientRect())
        .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }));
      void call("mascot_overlay_hit_regions", { rects });
    };
    report();
    // Re-measure once the entrance transition has settled.
    const settle = window.setTimeout(report, 360);
    const ro = new ResizeObserver(report);
    [spriteRef.current, bubbleRef.current].forEach((el) => el && ro.observe(el));
    return () => {
      window.clearTimeout(settle);
      ro.disconnect();
    };
  }, [phase, current, mascot, scale]);

  const position = settings?.mascot.position ?? "bottom-right";
  const top = position.startsWith("top");
  const left = position.endsWith("left");

  const onSpriteClick = () => {
    if (!mascot || !current) return;
    play("click");
    const lines = mascot.messages.click?.length ? mascot.messages.click : CLICK_LINES;
    setCurrent({ ...current, message: pick(lines) ?? "Hi!", alert: current.alert, durationMs: Math.max(4000, current.durationMs / 2) });
  };

  const dismiss = () => {
    if (current) void call("mascot_overlay_dismissed", { kind: current.kind });
    if (current?.alert) void call("mascot_overlay_action", { action: "dismiss", alert: current.alert });
    leave();
  };

  const act = (action: "done" | "snooze" | "open") => {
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
          title="Click me · double-click to open Daybit · right-click to dismiss"
        >
          <SpriteCanvas mascot={mascot} animationId={animId} scale={scale} restartKey={eventNonce} onEnd={() => event !== "idle" && play("idle")} />
        </div>
      </div>
    </div>
  );
}
