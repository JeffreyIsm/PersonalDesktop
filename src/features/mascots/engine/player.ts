/** Pure animation timing: which frame is showing after `elapsed` ms. */
export interface Timeline {
  durations: number[];
  speed: number;
  loop: boolean;
}

export interface PlayState {
  index: number;
  done: boolean;
}

export function frameAt(t: Timeline, elapsed: number): PlayState {
  const n = t.durations.length;
  if (n === 0) return { index: 0, done: true };
  const speed = t.speed > 0 ? t.speed : 1;
  const scaled = t.durations.map((d) => Math.max(16, d) / speed);
  const total = scaled.reduce((a, b) => a + b, 0);
  if (!t.loop && elapsed >= total) return { index: n - 1, done: true };
  let rem = t.loop ? elapsed % total : elapsed;
  for (let i = 0; i < n; i++) {
    if (rem < scaled[i]!) return { index: i, done: false };
    rem -= scaled[i]!;
  }
  return { index: n - 1, done: !t.loop };
}
