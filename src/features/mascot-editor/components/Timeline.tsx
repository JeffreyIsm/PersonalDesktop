import { useEffect, useRef } from "react";
import { Copy, Pause, Play, Plus, Trash2 } from "lucide-react";
import { currentAnim, ops, useEditor } from "../editorStore";
import { frameToCanvas, drawCrisp } from "@/features/mascots/engine/render";
import type { Frame, Mascot } from "@/features/mascots/engine/model";
import { IconButton } from "@/shared/ui/primitives";
import { SortableList } from "@/shared/ui/SortableList";
import { cn } from "@/shared/lib/cn";

function Thumb({ mascot, frame }: { mascot: Mascot; frame: Frame }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawCrisp(ref.current, frameToCanvas(mascot, frame), mascot.width, mascot.height);
  }, [mascot, frame]);
  const s = Math.max(1, Math.floor(44 / Math.max(mascot.width, mascot.height)));
  return <canvas ref={ref} width={mascot.width * s} height={mascot.height * s} className="pixelated" />;
}

export function Timeline({ playing, onTogglePlay }: { playing: boolean; onTogglePlay: () => void }) {
  const { mascot, animId, frameIndex, apply, set } = useEditor();
  if (!mascot) return null;
  const anim = currentAnim(mascot, animId);
  if (!anim) return null;
  const frame = anim.frames[frameIndex];
  const total = anim.frames.reduce((s, f) => s + f.duration, 0) / anim.speed;

  return (
    <div className="flex shrink-0 flex-col gap-2 border-t border-line bg-surface px-3 py-2.5">
      <div className="flex items-center gap-2 text-[12px]">
        <IconButton label={playing ? "Pause preview (Space)" : "Play preview (Space)"} size="sm" onClick={onTogglePlay}>
          {playing ? <Pause size={13} /> : <Play size={13} />}
        </IconButton>
        <span className="font-medium">{anim.name}</span>
        <span className="text-faint">
          Frame {frameIndex + 1}/{anim.frames.length} · {(total / 1000).toFixed(2)}s {anim.loop ? "loop" : "once"}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <label className="flex items-center gap-1.5 text-muted">
            Duration
            <input
              type="number"
              min={16}
              max={10000}
              step={10}
              value={frame?.duration ?? 100}
              onChange={(e) => apply(ops.setDuration(anim.id, frameIndex, Number(e.target.value) || 100))}
              className="h-6 w-16 rounded-md border border-line bg-surface px-1.5 text-fg outline-none focus:border-accent/60"
            />
            ms
          </label>
          <button
            className="h-6 rounded-md px-1.5 text-faint hover:bg-surface-2 hover:text-fg"
            title="Apply this duration to every frame"
            onClick={() => frame && apply(ops.setAllDurations(anim.id, frame.duration))}
          >
            Apply to all
          </button>
          <span className="mx-1 h-4 w-px bg-line" />
          <IconButton label="Add frame" size="sm" onClick={() => { apply(ops.addFrame(anim.id, frameIndex)); set({ frameIndex: frameIndex + 1 }); }}>
            <Plus size={13} />
          </IconButton>
          <IconButton label="Duplicate frame (Ctrl+D)" size="sm" onClick={() => { apply(ops.duplicateFrame(anim.id, frameIndex)); set({ frameIndex: frameIndex + 1 }); }}>
            <Copy size={13} />
          </IconButton>
          <IconButton label="Delete frame" size="sm" disabled={anim.frames.length <= 1} onClick={() => apply(ops.deleteFrame(anim.id, frameIndex))}>
            <Trash2 size={13} />
          </IconButton>
        </div>
      </div>
      <div className="overflow-x-auto pb-1">
        <SortableList
          axis="x"
          gap={6}
          items={anim.frames}
          onReorder={(ids) => {
            const movedId = anim.frames[frameIndex]?.id;
            apply(ops.reorderFrames(anim.id, ids));
            const ni = ids.indexOf(movedId ?? "");
            if (ni >= 0) set({ frameIndex: ni });
          }}
          renderItem={(f, h) => {
            const i = anim.frames.indexOf(f);
            return (
              <button
                onPointerDown={(e) => {
                  set({ frameIndex: i });
                  h.onPointerDown(e);
                }}
                className={cn(
                  "checker relative flex size-[60px] shrink-0 items-center justify-center rounded-lg border-2 transition-colors",
                  i === frameIndex ? "border-accent" : "border-transparent hover:border-line-strong",
                  h.dragging && "shadow-lg",
                )}
              >
                <Thumb mascot={mascot} frame={f} />
                <span className="absolute bottom-0.5 right-1 rounded bg-black/55 px-1 text-[9.5px] font-medium text-white tabular-nums">{i + 1}</span>
              </button>
            );
          }}
        />
      </div>
    </div>
  );
}
