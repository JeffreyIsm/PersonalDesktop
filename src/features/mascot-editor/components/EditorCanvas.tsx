import { useEffect, useMemo, useRef, useState } from "react";
import { currentAnim, useEditor, withCel } from "../editorStore";
import { floodFill, linePoints, paint, pickIndex } from "../tools";
import { composeFrame } from "@/features/mascots/engine/render";
import { crispScale, useDevicePixelRatio } from "@/shared/hooks/useDevicePixelRatio";

/** The pixel canvas: composite view, onion skin, grid, and tool input. */
export function EditorCanvas() {
  const { mascot, animId, frameIndex, layerId, tool, color, mirror, zoom, grid, onion } = useEditor();
  const ed = useEditor.getState;
  const canvas = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const drawing = useRef<{ last: [number, number]; cel: Uint8Array } | null>(null);

  const anim = mascot ? currentAnim(mascot, animId) : undefined;
  const frame = anim?.frames[frameIndex];
  const prev = anim && frameIndex > 0 ? anim.frames[frameIndex - 1] : anim && anim.loop && anim.frames.length > 1 ? anim.frames[anim.frames.length - 1] : undefined;
  const w = mascot?.width ?? 32;
  const h = mascot?.height ?? 32;

  const composite = useMemo(() => (mascot && frame ? composeFrame(mascot, mascot.layers, frame) : null), [mascot, frame]);
  const onionData = useMemo(() => (mascot && prev && onion ? composeFrame(mascot, mascot.layers, prev) : null), [mascot, prev, onion]);

  const dpr = useDevicePixelRatio();
  const { device: dz, css: cz } = crispScale(zoom, dpr);

  // Main pixels.
  useEffect(() => {
    const c = canvas.current;
    if (!c || !composite) return;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, c.width, c.height);
    const tmp = new OffscreenCanvas(w, h);
    const tctx = tmp.getContext("2d")!;
    if (onionData) {
      tctx.putImageData(new ImageData(onionData as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
      ctx.globalAlpha = 0.25;
      ctx.drawImage(tmp, 0, 0, w * dz, h * dz);
      ctx.globalAlpha = 1;
    }
    tctx.clearRect(0, 0, w, h);
    tctx.putImageData(new ImageData(composite as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
    ctx.drawImage(tmp, 0, 0, w * dz, h * dz);
  }, [composite, onionData, w, h, dz]);

  // Grid + hover cursor.
  useEffect(() => {
    const c = overlay.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, c.width, c.height);
    if (grid && zoom >= 6) {
      ctx.strokeStyle = "rgba(127,127,140,0.18)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < w; x++) {
        ctx.moveTo(x * dz + 0.5, 0);
        ctx.lineTo(x * dz + 0.5, h * dz);
      }
      for (let y = 1; y < h; y++) {
        ctx.moveTo(0, y * dz + 0.5);
        ctx.lineTo(w * dz, y * dz + 0.5);
      }
      ctx.stroke();
      if (mirror) {
        ctx.strokeStyle = "rgba(242,166,90,0.55)";
        ctx.beginPath();
        ctx.moveTo((w / 2) * dz + 0.5, 0);
        ctx.lineTo((w / 2) * dz + 0.5, h * dz);
        ctx.stroke();
      }
    }
    if (hover && mascot) {
      const [x, y] = hover;
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x * dz + 0.5, y * dz + 0.5, dz - 1, dz - 1);
      ctx.strokeStyle = "rgba(0,0,0,0.6)";
      ctx.strokeRect(x * dz - 0.5, y * dz - 0.5, dz + 1, dz + 1);
      if (mirror) ctx.strokeRect((w - 1 - x) * dz + 0.5, y * dz + 0.5, dz - 1, dz - 1);
    }
  }, [grid, zoom, dz, w, h, hover, mirror, mascot]);

  const toPixel = (e: React.PointerEvent): [number, number] | null => {
    const r = overlay.current!.getBoundingClientRect();
    const x = Math.floor((e.clientX - r.left) / cz);
    const y = Math.floor((e.clientY - r.top) / cz);
    return x >= 0 && y >= 0 && x < w && y < h ? [x, y] : null;
  };

  const layerVisible = mascot?.layers.find((l) => l.id === layerId)?.visible ?? true;

  const onDown = (e: React.PointerEvent) => {
    if (!mascot || !frame || e.button === 1) return;
    const p = toPixel(e);
    if (!p) return;
    const right = e.button === 2;
    const activeTool = right ? "eraser" : tool;
    const i = p[1] * w + p[0];
    if (activeTool === "picker" || e.altKey) {
      const topFirst = [...mascot.layers].reverse().filter((l) => l.visible).map((l) => frame.cels[l.id]!).filter(Boolean);
      const idx = pickIndex(topFirst, i);
      ed().set({ color: idx === 0 ? ed().color : idx, tool: idx === 0 ? ed().tool : "pencil" });
      return;
    }
    if (!layerVisible) return;
    const cel = frame.cels[layerId] ?? new Uint8Array(w * h);
    if (activeTool === "fill") {
      ed().apply((m) => {
        const f = currentAnim(m, animId)?.frames[frameIndex];
        return f ? withCel(m, animId, frameIndex, layerId, floodFill(f.cels[layerId] ?? cel, w, h, p[0], p[1], color)) : m;
      });
      return;
    }
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const working = cel.slice();
    paint(working, w, h, [p], activeTool === "eraser" ? 0 : color, mirror);
    drawing.current = { last: p, cel: working };
    ed().beginStroke();
    ed().strokeUpdate(working.slice());
  };

  const onMove = (e: React.PointerEvent) => {
    const p = toPixel(e);
    setHover(p);
    const d = drawing.current;
    if (!d || !p) return;
    const erase = (e.buttons & 2) !== 0 || tool === "eraser";
    paint(d.cel, w, h, linePoints(d.last[0], d.last[1], p[0], p[1]), erase ? 0 : color, mirror);
    d.last = p;
    ed().strokeUpdate(d.cel.slice());
  };

  const onUp = () => {
    if (drawing.current) {
      drawing.current = null;
      ed().endStroke();
    }
  };

  if (!mascot) return null;
  const cursor = !layerVisible ? "not-allowed" : tool === "picker" ? "copy" : "crosshair";

  return (
    <div className="relative shadow-[0_0_0_1px_var(--border-strong),0_20px_50px_-20px_rgba(0,0,0,0.5)]" style={{ width: w * cz, height: h * cz }}>
      <div className="checker absolute inset-0" style={{ backgroundSize: `${cz * 2}px ${cz * 2}px`, backgroundPosition: `0 0, 0 ${cz}px, ${cz}px -${cz}px, -${cz}px 0` }} />
      <canvas ref={canvas} width={w * dz} height={h * dz} className="pixelated absolute inset-0 size-full" />
      <canvas
        ref={overlay}
        width={w * dz}
        height={h * dz}
        className="absolute inset-0 size-full touch-none"
        style={{ cursor }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={() => setHover(null)}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  );
}
