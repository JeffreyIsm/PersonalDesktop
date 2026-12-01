import { useEffect, useMemo, useRef } from "react";
import type { Mascot } from "../engine/model";
import { frameAt } from "../engine/player";
import { drawCrisp, frameToCanvas } from "../engine/render";
import { cn } from "@/shared/lib/cn";
import { crispScale, useDevicePixelRatio } from "@/shared/hooks/useDevicePixelRatio";

/**
 * Plays one animation of a decoded mascot at an integer scale, pixel-perfect.
 * Frames are pre-rendered once per (mascot, animation) and blitted per tick.
 */
export function SpriteCanvas({
  mascot,
  animationId,
  scale = 4,
  playing = true,
  restartKey,
  onEnd,
  className,
}: {
  mascot: Mascot;
  animationId: string;
  scale?: number;
  playing?: boolean;
  /** Change to restart the animation from frame 0. */
  restartKey?: unknown;
  onEnd?: () => void;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dpr = useDevicePixelRatio();
  const { device, css } = crispScale(scale, dpr);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  const anim = mascot.animations.find((a) => a.id === animationId) ?? mascot.animations[0];
  const frames = useMemo(() => (anim ? anim.frames.map((f) => frameToCanvas(mascot, f)) : []), [mascot, anim]);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !anim || frames.length === 0) return;
    const timeline = { durations: anim.frames.map((f) => f.duration), speed: anim.speed, loop: anim.loop };
    let raf = 0;
    let last = -1;
    let ended = false;
    const start = performance.now();
    const draw = (now: number) => {
      const state = playing ? frameAt(timeline, now - start) : { index: 0, done: false };
      if (state.index !== last) {
        drawCrisp(el, frames[state.index]!, mascot.width, mascot.height);
        last = state.index;
      }
      if (state.done && !ended) {
        ended = true;
        onEndRef.current?.();
      }
      if (playing && !state.done) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [anim, frames, playing, mascot.width, mascot.height, restartKey, device]);

  return (
    <canvas
      ref={canvas}
      width={mascot.width * device}
      height={mascot.height * device}
      className={cn("pixelated block", className)}
      style={{ width: mascot.width * css, height: mascot.height * css }}
    />
  );
}
