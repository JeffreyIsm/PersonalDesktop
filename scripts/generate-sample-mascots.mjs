// Generates the bundled sample mascots (assets/sample-mascots/*.json) in the
// tickbit.mascot v1 format. Art is built from simple shape primitives plus
// hand-drawn ASCII patches for faces and effects, on three layers:
// body / face / fx. Run: npm run generate:mascots [-- --preview <dir>]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { encodePng, hexToRgba } from "./png.mjs";

const W = 32;
const H = 32;

// ---------- primitives ----------
const cel = () => new Uint8Array(W * H);
const px = (c, x, y, v) => {
  if (x >= 0 && y >= 0 && x < W && y < H) c[y * W + x] = v;
};
const get = (c, x, y) => (x >= 0 && y >= 0 && x < W && y < H ? c[y * W + x] : 0);
function ellipse(c, cx, cy, rx, ry, v) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1) px(c, x, y, v);
    }
}
function rect(c, x0, y0, x1, y1, v) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) px(c, x, y, v);
}
function roundRect(c, x0, y0, x1, y1, v) {
  rect(c, x0 + 1, y0, x1 - 1, y1, v);
  rect(c, x0, y0 + 1, x1, y1 - 1, v);
}
function patch(c, x, y, rows, map) {
  rows.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch !== "." && map[ch] !== undefined) px(c, x + i, y + j, map[ch]);
    }),
  );
}
const mirror = (rows) => rows.map((r) => [...r].reverse().join(""));
function outline(c, v) {
  const src = c.slice();
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (src[y * W + x] !== 0) continue;
      if (get(src, x - 1, y) || get(src, x + 1, y) || get(src, x, y - 1) || get(src, x, y + 1)) px(c, x, y, v);
    }
}
function shade(c, cx, cy, rx, ry, from, to, t = 0.55) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (c[y * W + x] !== from) continue;
      if ((y + 0.5 - cy) / ry + 0.4 * ((x + 0.5 - cx) / rx) > t) c[y * W + x] = to;
    }
}

// ---------- shared palette slots ----------
// 0 transparent, 1 outline, 2 body, 3 body shade, 4 blush/tongue, 5 eyes/mouth,
// 6 highlight, 7 orange, 8 yellow, 9 blue, 10 green, 11 red, 12 lilac,
// 13-15 mascot-specific accents.

// ---------- bodies ----------
const EAR = ["b....", "bb...", "bpb..", "bppb.", "bbbbb", "bbbbb"];
function mochiBody(c, { dy = 0, sq = 0, dx = 0 }) {
  const cx = 16 + dx;
  const cy = 21 + dy;
  const rx = 10.5 + sq;
  const ry = 8 - sq * 0.75;
  const top = Math.round(cy - ry);
  const bottom = Math.round(cy + ry);
  patch(c, cx - 9, top - 3, EAR, { b: 2, p: 4 });
  patch(c, cx + 4, top - 3, mirror(EAR), { b: 2, p: 4 });
  ellipse(c, cx, cy, rx, ry, 2);
  rect(c, cx - 7, bottom - 1, cx - 4, bottom, 2);
  rect(c, cx + 3, bottom - 1, cx + 6, bottom, 2);
  patch(c, Math.round(cx + rx) - 1, cy - 3, ["..b", ".bb", "bb."], { b: 2 });
  shade(c, cx, cy, rx, ry, 2, 3);
  px(c, cx - 7, cy - 4, 6);
  px(c, cx - 6, cy - 5, 6);
  px(c, cx - 5, cy - 6, 6);
  outline(c, 1);
  return { cx, ey: Math.round(cy) - 1, top: top - 3, left: Math.round(cx - rx), right: Math.round(cx + rx), gap: 3, blush: true };
}

function boltBody(c, { dy = 0, sq = 0, dx = 0 }) {
  const cx = 16 + dx;
  const y0 = 8 + dy;
  rect(c, cx - 2, y0 - 6, cx + 1, y0 - 4, 15); // bulb
  rect(c, cx - 1, y0 - 3, cx, y0 - 1, 14); // antenna
  roundRect(c, cx - 9 - sq, y0 + Math.max(0, sq), cx + 8 + sq, y0 + 12, 2); // head
  rect(c, cx - 11 - sq, y0 + 5, cx - 10 - sq, y0 + 7, 14); // ear bolts
  rect(c, cx + 9 + sq, y0 + 5, cx + 10 + sq, y0 + 7, 14);
  rect(c, cx - 6, y0 + 13, cx + 5, y0 + 18, 2); // body
  rect(c, cx - 8, y0 + 14, cx - 7, y0 + 17, 14); // arms
  rect(c, cx + 6, y0 + 14, cx + 7, y0 + 17, 14);
  rect(c, cx - 5, 27, cx - 2, 28, 14); // feet stay planted
  rect(c, cx + 1, 27, cx + 4, 28, 14);
  rect(c, cx - 4, y0 + 19, cx - 3, 26, 14); // legs
  rect(c, cx + 2, y0 + 19, cx + 3, 26, 14);
  shade(c, cx, y0 + 9, 9, 10, 2, 3, 0.6);
  roundRect(c, cx - 7, y0 + 2 + Math.max(0, sq), cx + 6, y0 + 10, 13); // screen
  px(c, cx - 6, y0 + 3 + Math.max(0, sq), 6);
  rect(c, cx - 1, y0 + 15, cx, y0 + 16, 7); // chest light
  outline(c, 1);
  return { cx, ey: y0 + 5, top: y0 - 6, left: cx - 11, right: cx + 10, gap: 3, blush: false };
}

const LEAF = ["..lll.", ".lllll", "llll..", "ll...."];
function sproutBody(c, { dy = 0, sq = 0, dx = 0 }) {
  const cx = 16 + dx;
  const cy = 17 + dy;
  const rx = 8 + sq;
  const ry = 7 - sq * 0.6;
  const top = Math.round(cy - ry);
  rect(c, cx - 1, top - 2, cx, top, 15); // stem
  patch(c, cx - 7, top - 5, LEAF, { l: 15 });
  patch(c, cx + 1, top - 5, mirror(LEAF), { l: 15 });
  ellipse(c, cx, cy, rx, ry, 2);
  shade(c, cx, cy, rx, ry, 2, 3);
  px(c, cx - 5, cy - 4, 6);
  px(c, cx - 4, cy - 5, 6);
  // pot (static, drawn over the creature's bottom)
  const p = 16;
  rect(c, p - 9, 22, p + 8, 24, 13);
  for (let y = 25; y <= 30; y++) {
    const inset = Math.floor((y - 25) / 2);
    rect(c, p - 8 + inset, y, p + 7 - inset, y, 13);
    rect(c, p + 3 - inset, y, p + 7 - inset, y, 14);
  }
  rect(c, p + 4, 22, p + 8, 24, 14);
  outline(c, 1);
  rect(c, p - 8, 25, p + 7, 25, 1); // rim shadow line
  return { cx, ey: Math.round(cy) - 1, top: top - 5, left: Math.round(cx - rx), right: Math.round(cx + rx), gap: 2, blush: true };
}

// ---------- faces ----------
const EYES = {
  open: { w: 2, y: -1, rows: ["we", "ee", "ee"] },
  blink: { w: 2, y: 1, rows: ["ee"] },
  happy: { w: 3, y: 0, rows: [".e.", "e.e"] },
  sparkle: { w: 3, y: -1, rows: ["wee", "eee", "eew"] },
  up: { w: 2, y: -2, rows: ["ew", "ee"] },
  sleepy: { w: 3, y: 1, rows: ["eee"] },
  sad: { w: 2, y: 0, rows: ["ee", "ee"] },
  wide: { w: 3, y: -1, rows: ["wee", "eee", "eee"] },
};
const MOUTHS = {
  smile: { y: 0, rows: ["m..m", ".mm."] },
  open: { y: 0, rows: ["mmmm", "mppm", ".mm."] },
  big: { y: 0, rows: ["mmmm", "mppm", "mppm", ".mm."] },
  flat: { y: 1, rows: [".mm."] },
  o: { y: 0, rows: [".mm.", ".mm."] },
  frown: { y: 1, rows: [".mm.", "m..m"] },
  squiggle: { y: 1, rows: ["m.m.", ".m.m"] },
  small: { y: 1, rows: [".mm."] },
};
const FACE_MAP = { e: 5, w: 6, m: 5, p: 4 };

function placeEye(c, a, kind, side) {
  const e = EYES[kind];
  const x = side === "L" ? a.cx - e.w - a.gap : a.cx + a.gap;
  patch(c, x, a.ey + e.y, side === "R" && kind === "up" ? e.rows : e.rows, FACE_MAP);
}

function drawFace(c, a, f) {
  if (f.eyes === "confused") {
    placeEye(c, a, "wide", "L");
    patch(c, a.cx + a.gap, a.ey + 1, ["ee"], FACE_MAP);
  } else if (f.eyes === "wink") {
    placeEye(c, a, "happy", "L");
    placeEye(c, a, "open", "R");
  } else {
    placeEye(c, a, f.eyes, "L");
    placeEye(c, a, f.eyes, "R");
  }
  if (f.eyes === "sad") {
    px(c, a.cx - a.gap - 3, a.ey - 1, 5);
    px(c, a.cx - a.gap - 2, a.ey - 2, 5);
    px(c, a.cx + a.gap + 2, a.ey - 1, 5);
    px(c, a.cx + a.gap + 1, a.ey - 2, 5);
  }
  const m = MOUTHS[f.mouth];
  patch(c, a.cx - 2, a.ey + 3 + m.y, m.rows, FACE_MAP);
  if (f.blush && a.blush) {
    patch(c, a.cx - a.gap - 5, a.ey + 2, ["pp"], FACE_MAP);
    patch(c, a.cx + a.gap + 3, a.ey + 2, ["pp"], FACE_MAP);
  }
}

// ---------- effects ----------
const FX = {
  sparkleS: [["s"]],
  sparkle: [[".s.", "sss", ".s."]],
  star: [["..s..", "..s..", "sssss", "..s..", "..s.."]],
  heartS: [["h.h", "hhh", ".h."]],
  heart: [[".h.h.", "hhhhh", "hhhhh", ".hhh.", "..h.."]],
  question: [[".qqq.", "q...q", "...q.", "..q..", "..q..", ".....", "..q.."]],
  exclaim: [["hh", "hh", "hh", "hh", "..", "hh"]],
  zS: [["zzz", "..z", ".z.", "zzz"]],
  zB: [["zzzz", "...z", "..z.", ".z..", "zzzz"]],
  tear: [["t", "t"]],
  sweat: [[".t", "tt", "tt"]],
  d1: [["d"]],
  d2: [["dd", "dd"]],
  d3: [[".dd.", "dddd", "dddd", ".dd."]],
};
const FX_MAP = { s: 8, h: 11, q: 12, z: 9, t: 9, d: 12 };

function anchorPos(a, at) {
  switch (at) {
    case "TL": return [a.left - 1, a.top + 1];
    case "TR": return [a.right - 2, a.top + 1];
    case "T": return [a.cx - 2, a.top - 7];
    case "R": return [a.right + 1, a.ey - 6];
    case "L": return [a.left - 4, a.ey - 6];
    case "EYE": return [a.cx - a.gap - 1, a.ey + 2];
    default: return [a.cx, a.top];
  }
}

const CONFETTI = [
  [4, 2, 7], [9, 0, 10], [14, 3, 11], [20, 1, 8], [26, 2, 12], [29, 5, 9], [2, 8, 11], [24, 7, 10], [11, 6, 8], [18, 5, 7],
];

function drawFx(c, a, f, frameIndex) {
  for (const item of f.fx ?? []) {
    const [kind, at, ox = 0, oy = 0] = item;
    const [x, y] = anchorPos(a, at);
    const rows = FX[kind][0];
    // Keep effects fully inside the canvas.
    const px0 = Math.max(0, Math.min(W - rows[0].length, x + ox));
    const py0 = Math.max(0, Math.min(H - rows.length, y + oy));
    patch(c, px0, py0, rows, FX_MAP);
  }
  if (f.confetti) {
    for (const [x, y, color] of CONFETTI) {
      const yy = (y + frameIndex * 3) % 18;
      px(c, x, yy, color);
      px(c, x + ((frameIndex + x) % 2), yy + 1, color);
    }
  }
}

// ---------- animations ----------
const A = (id, name, category, loop, frames, speed = 1) => ({ id, name, category, loop, speed, frames });
const ANIMS = [
  A("idle", "Idle", "action", true, [
    { d: 520, eyes: "open", mouth: "smile" },
    { d: 440, dy: -1, eyes: "open", mouth: "smile" },
    { d: 520, eyes: "open", mouth: "smile" },
    { d: 110, eyes: "blink", mouth: "smile" },
    { d: 420, sq: 1, eyes: "open", mouth: "smile" },
  ]),
  A("happy", "Happy", "expression", true, [
    { d: 150, sq: 1, eyes: "happy", mouth: "open", blush: 1, fx: [["sparkleS", "TL"]] },
    { d: 170, dy: -2, sq: -1, eyes: "happy", mouth: "open", blush: 1, fx: [["sparkle", "TR"]] },
    { d: 150, sq: 1, eyes: "happy", mouth: "open", blush: 1 },
    { d: 190, dy: -1, eyes: "happy", mouth: "smile", blush: 1, fx: [["sparkle", "TL"]] },
  ]),
  A("excited", "Excited", "expression", false, [
    { d: 100, sq: 1, eyes: "sparkle", mouth: "big", fx: [["star", "TL", -1, -2]] },
    { d: 110, dy: -3, sq: -1, eyes: "sparkle", mouth: "big", fx: [["star", "TR", 1, -2], ["sparkleS", "L", 2, 4]] },
    { d: 100, dy: -1, eyes: "sparkle", mouth: "open" },
    { d: 100, sq: 1, eyes: "sparkle", mouth: "big", fx: [["star", "TR", 1, -2]] },
    { d: 110, dy: -3, sq: -1, eyes: "sparkle", mouth: "big", fx: [["star", "TL", -1, -2], ["sparkleS", "R", 0, 4]] },
    { d: 100, dy: -1, eyes: "sparkle", mouth: "open" },
    { d: 160, sq: 1, eyes: "happy", mouth: "open", blush: 1 },
    { d: 260, eyes: "happy", mouth: "smile", blush: 1 },
  ]),
  A("thinking", "Thinking", "expression", true, [
    { d: 420, eyes: "up", mouth: "flat", fx: [["d1", "TR", 1, 2]] },
    { d: 420, eyes: "up", mouth: "flat", fx: [["d1", "TR", 1, 2], ["d2", "TR", 2, -1]] },
    { d: 420, dy: -1, eyes: "up", mouth: "flat", fx: [["d1", "TR", 1, 2], ["d2", "TR", 2, -1], ["d3", "TR", 3, -6]] },
    { d: 700, eyes: "up", mouth: "flat", fx: [["d1", "TR", 1, 2], ["d2", "TR", 2, -1], ["d3", "TR", 3, -6]] },
  ]),
  A("confused", "Confused", "expression", true, [
    { d: 340, dx: -1, eyes: "confused", mouth: "squiggle", fx: [["question", "TR", 1, -4], ["sweat", "L", 2, 2]] },
    { d: 340, eyes: "confused", mouth: "squiggle", fx: [["question", "TR", 1, -5]] },
    { d: 340, dx: 1, eyes: "confused", mouth: "squiggle", fx: [["question", "TR", 1, -4], ["sweat", "L", 2, 3]] },
    { d: 340, eyes: "confused", mouth: "squiggle", fx: [["question", "TR", 1, -5]] },
  ]),
  A("sleepy", "Sleepy", "expression", true, [
    { d: 620, sq: 1, eyes: "sleepy", mouth: "small", fx: [["zS", "TR", 0, 0]] },
    { d: 620, eyes: "sleepy", mouth: "small", fx: [["zS", "TR", 1, -2]] },
    { d: 620, sq: 1, eyes: "sleepy", mouth: "small", fx: [["zS", "TR", 2, -4], ["zS", "TR", -1, 1]] },
    { d: 620, eyes: "sleepy", mouth: "small", fx: [["zB", "TR", 2, -8], ["zS", "TR", 0, -1]] },
  ]),
  A("sad", "Sad", "expression", true, [
    { d: 420, dy: 1, eyes: "sad", mouth: "frown", fx: [["tear", "EYE", 0, 0]] },
    { d: 360, dy: 1, eyes: "sad", mouth: "frown", fx: [["tear", "EYE", 0, 2]] },
    { d: 360, dy: 1, sq: 1, eyes: "sad", mouth: "frown", fx: [["tear", "EYE", 0, 4]] },
    { d: 600, dy: 1, eyes: "sad", mouth: "frown" },
  ]),
  A("encouraging", "Encouraging", "expression", true, [
    { d: 300, eyes: "wink", mouth: "smile", blush: 1, fx: [["heartS", "TR", 0, -1]] },
    { d: 300, dy: -1, eyes: "wink", mouth: "open", blush: 1, fx: [["heart", "TR", -1, -3]] },
    { d: 300, eyes: "wink", mouth: "smile", blush: 1, fx: [["heartS", "TR", 0, -1]] },
    { d: 360, dy: -1, eyes: "happy", mouth: "open", blush: 1, fx: [["heart", "TR", -1, -3], ["sparkleS", "TL"]] },
  ]),
  A("celebrating", "Celebrating", "action", true, [
    { d: 130, sq: 1, eyes: "happy", mouth: "big", blush: 1, confetti: 1 },
    { d: 130, dy: -3, sq: -1, eyes: "happy", mouth: "big", blush: 1, confetti: 1, fx: [["sparkle", "TL", -1, -1]] },
    { d: 130, dy: -4, sq: -1, eyes: "sparkle", mouth: "big", blush: 1, confetti: 1, fx: [["star", "TR", 1, -3]] },
    { d: 130, dy: -3, eyes: "happy", mouth: "big", blush: 1, confetti: 1 },
    { d: 130, sq: 1, eyes: "happy", mouth: "open", blush: 1, confetti: 1, fx: [["sparkle", "TR"]] },
    { d: 160, eyes: "happy", mouth: "open", blush: 1, confetti: 1 },
  ]),
  A("reminding", "Reminding", "expression", true, [
    { d: 260, eyes: "wide", mouth: "o", fx: [["exclaim", "TR", 1, -3]] },
    { d: 260, dy: -1, eyes: "wide", mouth: "o", fx: [["exclaim", "TR", 1, -5]] },
    { d: 260, eyes: "wide", mouth: "o", fx: [["exclaim", "TR", 1, -3]] },
    { d: 420, eyes: "blink", mouth: "smile", fx: [["exclaim", "TR", 1, -4]] },
  ]),
];

const EVENTS = {
  idle: "idle",
  click: "excited",
  reminder: "reminding",
  routineDue: "reminding",
  taskDue: "reminding",
  eventUpcoming: "thinking",
  taskCompleted: "happy",
  routineCompleted: "celebrating",
  random: "encouraging",
};

// ---------- encoding ----------
function rle(pixels) {
  if (pixels.every((v) => v === 0)) return "";
  const out = [];
  for (let i = 0; i < pixels.length; ) {
    const v = pixels[i];
    let n = 1;
    while (i + n < pixels.length && pixels[i + n] === v) n++;
    out.push(n === 1 ? String(v) : `${v}*${n}`);
    i += n;
  }
  return out.join(",");
}

function build(def) {
  const animations = ANIMS.map((anim) => ({
    id: anim.id,
    name: anim.name,
    category: anim.category,
    loop: anim.loop,
    speed: anim.speed,
    frames: anim.frames.map((f, i) => {
      const body = cel();
      const face = cel();
      const fx = cel();
      const a = def.body(body, f);
      drawFace(face, a, f);
      drawFx(fx, a, f, i);
      const cels = {};
      for (const [id, c] of [["body", body], ["face", face], ["fx", fx]]) {
        const enc = rle(c);
        if (enc) cels[id] = enc;
      }
      return { id: `${anim.id}-${i + 1}`, duration: f.d, cels, _raw: [body, face, fx] };
    }),
  }));
  return {
    project: {
      format: "tickbit.mascot",
      formatVersion: 1,
      id: def.id,
      name: def.name,
      description: def.description,
      author: "TickBit",
      width: W,
      height: H,
      palette: def.palette,
      layers: [
        { id: "body", name: "Body", visible: true, opacity: 1 },
        { id: "face", name: "Face", visible: true, opacity: 1 },
        { id: "fx", name: "Effects", visible: true, opacity: 1 },
      ],
      animations: animations.map((a) => ({ ...a, frames: a.frames.map(({ _raw, ...f }) => f) })),
      events: EVENTS,
      messages: def.messages,
      createdAt: "2026-12-01T00:00:00Z",
      updatedAt: "2026-12-01T00:00:00Z",
      extensions: {},
    },
    animations,
  };
}

const COMMON = ["#00000000", "#2b2233"];
const FXC = ["#f2a65a", "#ffd966", "#7dcfff", "#9ece6a", "#f7768e", "#a99cf5"];
const MASCOTS = [
  {
    file: "mochi",
    id: "6f1d2c3a-1b2c-4d5e-8f90-a1b2c3d4e5f6",
    name: "Mochi",
    description: "A squishy cream cat-blob who loves a good streak.",
    palette: [...COMMON, "#fff4e0", "#f0d2b0", "#ff9db0", "#2b2233", "#ffffff", ...FXC, "#fff4e0", "#f0d2b0", "#f2a65a"],
    body: mochiBody,
    messages: {
      click: ["Mrrp! Hi!", "Hehe, that tickles!", "Squish me again!", "I believe in you!"],
      taskCompleted: ["Purrfect!", "One down!"],
    },
  },
  {
    file: "bolt",
    id: "7a2e3d4b-2c3d-4e5f-9a01-b2c3d4e5f607",
    name: "Bolt",
    description: "A tiny robot running your productivity subroutines.",
    palette: [...COMMON, "#c8d3f5", "#8e9ac2", "#ff9db0", "#7dfff0", "#ffffff", ...FXC, "#1f2335", "#5b6488", "#ff5f6d"],
    body: boltBody,
    messages: {
      click: ["Beep boop!", "Systems nominal.", "Processing... you're awesome.", "Battery at 100%!"],
      taskCompleted: ["Task executed successfully.", "Objective complete!"],
    },
  },
  {
    file: "sprout",
    id: "8b3f4e5c-3d4e-4f60-8b12-c3d4e5f60718",
    name: "Sprout",
    description: "A little seedling that grows with every habit.",
    palette: [...COMMON, "#9ed46a", "#6fa84a", "#ff9db0", "#2b2233", "#ffffff", ...FXC, "#d9774b", "#a8532f", "#4f8a3a"],
    body: sproutBody,
    messages: {
      click: ["Growing every day!", "Hi friend!", "Water break?", "Leaf it to me!"],
      routineCompleted: ["Look at us grow!", "Another ring on the tree!"],
    },
  },
];

// ---------- output ----------
const outDir = "assets/sample-mascots";
mkdirSync(outDir, { recursive: true });
const previewIdx = process.argv.indexOf("--preview");
const previewDir = previewIdx > 0 ? process.argv[previewIdx + 1] : null;

for (const def of MASCOTS) {
  const { project, animations } = build(def);
  writeFileSync(join(outDir, `${def.file}.json`), JSON.stringify(project));
  console.log(`wrote ${def.file}.json (${animations.length} animations)`);

  if (previewDir) {
    // Sprite sheet: one row per animation, frames left→right, 4x scale.
    const S = 4;
    const cols = Math.max(...animations.map((a) => a.frames.length));
    const sw = cols * (W + 2) * S;
    const sh = animations.length * (H + 2) * S;
    const img = new Uint8Array(sw * sh * 4).fill(255);
    const pal = def.palette.map(hexToRgba);
    animations.forEach((a, r) =>
      a.frames.forEach((f, ci) => {
        for (let y = 0; y < H; y++)
          for (let x = 0; x < W; x++) {
            let idx = 0;
            for (const layer of f._raw) if (layer[y * W + x]) idx = layer[y * W + x];
            const col = idx ? pal[idx] : (x + y) % 2 ? [235, 235, 240, 255] : [250, 250, 252, 255];
            for (let sy = 0; sy < S; sy++)
              for (let sx = 0; sx < S; sx++) {
                const X = (ci * (W + 2) + x) * S + sx;
                const Y = (r * (H + 2) + y) * S + sy;
                img.set(col, (Y * sw + X) * 4);
              }
          }
      }),
    );
    mkdirSync(previewDir, { recursive: true });
    writeFileSync(join(previewDir, `${def.file}-sheet.png`), encodePng(sw, sh, img));
  }
}
