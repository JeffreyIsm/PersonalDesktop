/** Compositing and crisp (nearest-neighbour) rendering of pixel art. */
import type { LayerDef } from "./format";
import type { Frame, Mascot } from "./model";

export type Rgba = [number, number, number, number];

const colorCache = new Map<string, Rgba>();

export function parseColor(hex: string): Rgba {
  const cached = colorCache.get(hex);
  if (cached) return cached;
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h.slice(0, 6), 16);
  const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) : 255;
  const rgba: Rgba = [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
  colorCache.set(hex, rgba);
  return rgba;
}

/** Alpha-composites visible layers (bottom → top) into RGBA bytes. */
export function composeFrame(
  m: Pick<Mascot, "width" | "height" | "palette">,
  layers: LayerDef[],
  frame: Frame,
  out?: Uint8ClampedArray,
): Uint8ClampedArray {
  const len = m.width * m.height;
  const px = out ?? new Uint8ClampedArray(len * 4);
  px.fill(0);
  const palette = m.palette.map(parseColor);
  for (const layer of layers) {
    if (!layer.visible || layer.opacity <= 0) continue;
    const cel = frame.cels[layer.id];
    if (!cel) continue;
    for (let i = 0; i < len; i++) {
      const idx = cel[i]!;
      if (idx === 0) continue;
      const c = palette[idx];
      if (!c) continue;
      const a = (c[3] / 255) * layer.opacity;
      if (a <= 0) continue;
      const o = i * 4;
      const da = px[o + 3]! / 255;
      const outA = a + da * (1 - a);
      px[o] = (c[0] * a + px[o]! * da * (1 - a)) / outA;
      px[o + 1] = (c[1] * a + px[o + 1]! * da * (1 - a)) / outA;
      px[o + 2] = (c[2] * a + px[o + 2]! * da * (1 - a)) / outA;
      px[o + 3] = outA * 255;
    }
  }
  return px;
}

/** Renders a frame into a canvas at native size (for scaled `drawImage`). */
export function frameToCanvas(m: Mascot, frame: Frame, target?: HTMLCanvasElement): HTMLCanvasElement {
  const c = target ?? document.createElement("canvas");
  if (c.width !== m.width) c.width = m.width;
  if (c.height !== m.height) c.height = m.height;
  const ctx = c.getContext("2d")!;
  const data = composeFrame(m, m.layers, frame);
  ctx.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, m.width, m.height), 0, 0);
  return c;
}

/** Draws a native-size source onto a destination with no smoothing. */
export function drawCrisp(dst: HTMLCanvasElement, src: CanvasImageSource, w: number, h: number) {
  const ctx = dst.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, dst.width, dst.height);
  ctx.drawImage(src, 0, 0, w, h, 0, 0, dst.width, dst.height);
}
