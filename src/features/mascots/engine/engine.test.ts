import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decodeRle, encodeRle } from "./codec";
import { MASCOT_EVENTS, migrateProject, resolveAnimation } from "./format";
import { composeFrame } from "./render";
import { createMascot, decodeMascot, encodeMascot } from "./model";
import { frameAt } from "./player";

describe("rle codec", () => {
  it("round-trips arbitrary pixels", () => {
    const px = new Uint8Array([0, 0, 0, 3, 3, 1, 0, 255, 255, 255]);
    expect(decodeRle(encodeRle(px), px.length)).toEqual(px);
  });
  it("encodes empty cels as an empty string", () => {
    expect(encodeRle(new Uint8Array(64))).toBe("");
    expect(decodeRle("", 4)).toEqual(new Uint8Array(4));
  });
  it("uses runs", () => {
    expect(encodeRle(new Uint8Array([2, 2, 2, 2, 1]))).toBe("2*4,1");
  });
});

describe("player", () => {
  const t = { durations: [100, 200, 100], speed: 1, loop: true };
  it("picks frames by elapsed time and loops", () => {
    expect(frameAt(t, 0).index).toBe(0);
    expect(frameAt(t, 150).index).toBe(1);
    expect(frameAt(t, 350).index).toBe(2);
    expect(frameAt(t, 420).index).toBe(0);
  });
  it("respects speed", () => {
    expect(frameAt({ ...t, speed: 2 }, 60).index).toBe(1);
  });
  it("finishes non-looping animations on the last frame", () => {
    expect(frameAt({ ...t, loop: false }, 1000)).toEqual({ index: 2, done: true });
  });
});

describe("event resolution", () => {
  const anims = [{ id: "idle" }, { id: "happy" }, { id: "ping" }];
  it("uses direct mappings", () => {
    expect(resolveAnimation({ animations: anims, events: { idle: "idle", taskDue: "ping" } }, "taskDue")).toBe("ping");
  });
  it("falls back through the event chain", () => {
    // routineCompleted → taskCompleted → idle
    expect(resolveAnimation({ animations: anims, events: { idle: "idle", taskCompleted: "happy" } }, "routineCompleted")).toBe("happy");
    expect(resolveAnimation({ animations: anims, events: { idle: "idle" } }, "routineDue")).toBe("idle");
  });
  it("ignores mappings to missing animations", () => {
    expect(resolveAnimation({ animations: anims, events: { idle: "idle", click: "gone" } }, "click")).toBe("idle");
  });
  it("handles unknown future event keys", () => {
    expect(resolveAnimation({ animations: anims, events: {} }, "someFutureEvent")).toBe("idle");
  });
});

describe("model", () => {
  it("new mascots encode/decode losslessly", () => {
    const m = createMascot("Test", 16);
    m.animations[0]!.frames[0]!.cels.body![5] = 3;
    const back = decodeMascot(encodeMascot(m));
    expect(back.animations[0]!.frames[0]!.cels.body![5]).toBe(3);
    expect(back.width).toBe(16);
  });
  it("still reads files from the Daybit era", () => {
    const old = { ...encodeMascot(createMascot("Old", 16)), format: "daybit.mascot" };
    expect(decodeMascot(old).format).toBe("tickbit.mascot");
  });
  it("rejects foreign files and future versions", () => {
    expect(() => migrateProject({ format: "other" })).toThrow();
    expect(() => migrateProject({ format: "tickbit.mascot", formatVersion: 99 })).toThrow();
  });
  it("composites layers bottom to top", () => {
    const m = createMascot("Test", 16);
    const f = m.animations[0]!.frames[0]!;
    f.cels.body![0] = 1;
    f.cels.face![0] = 2;
    const px = composeFrame(m, m.layers, f);
    // palette[2] = #5d275d (face wins)
    expect([px[0], px[1], px[2], px[3]]).toEqual([0x5d, 0x27, 0x5d, 255]);
  });
});

describe("bundled sample mascots", () => {
  const dir = join(__dirname, "../../../../assets/sample-mascots");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  it("exist", () => expect(files.length).toBeGreaterThanOrEqual(3));
  for (const file of files) {
    it(`${file} decodes and maps every event to a real animation`, () => {
      const raw = JSON.parse(readFileSync(join(dir, file), "utf8"));
      const m = decodeMascot(raw);
      expect(m.animations.length).toBeGreaterThanOrEqual(10);
      for (const e of MASCOT_EVENTS) {
        const id = resolveAnimation(m, e.key);
        expect(m.animations.some((a) => a.id === id)).toBe(true);
      }
      for (const a of m.animations) for (const f of a.frames) for (const cel of Object.values(f.cels)) expect(cel.length).toBe(m.width * m.height);
    });
  }
});
