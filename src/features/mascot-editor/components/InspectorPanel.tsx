import { useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { currentAnim, ops, useEditor } from "../editorStore";
import { SpriteCanvas } from "@/features/mascots/components/SpriteCanvas";
import { CANVAS_SIZES, MASCOT_EVENTS, resolveAnimation } from "@/features/mascots/engine/format";
import { Button, Field, IconButton, Input, Segmented, Select, Textarea, Toggle } from "@/shared/ui/primitives";
import { cn } from "@/shared/lib/cn";

type Tab = "draw" | "behavior" | "details";

export function InspectorPanel({ playing }: { playing: boolean }) {
  const [tab, setTab] = useState<Tab>("draw");
  const [previewEvent, setPreviewEvent] = useState<string | null>(null);
  const { mascot, animId } = useEditor();
  if (!mascot) return null;
  const anim = currentAnim(mascot, animId);
  const previewAnim = previewEvent ? resolveAnimation(mascot, previewEvent) : animId;
  const scale = Math.max(1, Math.floor(150 / Math.max(mascot.width, mascot.height)));

  return (
    <aside className="flex w-[290px] shrink-0 flex-col border-l border-line">
      <div className="checker relative flex h-[190px] shrink-0 items-center justify-center border-b border-line">
        <SpriteCanvas mascot={mascot} animationId={previewAnim} scale={scale} playing={playing} restartKey={`${previewAnim}-${previewEvent}`} onEnd={() => previewEvent && setPreviewEvent(null)} />
        <span className="absolute left-2 top-2 rounded bg-black/50 px-1.5 py-0.5 text-[10.5px] font-medium text-white">
          {previewEvent ? `Event: ${MASCOT_EVENTS.find((e) => e.key === previewEvent)?.label}` : "Live preview"}
        </span>
      </div>
      {anim && (
        <div className="flex shrink-0 items-center gap-3 border-b border-line px-3 py-2 text-[12px]">
          <label className="flex items-center gap-1.5 text-muted">
            <Toggle checked={anim.loop} onChange={(v) => useEditor.getState().apply(ops.updateAnimation(anim.id, { loop: v }))} label="Loop" />
            Loop
          </label>
          <label className="flex flex-1 items-center gap-1.5 text-muted">
            Speed
            <input
              type="range"
              min={0.25}
              max={3}
              step={0.25}
              value={anim.speed}
              onChange={(e) => useEditor.getState().apply(ops.updateAnimation(anim.id, { speed: Number(e.target.value) }))}
              className="min-w-0 flex-1 accent-[var(--accent)]"
            />
            <span className="w-8 text-right tabular-nums text-fg">{anim.speed}×</span>
          </label>
        </div>
      )}
      <div className="shrink-0 px-3 pt-2.5">
        <Segmented
          value={tab}
          onChange={setTab}
          className="w-full [&>button]:flex-1"
          options={[
            { value: "draw", label: "Draw" },
            { value: "behavior", label: "Behavior" },
            { value: "details", label: "Details" },
          ]}
        />
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {tab === "draw" && <DrawTab />}
        {tab === "behavior" && <BehaviorTab onPreview={setPreviewEvent} />}
        {tab === "details" && <DetailsTab />}
      </div>
    </aside>
  );
}

function DrawTab() {
  const { mascot, color, layerId, apply, set } = useEditor();
  const [editing, setEditing] = useState(false);
  if (!mascot) return null;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-[0.08em] text-faint uppercase">Palette</span>
          <label className="relative flex size-6 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-fg" title="Add color">
            <Plus size={13} />
            <input
              type="color"
              className="absolute inset-0 cursor-pointer opacity-0"
              onChange={(e) => {
                apply(ops.addColor(e.target.value));
                set({ color: useEditor.getState().mascot!.palette.length - 1 });
              }}
            />
          </label>
        </div>
        <div className="grid grid-cols-8 gap-1">
          {mascot.palette.map((c, i) => (
            <button
              key={i}
              title={i === 0 ? "Transparent (eraser)" : c}
              onClick={() => set({ color: i, tool: i === 0 ? "eraser" : "pencil" })}
              onDoubleClick={() => i > 0 && setEditing(true)}
              className={cn("aspect-square rounded-md border transition-transform", i === color ? "scale-110 border-fg ring-1 ring-fg" : "border-line hover:scale-105", i === 0 && "checker")}
              style={i === 0 ? undefined : { background: c }}
            />
          ))}
        </div>
        {color > 0 && (
          <div className="mt-2 flex items-center gap-2">
            <label className="relative size-7 shrink-0 overflow-hidden rounded-md border border-line" style={{ background: mascot.palette[color] }}>
              <input
                type="color"
                value={(mascot.palette[color] ?? "#000000").slice(0, 7)}
                onChange={(e) => apply(ops.setColor(color, e.target.value))}
                className="absolute inset-0 cursor-pointer opacity-0"
              />
            </label>
            <Input
              key={`${color}-${editing}`}
              defaultValue={mascot.palette[color]}
              onBlur={(e) => /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(e.target.value) && apply(ops.setColor(color, e.target.value))}
              className="h-7 font-mono text-[12px]"
            />
          </div>
        )}
        <p className="mt-1.5 text-[11px] text-faint">Changing a color recolors every pixel that uses it.</p>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold tracking-[0.08em] text-faint uppercase">Layers</span>
          <IconButton label="Add layer" size="sm" onClick={() => apply(ops.addLayer())}>
            <Plus size={13} />
          </IconButton>
        </div>
        <div className="flex flex-col-reverse gap-0.5">
          {mascot.layers.map((l, i) => (
            <div
              key={l.id}
              onClick={() => set({ layerId: l.id })}
              className={cn("group flex cursor-pointer items-center gap-1 rounded-lg px-1.5 py-1", l.id === layerId ? "bg-surface-3" : "hover:bg-surface-2")}
            >
              <IconButton label={l.visible ? "Hide layer" : "Show layer"} size="sm" onClick={(e) => { e.stopPropagation(); apply(ops.updateLayer(l.id, { visible: !l.visible })); }}>
                {l.visible ? <Eye size={12} /> : <EyeOff size={12} />}
              </IconButton>
              <input
                value={l.name}
                onChange={(e) => apply(ops.updateLayer(l.id, { name: e.target.value.slice(0, 40) || "Layer" }))}
                className={cn("min-w-0 flex-1 bg-transparent text-[12.5px] outline-none", !l.visible && "text-faint")}
              />
              <div className="flex opacity-0 group-hover:opacity-100">
                <IconButton label="Move up" size="sm" disabled={i === mascot.layers.length - 1} onClick={(e) => { e.stopPropagation(); apply(ops.moveLayer(l.id, 1)); }}>
                  <ArrowUp size={11} />
                </IconButton>
                <IconButton label="Move down" size="sm" disabled={i === 0} onClick={(e) => { e.stopPropagation(); apply(ops.moveLayer(l.id, -1)); }}>
                  <ArrowDown size={11} />
                </IconButton>
                <IconButton label="Delete layer" size="sm" disabled={mascot.layers.length <= 1} onClick={(e) => { e.stopPropagation(); apply(ops.deleteLayer(l.id)); }}>
                  <Trash2 size={11} />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
        {(() => {
          const l = mascot.layers.find((x) => x.id === layerId);
          return l ? (
            <label className="mt-2 flex items-center gap-2 text-[12px] text-muted">
              Opacity
              <input type="range" min={0} max={1} step={0.05} value={l.opacity} onChange={(e) => apply(ops.updateLayer(l.id, { opacity: Number(e.target.value) }))} className="flex-1 accent-[var(--accent)]" />
              <span className="w-9 text-right tabular-nums">{Math.round(l.opacity * 100)}%</span>
            </label>
          ) : null;
        })()}
      </div>
    </div>
  );
}

function BehaviorTab({ onPreview }: { onPreview: (key: string) => void }) {
  const { mascot, apply } = useEditor();
  const [voiceKey, setVoiceKey] = useState("click");
  if (!mascot) return null;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="mb-1 text-[11px] font-semibold tracking-[0.08em] text-faint uppercase">Event → animation</p>
        <p className="mb-2 text-[11.5px] text-faint">Pick which animation plays for each moment. Unmapped events fall back sensibly.</p>
        <div className="flex flex-col gap-1.5">
          {MASCOT_EVENTS.map((e) => (
            <div key={e.key} className="flex items-center gap-2">
              <button className="w-[92px] shrink-0 truncate text-left text-[12px] text-muted hover:text-fg" title={`${e.description} · click to preview`} onClick={() => onPreview(e.key)}>
                {e.label}
              </button>
              <Select value={mascot.events[e.key] ?? ""} onChange={(ev) => apply(ops.setEvent(e.key, ev.target.value || null))} className="h-7 text-[12px]">
                <option value="">Auto ({mascot.animations.find((a) => a.id === resolveAnimation({ ...mascot, events: { ...mascot.events, [e.key]: "" } }, e.key))?.name ?? "–"})</option>
                {mascot.animations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </div>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1 text-[11px] font-semibold tracking-[0.08em] text-faint uppercase">Voice lines</p>
        <p className="mb-2 text-[11.5px] text-faint">Optional lines this mascot says. One per line.</p>
        <Select value={voiceKey} onChange={(e) => setVoiceKey(e.target.value)} className="mb-1.5 h-7 text-[12px]">
          {MASCOT_EVENTS.filter((e) => ["click", "taskCompleted", "routineCompleted", "random"].includes(e.key)).map((e) => (
            <option key={e.key} value={e.key}>
              {e.label}
            </option>
          ))}
        </Select>
        <Textarea
          key={voiceKey}
          rows={4}
          defaultValue={(mascot.messages[voiceKey] ?? []).join("\n")}
          onBlur={(e) => apply(ops.setMessages(voiceKey, e.target.value.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 30)))}
          placeholder="Hehe, that tickles!"
          className="text-[12.5px]"
        />
      </div>
    </div>
  );
}

function DetailsTab() {
  const { mascot, apply } = useEditor();
  const [size, setSize] = useState<number | null>(null);
  if (!mascot) return null;
  return (
    <div className="flex flex-col gap-3.5">
      <Field label="Name">
        <Input value={mascot.name} onChange={(e) => apply(ops.setMeta({ name: e.target.value.slice(0, 60) }))} />
      </Field>
      <Field label="Description">
        <Textarea rows={2} value={mascot.description} onChange={(e) => apply(ops.setMeta({ description: e.target.value.slice(0, 500) }))} />
      </Field>
      <Field label="Author">
        <Input value={mascot.author} onChange={(e) => apply(ops.setMeta({ author: e.target.value.slice(0, 60) }))} />
      </Field>
      <Field label={`Canvas · ${mascot.width}×${mascot.height}`} hint="Resizing keeps art centered; growing adds empty space, shrinking crops edges.">
        <div className="flex items-center gap-2">
          <Select value={size ?? mascot.width} onChange={(e) => setSize(Number(e.target.value))} className="h-7">
            {[...new Set([...CANVAS_SIZES, mascot.width])].sort((a, b) => a - b).map((s) => (
              <option key={s} value={s}>
                {s}×{s}
              </option>
            ))}
          </Select>
          <Button size="sm" disabled={!size || size === mascot.width} onClick={() => size && apply(ops.resize(size, size))}>
            Resize
          </Button>
        </div>
      </Field>
      <p className="text-[11px] text-faint">Format: tickbit.mascot v{mascot.formatVersion}</p>
    </div>
  );
}
