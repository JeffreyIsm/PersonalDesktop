import { UserError } from "@/shared/api/ipc";
/**
 * `rle1` cel encoding: comma-separated tokens, each `index` or `index*count`.
 * Mirrors `decode_rle` in src-tauri/src/features/mascots/format.rs.
 */
export function encodeRle(pixels: Uint8Array): string {
  let allZero = true;
  for (let i = 0; i < pixels.length; i++) {
    if (pixels[i] !== 0) {
      allZero = false;
      break;
    }
  }
  if (allZero) return "";
  const out: string[] = [];
  let i = 0;
  while (i < pixels.length) {
    const v = pixels[i]!;
    let n = 1;
    while (i + n < pixels.length && pixels[i + n] === v) n++;
    out.push(n === 1 ? String(v) : `${v}*${n}`);
    i += n;
  }
  return out.join(",");
}

export function decodeRle(data: string, length: number): Uint8Array {
  const out = new Uint8Array(length);
  if (!data) return out;
  let pos = 0;
  for (const token of data.split(",")) {
    const star = token.indexOf("*");
    const value = Number(star === -1 ? token : token.slice(0, star));
    const count = star === -1 ? 1 : Number(token.slice(star + 1));
    if (!Number.isFinite(value) || !Number.isFinite(count)) throw new UserError("This mascot file is damaged and can't be opened.");
    out.fill(value, pos, Math.min(length, pos + count));
    pos += count;
  }
  return out;
}
