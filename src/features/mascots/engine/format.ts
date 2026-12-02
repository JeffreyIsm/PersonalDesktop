import { UserError } from "@/shared/api/ipc";
/**
 * The `tickbit.mascot` asset format (v1). See docs/MASCOT_FORMAT.md.
 *
 * Artwork is pure data: a palette, layers, animations made of frames, and
 * frames made of per-layer "cels" (RLE-encoded palette indices). Events map
 * app moments (task completed, reminderâ€¦) to animations, so the set of
 * expressions is never hardcoded.
 */
export const MASCOT_FORMAT = "tickbit.mascot";
/** Written by earlier versions (the app was called Daybit). Still readable. */
export const LEGACY_MASCOT_FORMATS = ["daybit.mascot"];
export const MASCOT_FORMAT_VERSION = 1;

export interface LayerDef {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
}

export interface FrameDef {
  id: string;
  /** Milliseconds this frame stays on screen at speed 1. */
  duration: number;
  /** layerId â†’ RLE-encoded palette indices (`""` = fully transparent). */
  cels: Record<string, string>;
}

export interface AnimationDef {
  id: string;
  name: string;
  /** Free-form grouping, e.g. "expression" or "action". */
  category: string;
  loop: boolean;
  /** Playback multiplier. */
  speed: number;
  frames: FrameDef[];
}

export interface MascotProject {
  format: typeof MASCOT_FORMAT;
  formatVersion: number;
  id: string;
  name: string;
  description: string;
  author: string;
  width: number;
  height: number;
  /** Index 0 is always transparent. */
  palette: string[];
  /** Bottom â†’ top. */
  layers: LayerDef[];
  animations: AnimationDef[];
  /** Event key â†’ animation id. */
  events: Record<string, string>;
  /** Optional per-mascot voice lines keyed by event. */
  messages: Record<string, string[]>;
  createdAt?: string;
  updatedAt?: string;
  /** Reserved for future additions (accessories, outfits, soundsâ€¦). */
  extensions?: Record<string, unknown>;
}

export interface MascotMeta {
  id: string;
  name: string;
  description: string;
  formatVersion: number;
  width: number;
  height: number;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MascotEventDef {
  key: string;
  label: string;
  description: string;
  /** Tried in order when the mascot has no mapping for `key`. */
  fallback: string[];
}

/** App moments a mascot can react to. Add new keys here; old mascots fall back gracefully. */
export const MASCOT_EVENTS: MascotEventDef[] = [
  { key: "idle", label: "Idle", description: "Resting loop between reactions", fallback: [] },
  { key: "click", label: "Clicked", description: "You clicked the mascot", fallback: ["taskCompleted", "idle"] },
  { key: "reminder", label: "Reminder", description: "Generic nudge or reminder", fallback: ["idle"] },
  { key: "routineDue", label: "Routine due", description: "A routine's reminder time arrived", fallback: ["reminder"] },
  { key: "taskDue", label: "Task due", description: "A task is due soon", fallback: ["reminder"] },
  { key: "eventUpcoming", label: "Event soon", description: "An event is about to start", fallback: ["reminder"] },
  { key: "taskCompleted", label: "Task done", description: "You completed a task", fallback: ["idle"] },
  { key: "routineCompleted", label: "Routine done", description: "You completed a routine", fallback: ["taskCompleted"] },
  { key: "random", label: "Random visit", description: "Occasional encouragement", fallback: ["idle"] },
];

export const CANVAS_SIZES = [16, 24, 32, 48, 64] as const;

export function resolveAnimation(project: { animations: { id: string }[]; events: Record<string, string> }, eventKey: string): string {
  const ids = new Set(project.animations.map((a) => a.id));
  const seen = new Set<string>();
  const queue = [eventKey];
  while (queue.length) {
    const key = queue.shift()!;
    if (seen.has(key)) continue;
    seen.add(key);
    const mapped = project.events[key];
    if (mapped && ids.has(mapped)) return mapped;
    const def = MASCOT_EVENTS.find((e) => e.key === key);
    if (def) queue.push(...def.fallback);
  }
  if (project.events.idle && ids.has(project.events.idle)) return project.events.idle;
  return project.animations[0]?.id ?? "";
}

/** Upgrades older versions. Only v1 exists; future versions add steps here. */
export function migrateProject(raw: unknown): MascotProject {
  const p = { ...(raw as Partial<MascotProject>) };
  if (LEGACY_MASCOT_FORMATS.includes(p.format as string)) p.format = MASCOT_FORMAT;
  if (!p || p.format !== MASCOT_FORMAT) throw new UserError("This isn't a TickBit mascot file.");
  if (!p.formatVersion || p.formatVersion > MASCOT_FORMAT_VERSION) {
    throw new UserError("This mascot was made with a newer version of TickBit. Update TickBit to open it.");
  }
  return {
    description: "",
    author: "",
    events: {},
    messages: {},
    ...p,
    layers: ((p.layers ?? []) as Partial<LayerDef>[]).map((l) => ({ visible: true, opacity: 1, ...l })),
    animations: ((p.animations ?? []) as Partial<AnimationDef>[]).map((a) => ({ category: "expression", loop: true, speed: 1, ...a })),
  } as MascotProject;
}
