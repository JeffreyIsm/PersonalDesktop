import { UserError } from "@/shared/api/ipc";
/**
 * Turns a "mascot pack" (PNG frames + optional tickbit.json, as a zip or a
 * folder) into a regular TickBit mascot project. The pack format is described
 * by the prompt in `prompt.ts`; this importer is deliberately lenient so packs
 * from different AIs (or hand-made ones) still work:
 *  - frames as `anim/1.png` or `anim_1.png` / `anim-1.png`, any folder depth
 *  - any image size (scaled to the canvas with nearest-neighbour, aspect kept)
 *  - any number of colours (quantized to a â‰¤255-colour palette)
 * The Rust backend validates the final project again before saving.
 */
import { unzipSync } from "fflate";
import { encodeRle } from "../engine/codec";
import { MASCOT_FORMAT, MASCOT_FORMAT_VERSION, type AnimationDef, type MascotProject } from "../engine/format";
import { PACK_ANIMATIONS } from "./prompt";

export interface PackFile {
  path: string;
  bytes: Uint8Array;
}

export interface PackManifest {
  name?: string;
  description?: string;
  size?: number;
  animations: Record<string, { frameMs?: number; frames?: number[]; loop?: boolean }>;
  messages: Record<string, string[]>;
}

export interface ImportResult {
  project: MascotProject;
  warnings: string[];
  stats: { animations: number; frames: number; colors: number; size: number };
}

const MAX_ANIMATIONS = 64;
const MAX_FRAMES = 128;
const MAX_FILE_BYTES = 8 * 1024 * 1024;

// ---------------------------------------------------------------- pure parts

/** `idle/2.png`, `pack/idle_2.png`, `Happy-10.PNG` â†’ { anim, index } */
export function parseFramePath(path: string): { anim: string; index: number } | null {
  const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
  const file = parts.at(-1)?.toLowerCase() ?? "";
  if (!file.endsWith(".png") || file.startsWith(".")) return null;
  if (parts.some((p) => p === "__MACOSX")) return null;
  const stem = file.slice(0, -4);
  const slug = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  // folder/1.png
  if (/^\d+$/.test(stem) && parts.length >= 2) {
    const anim = slug(parts.at(-2)!);
    return anim ? { anim, index: Number(stem) } : null;
  }
  // anim_1.png / anim-1.png / anim 1.png
  const m = stem.match(/^(.*?)[\s_-]+(\d+)$/);
  if (m && slug(m[1]!)) return { anim: slug(m[1]!), index: Number(m[2]) };
  return null;
}

/** Groups frame files by animation, frames sorted by number. */
export function groupFrames(files: PackFile[]): Map<string, PackFile[]> {
  const groups = new Map<string, { index: number; file: PackFile }[]>();
  for (const file of files) {
    const parsed = parseFramePath(file.path);
    if (!parsed) continue;
    const list = groups.get(parsed.anim) ?? [];
    list.push({ index: parsed.index, file });
    groups.set(parsed.anim, list);
  }
  const out = new Map<string, PackFile[]>();
  for (const [anim, list] of groups) out.set(anim, list.sort((a, b) => a.index - b.index).map((x) => x.file));
  return out;
}

/** Lenient manifest parser: anything missing or malformed is simply ignored. */
export function parseManifest(text: string | null): PackManifest {
  const empty: PackManifest = { animations: {}, messages: {} };
  if (!text) return empty;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return empty;
  }
  if (!raw || typeof raw !== "object") return empty;
  const r = raw as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const out: PackManifest = {
    name: str(r.name, 60),
    description: str(r.description, 500),
    size: typeof r.size === "number" && r.size >= 8 && r.size <= 128 ? Math.round(r.size) : undefined,
    animations: {},
    messages: {},
  };
  if (r.animations && typeof r.animations === "object") {
    for (const [id, v] of Object.entries(r.animations as Record<string, unknown>)) {
      if (!v || typeof v !== "object") continue;
      const a = v as Record<string, unknown>;
      out.animations[id.toLowerCase()] = {
        frameMs: typeof a.frameMs === "number" ? a.frameMs : undefined,
        frames: Array.isArray(a.frames) && a.frames.every((n) => typeof n === "number") ? (a.frames as number[]) : undefined,
        loop: typeof a.loop === "boolean" ? a.loop : undefined,
      };
    }
  }
  if (r.messages && typeof r.messages === "object") {
    for (const [key, v] of Object.entries(r.messages as Record<string, unknown>)) {
      if (!/^[a-zA-Z0-9_-]{1,64}$/.test(key) || !Array.isArray(v)) continue;
      const lines = v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, 200)).slice(0, 30);
      if (lines.length) out.messages[key] = lines;
    }
  }
  return out;
}

/**
 * Builds a shared palette (index 0 = transparent) for RGBA frames and returns
 * each frame as palette indices. Pixels with alpha < 128 become transparent.
 * If there are more than 255 colours, channel precision is reduced until they fit.
 */
export function buildPalette(frames: Uint8ClampedArray[]): { palette: string[]; indexed: Uint8Array[] } {
  for (let shift = 0; shift <= 5; shift++) {
    const mask = (0xff << shift) & 0xff;
    const colors = new Map<number, number>();
    let overflow = false;
    const indexed = frames.map((px) => {
      const out = new Uint8Array(px.length / 4);
      for (let i = 0; i < out.length; i++) {
        const o = i * 4;
        if (px[o + 3]! < 128) continue;
        const key = ((px[o]! & mask) << 16) | ((px[o + 1]! & mask) << 8) | (px[o + 2]! & mask);
        let idx = colors.get(key);
        if (idx === undefined) {
          if (colors.size >= 255) {
            overflow = true;
            break;
          }
          idx = colors.size + 1;
          colors.set(key, idx);
        }
        out[i] = idx;
      }
      return out;
    });
    if (!overflow) {
      const palette = ["#00000000"];
      for (const key of colors.keys()) palette.push(`#${key.toString(16).padStart(6, "0")}`);
      return { palette, indexed };
    }
  }
  throw new UserError("Those images have too many colours for a pixel-art mascot. Ask the AI for a simpler palette and try again.");
}

const DEFAULT_EVENTS: Record<string, string> = {
  idle: "idle",
  click: "excited",
  reminder: "reminding",
  routineDue: "reminding",
  taskDue: "reminding",
  eventUpcoming: "thinking",
  taskCompleted: "happy",
  routineCompleted: "celebrating",
  random: "encouraging",
};

const title = (id: string) => id.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

// ------------------------------------------------------------- browser parts

/** Expands a dropped zip into its files (ignores folders and junk). */
export function filesFromZip(bytes: Uint8Array): PackFile[] {
  const entries = unzipSync(bytes, {
    filter: (f) => !f.name.endsWith("/") && !f.name.includes("__MACOSX") && f.originalSize <= MAX_FILE_BYTES,
  });
  return Object.entries(entries).map(([path, data]) => ({ path, bytes: data }));
}

/** Decodes a PNG and draws it into a sizeÃ—size canvas, crisp and centered. */
async function rasterize(bytes: Uint8Array, size: number): Promise<Uint8ClampedArray> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: "image/png" }));
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  const scale = Math.min(size / bitmap.width, size / bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  ctx.drawImage(bitmap, Math.floor((size - w) / 2), Math.floor((size - h) / 2), w, h);
  bitmap.close();
  return ctx.getImageData(0, 0, size, size).data;
}

async function imageSize(bytes: Uint8Array): Promise<number> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type: "image/png" }));
  const s = Math.max(bitmap.width, bitmap.height);
  bitmap.close();
  return s;
}

export async function buildMascotFromPack(files: PackFile[]): Promise<ImportResult> {
  const warnings: string[] = [];
  const manifestFile = files.find((f) => f.path.replace(/\\/g, "/").split("/").at(-1)?.toLowerCase() === "tickbit.json");
  const manifest = parseManifest(manifestFile ? new TextDecoder().decode(manifestFile.bytes) : null);
  if (!manifestFile) warnings.push("No tickbit.json found, so default speeds and names were used.");

  const groups = groupFrames(files);
  if (groups.size === 0) throw new UserError("No mascot frames found. The zip should contain PNG images named like idle_1.png, idle_2.png.");

  // Known animations first (in the usual order), then any extras alphabetically.
  const known = PACK_ANIMATIONS.map((a) => a.id).filter((id) => groups.has(id));
  const extras = [...groups.keys()].filter((id) => !known.includes(id)).sort();
  let order = [...known, ...extras];
  if (order.length > MAX_ANIMATIONS) {
    warnings.push(`Only the first ${MAX_ANIMATIONS} animations were imported.`);
    order = order.slice(0, MAX_ANIMATIONS);
  }
  const missing = PACK_ANIMATIONS.map((a) => a.id).filter((id) => !groups.has(id));
  if (missing.length) warnings.push(`Missing animations (they'll fall back to others): ${missing.join(", ")}.`);

  const first = groups.get(order[0]!)![0]!;
  const detected = await imageSize(first.bytes);
  const size = manifest.size ?? (detected >= 8 && detected <= 128 ? detected : 32);
  if (!manifest.size && detected > 128) warnings.push(`Frames were ${detected}px, so they were scaled down to ${size}px.`);

  // Rasterize every frame, then build one shared palette.
  const rgba: Uint8ClampedArray[] = [];
  const plan: { id: string; count: number }[] = [];
  for (const id of order) {
    let frames = groups.get(id)!;
    if (frames.length > MAX_FRAMES) {
      warnings.push(`"${id}" had ${frames.length} frames; kept the first ${MAX_FRAMES}.`);
      frames = frames.slice(0, MAX_FRAMES);
    }
    for (const f of frames) rgba.push(await rasterize(f.bytes, size));
    plan.push({ id, count: frames.length });
  }
  const { palette, indexed } = buildPalette(rgba);

  let cursor = 0;
  const animations: AnimationDef[] = plan.map(({ id, count }) => {
    const spec = PACK_ANIMATIONS.find((a) => a.id === id);
    const meta = manifest.animations[id] ?? {};
    const baseMs = Math.min(10_000, Math.max(16, Math.round(meta.frameMs ?? spec?.frameMs ?? 150)));
    const frames = Array.from({ length: count }, (_, i) => {
      const ms = meta.frames?.[i];
      const cel = encodeRle(indexed[cursor++]!);
      return {
        id: `${id}-${i + 1}`,
        duration: typeof ms === "number" ? Math.min(10_000, Math.max(16, Math.round(ms))) : baseMs,
        cels: (cel ? { body: cel } : {}) as Record<string, string>,
      };
    });
    return { id, name: title(id), category: id === "idle" ? "action" : "expression", loop: meta.loop ?? spec?.loop ?? true, speed: 1, frames };
  });

  const ids = new Set(animations.map((a) => a.id));
  const events = Object.fromEntries(Object.entries(DEFAULT_EVENTS).filter(([, anim]) => ids.has(anim)));
  if (!events.idle) events.idle = animations[0]!.id;

  const now = new Date().toISOString();
  const project: MascotProject = {
    format: MASCOT_FORMAT,
    formatVersion: MASCOT_FORMAT_VERSION,
    id: crypto.randomUUID(),
    name: manifest.name ?? "AI Mascot",
    description: manifest.description ?? "",
    author: "",
    width: size,
    height: size,
    palette,
    layers: [{ id: "body", name: "Body", visible: true, opacity: 1 }],
    animations,
    events,
    messages: manifest.messages,
    createdAt: now,
    updatedAt: now,
    extensions: {},
  };
  return { project, warnings, stats: { animations: animations.length, frames: rgba.length, colors: palette.length - 1, size } };
}
