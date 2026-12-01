/**
 * Studio state. The mascot is immutable: every edit produces a new object
 * that shares untouched frames/cels with the previous one, so undo/redo is
 * a cheap stack of snapshots. A pen stroke is one undo step.
 */
import { create } from "zustand";
import { blankFrame, cloneFrame, createMascot, uid, type Animation, type Frame, type Mascot } from "@/features/mascots/engine/model";
import { flipH, resizeCel, shift, type Tool } from "./tools";

const MAX_HISTORY = 120;

interface EditorState {
  mascot: Mascot | null;
  saved: Mascot | null;
  past: Mascot[];
  future: Mascot[];
  strokeBase: Mascot | null;

  animId: string;
  frameIndex: number;
  layerId: string;
  tool: Tool;
  color: number;
  mirror: boolean;
  zoom: number;
  grid: boolean;
  onion: boolean;

  load: (m: Mascot, saved?: boolean) => void;
  markSaved: (m?: Mascot) => void;
  apply: (fn: (m: Mascot) => Mascot) => void;
  beginStroke: () => void;
  strokeUpdate: (cel: Uint8Array) => void;
  endStroke: () => void;
  undo: () => void;
  redo: () => void;
  set: (patch: Partial<Pick<EditorState, "animId" | "frameIndex" | "layerId" | "tool" | "color" | "mirror" | "zoom" | "grid" | "onion">>) => void;
}

export const useEditor = create<EditorState>((set, get) => ({
  mascot: null,
  saved: null,
  past: [],
  future: [],
  strokeBase: null,
  animId: "",
  frameIndex: 0,
  layerId: "",
  tool: "pencil",
  color: 1,
  mirror: false,
  zoom: 14,
  grid: true,
  onion: false,

  load: (m, saved = true) => {
    const zoom = Math.max(4, Math.min(24, Math.floor(560 / Math.max(m.width, m.height))));
    set({
      mascot: m,
      saved: saved ? m : null,
      past: [],
      future: [],
      animId: m.animations[0]?.id ?? "",
      frameIndex: 0,
      layerId: m.layers[0]?.id ?? "",
      color: Math.min(1, m.palette.length - 1),
      zoom,
    });
  },
  markSaved: (m) => set((s) => ({ saved: m ?? s.mascot })),
  apply: (fn) => {
    const { mascot, past } = get();
    if (!mascot) return;
    const next = fn(mascot);
    if (next === mascot) return;
    set({ mascot: next, past: [...past.slice(-MAX_HISTORY + 1), mascot], future: [] });
    clampSelection(set, get);
  },
  beginStroke: () => set((s) => ({ strokeBase: s.mascot })),
  strokeUpdate: (cel) => {
    const { mascot, animId, frameIndex, layerId } = get();
    if (!mascot) return;
    set({ mascot: withCel(mascot, animId, frameIndex, layerId, cel) });
  },
  endStroke: () => {
    const { strokeBase, mascot, past } = get();
    if (strokeBase && mascot && strokeBase !== mascot) {
      set({ past: [...past.slice(-MAX_HISTORY + 1), strokeBase], future: [] });
    }
    set({ strokeBase: null });
  },
  undo: () => {
    const { past, mascot, future } = get();
    const prev = past[past.length - 1];
    if (!prev || !mascot) return;
    set({ mascot: prev, past: past.slice(0, -1), future: [mascot, ...future] });
    clampSelection(set, get);
  },
  redo: () => {
    const { past, mascot, future } = get();
    const next = future[0];
    if (!next || !mascot) return;
    set({ mascot: next, past: [...past, mascot], future: future.slice(1) });
    clampSelection(set, get);
  },
  set: (patch) => set(patch),
}));

function clampSelection(set: (p: Partial<EditorState>) => void, get: () => EditorState) {
  const { mascot, animId, frameIndex, layerId, color } = get();
  if (!mascot) return;
  const anim = mascot.animations.find((a) => a.id === animId) ?? mascot.animations[0];
  const patch: Partial<EditorState> = {};
  if (anim && anim.id !== animId) patch.animId = anim.id;
  if (anim && frameIndex >= anim.frames.length) patch.frameIndex = anim.frames.length - 1;
  if (!mascot.layers.some((l) => l.id === layerId)) patch.layerId = mascot.layers[0]?.id ?? "";
  if (color >= mascot.palette.length) patch.color = mascot.palette.length - 1;
  if (Object.keys(patch).length) set(patch);
}

// ---------- immutable helpers ----------

export function currentAnim(m: Mascot, animId: string): Animation | undefined {
  return m.animations.find((a) => a.id === animId);
}

function mapAnim(m: Mascot, animId: string, fn: (a: Animation) => Animation): Mascot {
  return { ...m, animations: m.animations.map((a) => (a.id === animId ? fn(a) : a)) };
}

function mapFrame(m: Mascot, animId: string, index: number, fn: (f: Frame) => Frame): Mascot {
  return mapAnim(m, animId, (a) => ({ ...a, frames: a.frames.map((f, i) => (i === index ? fn(f) : f)) }));
}

export function withCel(m: Mascot, animId: string, index: number, layerId: string, cel: Uint8Array): Mascot {
  return mapFrame(m, animId, index, (f) => ({ ...f, cels: { ...f.cels, [layerId]: cel } }));
}

export const ops = {
  addFrame: (animId: string, after: number) => (m: Mascot) =>
    mapAnim(m, animId, (a) => {
      const frames = [...a.frames];
      frames.splice(after + 1, 0, blankFrame(m, a.frames[after]?.duration ?? 150));
      return { ...a, frames };
    }),
  duplicateFrame: (animId: string, index: number) => (m: Mascot) =>
    mapAnim(m, animId, (a) => {
      const src = a.frames[index];
      if (!src || a.frames.length >= 128) return a;
      const frames = [...a.frames];
      frames.splice(index + 1, 0, cloneFrame(src));
      return { ...a, frames };
    }),
  deleteFrame: (animId: string, index: number) => (m: Mascot) =>
    mapAnim(m, animId, (a) => (a.frames.length <= 1 ? a : { ...a, frames: a.frames.filter((_, i) => i !== index) })),
  reorderFrames: (animId: string, ids: string[]) => (m: Mascot) =>
    mapAnim(m, animId, (a) => ({ ...a, frames: ids.map((id) => a.frames.find((f) => f.id === id)!).filter(Boolean) })),
  setDuration: (animId: string, index: number, duration: number) => (m: Mascot) =>
    mapFrame(m, animId, index, (f) => ({ ...f, duration: Math.max(16, Math.min(10000, Math.round(duration))) })),
  setAllDurations: (animId: string, duration: number) => (m: Mascot) =>
    mapAnim(m, animId, (a) => ({ ...a, frames: a.frames.map((f) => ({ ...f, duration })) })),
  transformCel: (animId: string, index: number, layerId: string, kind: "flip" | "clear" | [number, number]) => (m: Mascot) =>
    mapFrame(m, animId, index, (f) => {
      const cel = f.cels[layerId] ?? new Uint8Array(m.width * m.height);
      const next = kind === "flip" ? flipH(cel, m.width, m.height) : kind === "clear" ? new Uint8Array(cel.length) : shift(cel, m.width, m.height, kind[0], kind[1]);
      return { ...f, cels: { ...f.cels, [layerId]: next } };
    }),

  addAnimation: (name: string, copyFrom?: string) => (m: Mascot) => {
    const src = copyFrom ? m.animations.find((a) => a.id === copyFrom) : undefined;
    let id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "anim";
    while (m.animations.some((a) => a.id === id)) id = `${id}-${uid().slice(0, 3)}`;
    const anim: Animation = src
      ? { ...src, id, name, frames: src.frames.map(cloneFrame) }
      : { id, name, category: "expression", loop: true, speed: 1, frames: [blankFrame(m, 200)] };
    return { ...m, animations: [...m.animations, anim] };
  },
  updateAnimation: (animId: string, patch: Partial<Pick<Animation, "name" | "category" | "loop" | "speed">>) => (m: Mascot) =>
    mapAnim(m, animId, (a) => ({ ...a, ...patch })),
  deleteAnimation: (animId: string) => (m: Mascot) => {
    if (m.animations.length <= 1) return m;
    const events = Object.fromEntries(Object.entries(m.events).filter(([, v]) => v !== animId));
    return { ...m, animations: m.animations.filter((a) => a.id !== animId), events };
  },

  addLayer: () => (m: Mascot) => {
    if (m.layers.length >= 16) return m;
    const id = `layer-${uid().slice(0, 5)}`;
    const len = m.width * m.height;
    return {
      ...m,
      layers: [...m.layers, { id, name: `Layer ${m.layers.length + 1}`, visible: true, opacity: 1 }],
      animations: m.animations.map((a) => ({ ...a, frames: a.frames.map((f) => ({ ...f, cels: { ...f.cels, [id]: new Uint8Array(len) } })) })),
    };
  },
  updateLayer: (id: string, patch: Partial<{ name: string; visible: boolean; opacity: number }>) => (m: Mascot) => ({
    ...m,
    layers: m.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
  }),
  moveLayer: (id: string, dir: -1 | 1) => (m: Mascot) => {
    const i = m.layers.findIndex((l) => l.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= m.layers.length) return m;
    const layers = [...m.layers];
    [layers[i], layers[j]] = [layers[j]!, layers[i]!];
    return { ...m, layers };
  },
  deleteLayer: (id: string) => (m: Mascot) => {
    if (m.layers.length <= 1) return m;
    return {
      ...m,
      layers: m.layers.filter((l) => l.id !== id),
      animations: m.animations.map((a) => ({
        ...a,
        frames: a.frames.map((f) => {
          const cels = { ...f.cels };
          delete cels[id];
          return { ...f, cels };
        }),
      })),
    };
  },

  addColor: (hex: string) => (m: Mascot) => (m.palette.length >= 256 ? m : { ...m, palette: [...m.palette, hex] }),
  setColor: (index: number, hex: string) => (m: Mascot) =>
    index === 0 ? m : { ...m, palette: m.palette.map((c, i) => (i === index ? hex : c)) },

  setEvent: (key: string, animId: string | null) => (m: Mascot) => {
    const events = { ...m.events };
    if (animId) events[key] = animId;
    else delete events[key];
    return { ...m, events };
  },
  setMessages: (key: string, lines: string[]) => (m: Mascot) => ({ ...m, messages: { ...m.messages, [key]: lines } }),
  setMeta: (patch: Partial<Pick<Mascot, "name" | "description" | "author">>) => (m: Mascot) => ({ ...m, ...patch }),
  resize: (nw: number, nh: number) => (m: Mascot) => ({
    ...m,
    width: nw,
    height: nh,
    animations: m.animations.map((a) => ({
      ...a,
      frames: a.frames.map((f) => ({
        ...f,
        cels: Object.fromEntries(Object.entries(f.cels).map(([k, c]) => [k, resizeCel(c, m.width, m.height, nw, nh)])),
      })),
    })),
  }),
};

export function newMascot(name: string, size: number): Mascot {
  return createMascot(name, size);
}
