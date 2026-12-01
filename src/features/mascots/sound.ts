/**
 * Chiptune sound effects, synthesized with Web Audio so they match the pixel
 * style and need no audio files. Users pick which sound plays for each moment.
 */

/** Moments that can make a sound. Keep in sync with `SoundSettings::picks` in Rust. */
export type SoundSlot = "visit" | "reminder" | "celebrate" | "click" | "dismiss";

export const SOUND_SLOTS: { key: SoundSlot; label: string }[] = [
  { key: "visit", label: "Mascot shows up" },
  { key: "reminder", label: "Reminder" },
  { key: "celebrate", label: "Celebration" },
  { key: "click", label: "Click on mascot" },
  { key: "dismiss", label: "Dismiss" },
];

export const DEFAULT_PICKS: Record<SoundSlot, string> = {
  visit: "blip",
  reminder: "ding-ding",
  celebrate: "fanfare",
  click: "boop",
  dismiss: "drop",
};

/** [frequency Hz, start offset s, duration s] */
type Note = [number, number, number];

interface SoundDef {
  label: string;
  wave: OscillatorType;
  notes: Note[];
}

export const NONE = "none";

export const SOUNDS: Record<string, SoundDef> = {
  blip: { label: "Blip", wave: "square", notes: [[523.25, 0, 0.07], [783.99, 0.07, 0.11]] },
  chime: { label: "Chime", wave: "triangle", notes: [[1318.5, 0, 0.18], [1975.5, 0.09, 0.32]] },
  "ding-ding": { label: "Ding-ding", wave: "square", notes: [[880, 0, 0.09], [880, 0.14, 0.09], [1174.66, 0.28, 0.18]] },
  coin: { label: "Coin", wave: "square", notes: [[987.77, 0, 0.06], [1318.51, 0.06, 0.26]] },
  sparkle: { label: "Sparkle", wave: "triangle", notes: [[1567.98, 0, 0.05], [2093, 0.05, 0.05], [2637.02, 0.1, 0.14]] },
  bubble: { label: "Bubble", wave: "sine", notes: [[600, 0, 0.05], [900, 0.06, 0.05], [1200, 0.12, 0.08]] },
  "power-up": {
    label: "Power-up",
    wave: "square",
    notes: [[392, 0, 0.05], [523.25, 0.05, 0.05], [659.25, 0.1, 0.05], [783.99, 0.15, 0.05], [1046.5, 0.2, 0.14]],
  },
  fanfare: { label: "Fanfare", wave: "square", notes: [[523.25, 0, 0.08], [659.25, 0.08, 0.08], [783.99, 0.16, 0.08], [1046.5, 0.24, 0.26]] },
  robot: { label: "Robot", wave: "square", notes: [[220, 0, 0.06], [330, 0.08, 0.06], [220, 0.16, 0.09]] },
  alarm: { label: "Soft alarm", wave: "triangle", notes: [[880, 0, 0.12], [660, 0.14, 0.12], [880, 0.28, 0.12], [660, 0.42, 0.12]] },
  boop: { label: "Boop", wave: "square", notes: [[660, 0, 0.05], [990, 0.045, 0.07]] },
  drop: { label: "Drop", wave: "square", notes: [[659.25, 0, 0.07], [440, 0.07, 0.11]] },
};

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Plays a sound by id. `volume` is 0–1. Unknown ids and "none" are silent. */
export function playSound(id: string, volume: number) {
  const def = SOUNDS[id];
  if (!def || volume <= 0) return;
  const c = audio();
  if (!c) return;
  const t0 = c.currentTime + 0.01;
  const master = c.createGain();
  master.gain.value = Math.min(1, volume) * (def.wave === "square" ? 0.16 : 0.32);
  master.connect(c.destination);
  for (const [freq, at, dur] of def.notes) {
    const osc = c.createOscillator();
    osc.type = def.wave;
    osc.frequency.value = freq;
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t0 + at);
    env.gain.exponentialRampToValueAtTime(1, t0 + at + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
    osc.connect(env).connect(master);
    osc.start(t0 + at);
    osc.stop(t0 + at + dur + 0.02);
  }
}

/** The sound chosen for a moment, falling back to the default. */
export function soundFor(slot: SoundSlot, picks: Record<string, string> | undefined): string {
  return picks?.[slot] ?? DEFAULT_PICKS[slot];
}
