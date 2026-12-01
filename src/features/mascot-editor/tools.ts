/** Pure pixel operations on cels (Uint8Array of palette indices). */

export type Tool = "pencil" | "eraser" | "fill" | "picker";

/** Bresenham line between two points, inclusive. */
export function linePoints(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const pts: [number, number][] = [];
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    pts.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
  return pts;
}

/** Paints points into `cel` (mutates), optionally mirrored horizontally. */
export function paint(cel: Uint8Array, w: number, h: number, pts: [number, number][], value: number, mirror = false) {
  for (const [x, y] of pts) {
    if (x < 0 || y < 0 || x >= w || y >= h) continue;
    cel[y * w + x] = value;
    if (mirror) cel[y * w + (w - 1 - x)] = value;
  }
}

/** 4-connected flood fill. Returns a new cel. */
export function floodFill(cel: Uint8Array, w: number, h: number, x: number, y: number, value: number): Uint8Array {
  const out = cel.slice();
  const target = cel[y * w + x];
  if (target === undefined || target === value) return out;
  const stack = [y * w + x];
  while (stack.length) {
    const i = stack.pop()!;
    if (out[i] !== target) continue;
    out[i] = value;
    const px = i % w;
    const py = (i - px) / w;
    if (px > 0) stack.push(i - 1);
    if (px < w - 1) stack.push(i + 1);
    if (py > 0) stack.push(i - w);
    if (py < h - 1) stack.push(i + w);
  }
  return out;
}

/** Topmost non-transparent palette index across visible layers (top → bottom order given). */
export function pickIndex(celsTopFirst: Uint8Array[], i: number): number {
  for (const cel of celsTopFirst) {
    const v = cel[i] ?? 0;
    if (v !== 0) return v;
  }
  return 0;
}

/** Resizes a cel, keeping content centered (crop or pad). */
export function resizeCel(cel: Uint8Array, w: number, h: number, nw: number, nh: number): Uint8Array {
  const out = new Uint8Array(nw * nh);
  const ox = Math.floor((nw - w) / 2);
  const oy = Math.floor((nh - h) / 2);
  for (let y = 0; y < h; y++) {
    const ny = y + oy;
    if (ny < 0 || ny >= nh) continue;
    for (let x = 0; x < w; x++) {
      const nx = x + ox;
      if (nx < 0 || nx >= nw) continue;
      out[ny * nw + nx] = cel[y * w + x]!;
    }
  }
  return out;
}

export function flipH(cel: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(cel.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = cel[y * w + (w - 1 - x)]!;
  return out;
}

/** Shifts content by (dx, dy); pixels pushed off the edge are dropped. */
export function shift(cel: Uint8Array, w: number, h: number, dx: number, dy: number): Uint8Array {
  const out = new Uint8Array(cel.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h) out[ny * w + nx] = cel[y * w + x]!;
    }
  }
  return out;
}
