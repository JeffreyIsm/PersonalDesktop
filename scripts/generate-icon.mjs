// Generates assets/branding/app-icon.png (1024x1024) from a 16x16 pixel-art
// design. Run `npm run generate:icons` to rebuild all platform icons.
import { mkdirSync, writeFileSync } from "node:fs";
import { encodePng, hexToRgba } from "./png.mjs";

const ART = [
  "................",
  ".oooooooooooooo.",
  "oaaaaaaaaaaaaaao",
  "oaaa##aaaa##aaao",
  "oaa#cc#aa#cc#aao",
  "oaa#cccccccc#aao",
  "oa#cccccccccc#ao",
  "oa#cc#cccc#cc#ao",
  "oa#cc#cccc#cc#ao",
  "oa#cpccccccpc#ao",
  "oa#cccc##cccc#ao",
  "oaa#cccccccc#aao",
  "oaaa########aaao",
  "oaaaaaaaaaaaaaao",
  ".oooooooooooooo.",
  "................",
];
const COLORS = {
  ".": "#00000000",
  o: "#2b2233",
  a: "#f2a65a",
  "#": "#2b2233",
  c: "#fff4e0",
  p: "#ff8fa3",
};

const SCALE = 64;
const N = ART.length * SCALE;
const rgba = new Uint8Array(N * N * 4);
for (let y = 0; y < N; y++) {
  for (let x = 0; x < N; x++) {
    const ch = ART[Math.floor(y / SCALE)][Math.floor(x / SCALE)];
    rgba.set(hexToRgba(COLORS[ch]), (y * N + x) * 4);
  }
}
mkdirSync("assets/branding", { recursive: true });
writeFileSync("assets/branding/app-icon.png", encodePng(N, N, rgba));
console.log("wrote assets/branding/app-icon.png");
