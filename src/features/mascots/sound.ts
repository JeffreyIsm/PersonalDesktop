/**
 * Tiny chiptune sound effects, synthesized with Web Audio (square waves with
 * short envelopes) so they match the pixel-art style and need no audio files.
 */
export type Sfx = "appear" | "reminder" | "celebrate" | "click" | "dismiss";

/** [frequency Hz, start offset s, duration s] */
type Note = [number, number, number];

const SEQUENCES: Record<Sfx, Note[]> = {
  appear: [[523.25, 0, 0.07], [783.99, 0.07, 0.11]],
  reminder: [[880, 0, 0.09], [880, 0.14, 0.09], [1174.66, 0.28, 0.18]],
  celebrate: [[523.25, 0, 0.08], [659.25, 0.08, 0.08], [783.99, 0.16, 0.08], [1046.5, 0.24, 0.26]],
  click: [[660, 0, 0.05], [990, 0.045, 0.07]],
  dismiss: [[659.25, 0, 0.07], [440, 0.07, 0.11]],
};

export const SFX_LABELS: Record<Sfx, string> = {
  appear: "Visit",
  reminder: "Reminder",
  celebrate: "Celebrate",
  click: "Click",
  dismiss: "Dismiss",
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

/** Plays a sound effect. `volume` is 0–1; `pitch` shifts in semitones. */
export function playSfx(kind: Sfx, volume: number, pitch = 0) {
  if (volume <= 0) return;
  const c = audio();
  if (!c) return;
  const t0 = c.currentTime + 0.01;
  const ratio = Math.pow(2, pitch / 12);
  const master = c.createGain();
  master.gain.value = Math.min(1, volume) * 0.16;
  master.connect(c.destination);
  for (const [freq, at, dur] of SEQUENCES[kind]) {
    const osc = c.createOscillator();
    osc.type = "square";
    osc.frequency.value = freq * ratio;
    const env = c.createGain();
    env.gain.setValueAtTime(0.0001, t0 + at);
    env.gain.exponentialRampToValueAtTime(1, t0 + at + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
    osc.connect(env).connect(master);
    osc.start(t0 + at);
    osc.stop(t0 + at + dur + 0.02);
  }
}
