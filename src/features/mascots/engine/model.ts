/**
 * Decoded, in-memory representation used for rendering and editing. Cels are
 * Uint8Arrays of palette indices; updates are immutable with structural
 * sharing so undo history is cheap.
 */
import { decodeRle, encodeRle } from "./codec";
import { migrateProject, type AnimationDef, type FrameDef, type MascotProject } from "./format";

export interface Frame extends Omit<FrameDef, "cels"> {
  cels: Record<string, Uint8Array>;
}

export interface Animation extends Omit<AnimationDef, "frames"> {
  frames: Frame[];
}

export interface Mascot extends Omit<MascotProject, "animations"> {
  animations: Animation[];
}

export function decodeMascot(raw: unknown): Mascot {
  const p = migrateProject(raw);
  const len = p.width * p.height;
  return {
    ...p,
    animations: p.animations.map((a) => ({
      ...a,
      frames: a.frames.map((f) => {
        const cels: Record<string, Uint8Array> = {};
        for (const layer of p.layers) cels[layer.id] = decodeRle(f.cels[layer.id] ?? "", len);
        return { ...f, cels };
      }),
    })),
  };
}

export function encodeMascot(m: Mascot): MascotProject {
  return {
    ...m,
    animations: m.animations.map((a) => ({
      ...a,
      frames: a.frames.map((f) => {
        const cels: Record<string, string> = {};
        for (const layer of m.layers) {
          const cel = f.cels[layer.id];
          const enc = cel ? encodeRle(cel) : "";
          if (enc) cels[layer.id] = enc;
        }
        return { id: f.id, duration: f.duration, cels };
      }),
    })),
  };
}

export function uid(prefix = ""): string {
  return prefix + Math.random().toString(36).slice(2, 10);
}

export function blankFrame(m: Pick<Mascot, "width" | "height" | "layers">, duration = 150): Frame {
  const cels: Record<string, Uint8Array> = {};
  for (const l of m.layers) cels[l.id] = new Uint8Array(m.width * m.height);
  return { id: uid("f"), duration, cels };
}

export function cloneFrame(f: Frame): Frame {
  const cels: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(f.cels)) cels[k] = v.slice();
  return { ...f, id: uid("f"), cels };
}

export function createMascot(name: string, size: number): Mascot {
  const layers = [
    { id: "body", name: "Body", visible: true, opacity: 1 },
    { id: "face", name: "Face", visible: true, opacity: 1 },
    { id: "fx", name: "Effects", visible: true, opacity: 1 },
  ];
  const base = { width: size, height: size, layers };
  const names = ["Idle", "Happy", "Thinking", "Celebrating", "Reminding"];
  const animations: Animation[] = names.map((n) => ({
    id: n.toLowerCase(),
    name: n,
    category: n === "Idle" ? "action" : "expression",
    loop: n !== "Celebrating",
    speed: 1,
    frames: [blankFrame(base, 300)],
  }));
  return {
    format: "tickbit.mascot",
    formatVersion: 1,
    id: crypto.randomUUID(),
    name,
    description: "",
    author: "",
    ...base,
    palette: [
      "#00000000", "#1a1c2c", "#5d275d", "#b13e53", "#ef7d57", "#ffcd75", "#a7f070", "#38b764",
      "#257179", "#29366f", "#3b5dc9", "#41a6f6", "#73eff7", "#f4f4f4", "#94b0c2", "#566c86",
      "#333c57", "#ffffff",
    ],
    animations,
    events: {
      idle: "idle",
      click: "happy",
      reminder: "reminding",
      routineDue: "reminding",
      taskDue: "reminding",
      eventUpcoming: "thinking",
      taskCompleted: "happy",
      routineCompleted: "celebrating",
      random: "happy",
    },
    messages: {},
  };
}
