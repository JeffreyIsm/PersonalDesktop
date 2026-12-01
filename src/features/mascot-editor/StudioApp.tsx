import { useCallback, useEffect, useState, type ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Brush, Eraser, FlipHorizontal2, Grid3x3, Layers2, MonitorUp, PaintBucket, Pipette, Plus, Redo2, Save, SplitSquareHorizontal, Undo2, Upload, Download, ZoomIn, ZoomOut, Trash2,
} from "lucide-react";
import { currentAnim, newMascot, ops, useEditor } from "./editorStore";
import { AnimationsPanel } from "./components/AnimationsPanel";
import { EditorCanvas } from "./components/EditorCanvas";
import { InspectorPanel } from "./components/InspectorPanel";
import { Timeline } from "./components/Timeline";
import type { Tool } from "./tools";
import { mascotsApi } from "@/features/mascots/api";
import { CANVAS_SIZES, type MascotMeta } from "@/features/mascots/engine/format";
import { decodeMascot, encodeMascot } from "@/features/mascots/engine/model";
import { useSettingsSync } from "@/features/settings/store";
import { errorMessage } from "@/shared/api/ipc";
import { EVENTS, useTauriEvent } from "@/shared/api/events";
import { useQuery } from "@/shared/hooks/useQuery";
import { Button, Field, IconButton, Input, Segmented } from "@/shared/ui/primitives";
import { Sheet } from "@/shared/ui/Sheet";
import { ResizeHandles, Titlebar } from "@/shared/ui/Titlebar";
import { Toaster, toast } from "@/shared/ui/toast";
import { cn } from "@/shared/lib/cn";

const TOOLS: { id: Tool; label: string; key: string; icon: ReactNode }[] = [
  { id: "pencil", label: "Pencil", key: "B", icon: <Brush size={15} /> },
  { id: "eraser", label: "Eraser", key: "E", icon: <Eraser size={15} /> },
  { id: "fill", label: "Fill", key: "G", icon: <PaintBucket size={15} /> },
  { id: "picker", label: "Eyedropper (or Alt+click)", key: "I", icon: <Pipette size={15} /> },
];

export function StudioApp() {
  useSettingsSync();
  const ed = useEditor();
  const { mascot, saved, past, future, tool, mirror, grid, onion, zoom, animId, frameIndex, layerId } = ed;
  const library = useQuery(mascotsApi.list, ["mascots"]);
  const [playing, setPlaying] = useState(true);
  const [newOpen, setNewOpen] = useState(false);
  const [confirm, setConfirm] = useState<{ action: () => void } | null>(null);
  const dirty = !!mascot && mascot !== saved;

  const open = useCallback(async (id: string) => {
    try {
      useEditor.getState().load(decodeMascot(await mascotsApi.get(id)));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }, []);

  const guard = (action: () => void) => (useEditor.getState().mascot !== useEditor.getState().saved && useEditor.getState().mascot ? setConfirm({ action }) : action());

  // Initial mascot: ?mascot=<id>, else first in library, else prompt to create.
  useEffect(() => {
    const id = new URLSearchParams(location.search).get("mascot");
    if (id) void open(id);
  }, [open]);
  useEffect(() => {
    if (!mascot && library.data && !new URLSearchParams(location.search).get("mascot")) {
      if (library.data[0]) void open(library.data[0].id);
      else setNewOpen(true);
    }
  }, [library.data, mascot, open]);
  useTauriEvent<string | null>(EVENTS.studioOpen, (id) => id && guard(() => void open(id)));

  const save = useCallback(async () => {
    const m = useEditor.getState().mascot;
    if (!m) return;
    try {
      await mascotsApi.save(encodeMascot(m));
      useEditor.getState().markSaved(m);
      toast.success("Saved");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }, []);

  const close = () => guard(() => void getCurrentWindow().destroy());

  // OS-level close (Alt+F4 / Cmd+W) also respects unsaved work.
  useEffect(() => {
    const un = getCurrentWindow().onCloseRequested((e) => {
      const s = useEditor.getState();
      if (s.mascot && s.mascot !== s.saved) {
        e.preventDefault();
        setConfirm({ action: () => void getCurrentWindow().destroy() });
      }
    });
    return () => void un.then((f) => f());
  }, []);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input,textarea,select")) return;
      const s = useEditor.getState();
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === "s") return e.preventDefault(), void save();
      if (mod && k === "z" && !e.shiftKey) return e.preventDefault(), s.undo();
      if (mod && (k === "y" || (k === "z" && e.shiftKey))) return e.preventDefault(), s.redo();
      if (!s.mascot) return;
      const anim = currentAnim(s.mascot, s.animId);
      if (mod && k === "d" && anim) return e.preventDefault(), s.apply(ops.duplicateFrame(anim.id, s.frameIndex)), s.set({ frameIndex: s.frameIndex + 1 });
      if (mod) return;
      const tool = TOOLS.find((x) => x.key.toLowerCase() === k);
      if (tool) return s.set({ tool: tool.id });
      if (k === "m") return s.set({ mirror: !s.mirror });
      if (k === "o") return s.set({ onion: !s.onion });
      if (k === " ") return e.preventDefault(), setPlaying((p) => !p);
      if (anim && (k === "," || k === "arrowleft")) return s.set({ frameIndex: (s.frameIndex - 1 + anim.frames.length) % anim.frames.length });
      if (anim && (k === "." || k === "arrowright")) return s.set({ frameIndex: (s.frameIndex + 1) % anim.frames.length });
      if (k === "=" || k === "+") return s.set({ zoom: Math.min(40, s.zoom + 2) });
      if (k === "-") return s.set({ zoom: Math.max(2, s.zoom - 2) });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  const anim = mascot ? currentAnim(mascot, animId) : undefined;
  const nudge = (dx: number, dy: number) => anim && ed.apply(ops.transformCel(anim.id, frameIndex, layerId, [dx, dy]));

  return (
    <div className="flex h-full flex-col bg-bg text-fg">
      <ResizeHandles />
      <Titlebar
        maximizable
        onClose={close}
        className="border-b border-line"
        left={<span className="pl-1 font-pixel text-[15px] text-accent">studio</span>}
        title={
          <div className="flex items-center gap-2">
            <select
              value={mascot?.id ?? ""}
              onChange={(e) => {
                const id = e.target.value;
                guard(() => void open(id));
              }}
              className="h-7 max-w-[220px] rounded-lg border border-line bg-surface px-2 text-[12.5px] font-medium outline-none"
              data-no-drag
            >
              {mascot && !library.data?.some((m) => m.id === mascot.id) && <option value={mascot.id}>{mascot.name} (unsaved)</option>}
              {(library.data ?? []).map((m: MascotMeta) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            {dirty && <span className="size-1.5 rounded-full bg-accent" title="Unsaved changes" />}
          </div>
        }
        right={
          <div className="flex items-center gap-1" data-no-drag>
            <Button size="sm" variant="ghost" icon={<Plus size={13} />} onClick={() => guard(() => setNewOpen(true))}>
              New
            </Button>
            <IconButton label="Import mascot" size="sm" onClick={() => mascotsApi.importFromFile().then((m) => m && guard(() => void open(m.id))).catch((e) => toast.error(errorMessage(e)))}>
              <Upload size={13} />
            </IconButton>
            <IconButton
              label="Export mascot"
              size="sm"
              disabled={!mascot || dirty || !library.data?.some((m) => m.id === mascot?.id)}
              onClick={() => mascot && mascotsApi.exportToFile(mascot.id).then((p) => p && toast.success("Exported")).catch((e) => toast.error(errorMessage(e)))}
            >
              <Download size={13} />
            </IconButton>
            <Button
              size="sm"
              variant="ghost"
              icon={<MonitorUp size={13} />}
              disabled={!mascot || dirty}
              title={dirty ? "Save first to preview on the desktop" : "Show on desktop"}
              onClick={() => mascot && mascotsApi.preview("idle", `Hi, I'm ${mascot.name}!`, mascot.id).catch((e) => toast.error(errorMessage(e)))}
            >
              Desktop
            </Button>
            <Button size="sm" variant="primary" icon={<Save size={13} />} disabled={!dirty} onClick={() => void save()}>
              Save
            </Button>
          </div>
        }
      />

      {mascot ? (
        <div className="flex min-h-0 flex-1">
          <aside className="flex w-[220px] shrink-0 flex-col border-r border-line">
            <AnimationsPanel />
          </aside>

          <section className="flex min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center gap-1 border-b border-line px-3 py-1.5">
              {TOOLS.map((t) => (
                <IconButton key={t.id} label={`${t.label} (${t.key})`} active={tool === t.id} onClick={() => ed.set({ tool: t.id })}>
                  {t.icon}
                </IconButton>
              ))}
              <span className="mx-1.5 h-5 w-px bg-line" />
              <IconButton label="Mirror drawing (M)" active={mirror} onClick={() => ed.set({ mirror: !mirror })}>
                <SplitSquareHorizontal size={15} />
              </IconButton>
              <IconButton label="Onion skin (O)" active={onion} onClick={() => ed.set({ onion: !onion })}>
                <Layers2 size={15} />
              </IconButton>
              <IconButton label="Grid" active={grid} onClick={() => ed.set({ grid: !grid })}>
                <Grid3x3 size={15} />
              </IconButton>
              <span className="mx-1.5 h-5 w-px bg-line" />
              <IconButton label="Flip layer horizontally" onClick={() => anim && ed.apply(ops.transformCel(anim.id, frameIndex, layerId, "flip"))}>
                <FlipHorizontal2 size={15} />
              </IconButton>
              <Segmented
                value=""
                onChange={(v: string) => (v === "u" ? nudge(0, -1) : v === "d" ? nudge(0, 1) : v === "l" ? nudge(-1, 0) : nudge(1, 0))}
                options={[
                  { value: "l", label: "←", title: "Nudge layer left" },
                  { value: "u", label: "↑", title: "Nudge layer up" },
                  { value: "d", label: "↓", title: "Nudge layer down" },
                  { value: "r", label: "→", title: "Nudge layer right" },
                ]}
              />
              <IconButton label="Clear layer in this frame" onClick={() => anim && ed.apply(ops.transformCel(anim.id, frameIndex, layerId, "clear"))}>
                <Trash2 size={14} />
              </IconButton>
              <div className="ml-auto flex items-center gap-1">
                <IconButton label="Undo (Ctrl+Z)" disabled={!past.length} onClick={ed.undo}>
                  <Undo2 size={15} />
                </IconButton>
                <IconButton label="Redo (Ctrl+Shift+Z)" disabled={!future.length} onClick={ed.redo}>
                  <Redo2 size={15} />
                </IconButton>
                <span className="mx-1.5 h-5 w-px bg-line" />
                <IconButton label="Zoom out (-)" onClick={() => ed.set({ zoom: Math.max(2, zoom - 2) })}>
                  <ZoomOut size={15} />
                </IconButton>
                <span className="w-9 text-center text-[11.5px] tabular-nums text-muted">{zoom}×</span>
                <IconButton label="Zoom in (+)" onClick={() => ed.set({ zoom: Math.min(40, zoom + 2) })}>
                  <ZoomIn size={15} />
                </IconButton>
              </div>
            </div>
            <div
              className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-8"
              onWheel={(e) => {
                if (e.ctrlKey) {
                  ed.set({ zoom: Math.max(2, Math.min(40, zoom + (e.deltaY < 0 ? 1 : -1))) });
                }
              }}
            >
              <EditorCanvas />
            </div>
            <div className="flex shrink-0 items-center gap-3 px-3 pb-1 text-[11px] text-faint">
              <span>
                Layer: <b className="font-medium text-muted">{mascot.layers.find((l) => l.id === layerId)?.name}</b>
              </span>
              <span>Right-click erases · Alt+click picks · Ctrl+wheel zooms · , . step frames</span>
            </div>
            <Timeline playing={playing} onTogglePlay={() => setPlaying((p) => !p)} />
          </section>

          <InspectorPanel playing={playing} />
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-muted">Loading…</div>
      )}

      <NewMascotDialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreate={(name, size) => {
          useEditor.getState().load(newMascot(name, size), false);
          setNewOpen(false);
        }}
      />
      <Sheet
        open={!!confirm}
        onClose={() => setConfirm(null)}
        title="Unsaved changes"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                const a = confirm?.action;
                useEditor.getState().markSaved();
                setConfirm(null);
                a?.();
              }}
            >
              Discard
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={async () => {
                const a = confirm?.action;
                await save();
                setConfirm(null);
                a?.();
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-muted">Save your changes to {mascot?.name ?? "this mascot"} first?</p>
      </Sheet>
      <Toaster />
    </div>
  );
}

function NewMascotDialog({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (name: string, size: number) => void }) {
  const [name, setName] = useState("New buddy");
  const [size, setSize] = useState(32);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="New mascot"
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="sm" disabled={!name.trim()} onClick={() => onCreate(name.trim(), size)}>
            Create
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        <Field label="Name">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && onCreate(name.trim(), size)} />
        </Field>
        <Field label="Canvas size" hint="Smaller canvases read as chunkier pixel art. You can resize later.">
          <div className="grid grid-cols-5 gap-1.5">
            {CANVAS_SIZES.map((s) => (
              <button
                key={s}
                onClick={() => setSize(s)}
                className={cn("flex flex-col items-center gap-1 rounded-lg border py-2 text-[12px] font-medium", size === s ? "border-accent bg-accent/10" : "border-line hover:bg-surface-2")}
              >
                <span className="checker block rounded-sm" style={{ width: 8 + s / 2, height: 8 + s / 2 }} />
                {s}×{s}
              </button>
            ))}
          </div>
        </Field>
        <p className="text-[12px] text-faint">Starts with Body, Face and Effects layers plus Idle, Happy, Thinking, Celebrating and Reminding animations already mapped to events.</p>
      </div>
    </Sheet>
  );
}
