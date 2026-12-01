import { describe, expect, it } from "vitest";
import { zipSync } from "fflate";
import { buildPalette, filesFromZip, groupFrames, parseFramePath, parseManifest } from "./importPack";
import { buildMascotPrompt, PACK_ANIMATIONS } from "./prompt";

describe("frame paths", () => {
  it("understands folders and suffixes", () => {
    expect(parseFramePath("pebble/idle/2.png")).toEqual({ anim: "idle", index: 2 });
    expect(parseFramePath("idle_3.png")).toEqual({ anim: "idle", index: 3 });
    expect(parseFramePath("Happy-10.PNG")).toEqual({ anim: "happy", index: 10 });
    expect(parseFramePath("pack\\sleepy\\1.png")).toEqual({ anim: "sleepy", index: 1 });
  });
  it("ignores non-frames and junk", () => {
    expect(parseFramePath("tickbit.json")).toBeNull();
    expect(parseFramePath("__MACOSX/idle/._1.png")).toBeNull();
    expect(parseFramePath("contact-sheet.png")).toBeNull();
  });
  it("sorts frames numerically, not alphabetically", () => {
    const f = (path: string) => ({ path, bytes: new Uint8Array() });
    const groups = groupFrames([f("idle/10.png"), f("idle/2.png"), f("idle/1.png"), f("happy/1.png")]);
    expect(groups.get("idle")!.map((x) => x.path)).toEqual(["idle/1.png", "idle/2.png", "idle/10.png"]);
    expect([...groups.keys()].sort()).toEqual(["happy", "idle"]);
  });
});

describe("manifest", () => {
  it("is lenient about bad input", () => {
    expect(parseManifest("not json")).toEqual({ animations: {}, messages: {} });
    const m = parseManifest(JSON.stringify({ name: "Pebble", size: 999, animations: { Idle: { frameMs: 400, loop: true } }, messages: { click: ["hi", 3, ""] } }));
    expect(m.name).toBe("Pebble");
    expect(m.size).toBeUndefined();
    expect(m.animations.idle).toEqual({ frameMs: 400, loop: true, frames: undefined });
    expect(m.messages.click).toEqual(["hi"]);
  });
});

describe("palette", () => {
  it("maps transparent pixels to index 0 and shares colours across frames", () => {
    const px = (...colors: number[][]) => new Uint8ClampedArray(colors.flat());
    const a = px([255, 0, 0, 255], [0, 0, 0, 0]);
    const b = px([0, 0, 0, 10], [255, 0, 0, 255]);
    const { palette, indexed } = buildPalette([a, b]);
    expect(palette).toEqual(["#00000000", "#ff0000"]);
    expect(Array.from(indexed[0]!)).toEqual([1, 0]);
    expect(Array.from(indexed[1]!)).toEqual([0, 1]);
  });
  it("quantizes when there are too many colours", () => {
    const n = 4096;
    const frame = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) frame.set([(i * 7) & 255, (i * 13) & 255, (i * 29) & 255, 255], i * 4);
    const { palette } = buildPalette([frame]);
    expect(palette.length).toBeLessThanOrEqual(256);
  });
});

describe("zip + prompt", () => {
  it("reads zip contents and skips folders", () => {
    const zip = zipSync({ "pebble/tickbit.json": new TextEncoder().encode("{}"), "pebble/idle/1.png": new Uint8Array([1, 2, 3]) });
    expect(filesFromZip(zip).map((f) => f.path).sort()).toEqual(["pebble/idle/1.png", "pebble/tickbit.json"]);
  });
  it("prompt includes the size, name and every animation", () => {
    const p = buildMascotPrompt({ name: "Pebble", description: "a round rock", size: 48 });
    expect(p).toContain("exactly 48x48 pixels");
    expect(p).toContain('"name": "Pebble"');
    for (const a of PACK_ANIMATIONS) expect(p).toContain(`${a.id}/1.png`.split("/")[0]);
    expect(p).toContain("pebble.zip");
  });
});
