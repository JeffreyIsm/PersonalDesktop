import { useState } from "react";
import { Copy, Plus, Repeat, Repeat1, Trash2 } from "lucide-react";
import { ops, useEditor } from "../editorStore";
import { MASCOT_EVENTS } from "@/features/mascots/engine/format";
import { IconButton } from "@/shared/ui/primitives";
import { cn } from "@/shared/lib/cn";

export const SUGGESTED = ["Idle", "Happy", "Excited", "Thinking", "Confused", "Sleepy", "Sad", "Encouraging", "Celebrating", "Reminding"];

export function AnimationsPanel() {
  const { mascot, animId, apply, set } = useEditor();
  const [renaming, setRenaming] = useState<string | null>(null);
  if (!mascot) return null;

  const usedBy = (id: string) =>
    Object.entries(mascot.events)
      .filter(([, v]) => v === id)
      .map(([k]) => MASCOT_EVENTS.find((e) => e.key === k)?.label ?? k);

  const add = (name: string, copy?: string) => {
    apply(ops.addAnimation(name, copy));
    const latest = useEditor.getState().mascot?.animations.at(-1);
    if (latest) set({ animId: latest.id, frameIndex: 0 });
  };
  const missing = SUGGESTED.filter((n) => !mascot.animations.some((a) => a.name.toLowerCase() === n.toLowerCase()));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between px-3 pb-1.5 pt-3">
        <h3 className="text-[11px] font-semibold tracking-[0.08em] text-faint uppercase">Animations</h3>
        <IconButton label="New animation" size="sm" onClick={() => add(`Animation ${mascot.animations.length + 1}`)}>
          <Plus size={13} />
        </IconButton>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-2">
        {mascot.animations.map((a) => {
          const on = a.id === animId;
          const uses = usedBy(a.id);
          return (
            <div
              key={a.id}
              onClick={() => set({ animId: a.id, frameIndex: 0 })}
              onDoubleClick={() => setRenaming(a.id)}
              className={cn("group mb-0.5 flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5", on ? "bg-surface-3" : "hover:bg-surface-2")}
            >
              {a.loop ? <Repeat size={12} className="shrink-0 text-faint" /> : <Repeat1 size={12} className="shrink-0 text-faint" />}
              <div className="min-w-0 flex-1">
                {renaming === a.id ? (
                  <input
                    autoFocus
                    defaultValue={a.name}
                    onBlur={(e) => {
                      if (e.target.value.trim()) apply(ops.updateAnimation(a.id, { name: e.target.value.trim().slice(0, 40) }));
                      setRenaming(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      if (e.key === "Escape") setRenaming(null);
                    }}
                    className="w-full rounded bg-surface px-1 text-[12.5px] outline-none ring-1 ring-accent/60"
                  />
                ) : (
                  <p className="truncate text-[12.5px] font-medium">{a.name}</p>
                )}
                <p className="truncate text-[10.5px] text-faint">
                  {a.frames.length}f{uses.length ? ` · ${uses.join(", ")}` : ""}
                </p>
              </div>
              <div className="flex opacity-0 group-hover:opacity-100">
                <IconButton label="Duplicate animation" size="sm" onClick={(e) => { e.stopPropagation(); add(`${a.name} copy`, a.id); }}>
                  <Copy size={11} />
                </IconButton>
                <IconButton
                  label="Delete animation"
                  size="sm"
                  disabled={mascot.animations.length <= 1}
                  onClick={(e) => {
                    e.stopPropagation();
                    apply(ops.deleteAnimation(a.id));
                  }}
                >
                  <Trash2 size={11} />
                </IconButton>
              </div>
            </div>
          );
        })}
        {missing.length > 0 && (
          <div className="mt-3 px-1">
            <p className="mb-1.5 text-[10.5px] font-medium tracking-wide text-faint uppercase">Add an expression</p>
            <div className="flex flex-wrap gap-1">
              {missing.map((n) => (
                <button key={n} onClick={() => add(n)} className="h-6 rounded-md border border-dashed border-line-strong px-1.5 text-[11px] text-muted hover:bg-surface-2 hover:text-fg">
                  + {n}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
