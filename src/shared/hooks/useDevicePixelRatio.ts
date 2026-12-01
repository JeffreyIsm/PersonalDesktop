import { useEffect, useState } from "react";

/** Current devicePixelRatio, updated when the window moves to a display with different scaling. */
export function useDevicePixelRatio(): number {
  const [dpr, setDpr] = useState(() => (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1));
  useEffect(() => {
    const mq = window.matchMedia(`(resolution: ${dpr}dppx)`);
    const onChange = () => setDpr(window.devicePixelRatio || 1);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [dpr]);
  return dpr;
}

/**
 * For pixel-perfect art on scaled displays (125%, 150%…): every art pixel must
 * cover a whole number of *device* pixels. Returns that integer (`device`) and
 * the matching CSS size (`css`) closest to the requested scale.
 */
export function crispScale(scale: number, dpr: number): { device: number; css: number } {
  const device = Math.max(1, Math.round(scale * dpr));
  return { device, css: device / dpr };
}
