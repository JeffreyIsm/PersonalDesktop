import { beforeEach, describe, expect, it } from "vitest";
import { floodFill, linePoints, pickIndex, resizeCel, shift } from "./tools";
import { ops, useEditor } from "./editorStore";
import { createMascot } from "@/features/mascots/engine/model";

describe("tools", () => {
  it("draws continuous lines", () => {
    expect(linePoints(0, 0, 3, 0)).toEqual([[0, 0], [1, 0], [2, 0], [3, 0]]);
    expect(linePoints(0, 0, 2, 2)).toEqual([[0, 0], [1, 1], [2, 2]]);
  });
  it("flood fills only the connected region", () => {
    // 3x3 with a wall in the middle column
    const cel = new Uint8Array([0, 1, 0, 0, 1, 0, 0, 1, 0]);
    const out = floodFill(cel, 3, 3, 0, 0, 2);
    expect(Array.from(out)).toEqual([2, 1, 0, 2, 1, 0, 2, 1, 0]);
    expect(Array.from(cel)).toEqual([0, 1, 0, 0, 1, 0, 0, 1, 0]); // input untouched
  });
  it("picks the topmost visible color", () => {
    expect(pickIndex([new Uint8Array([0]), new Uint8Array([4])], 0)).toBe(4);
    expect(pickIndex([new Uint8Array([7]), new Uint8Array([4])], 0)).toBe(7);
  });
  it("resizes around the center", () => {
    const cel = new Uint8Array([1, 2, 3, 4]); // 2x2
    const big = resizeCel(cel, 2, 2, 4, 4);
    expect(big[1 * 4 + 1]).toBe(1);
    expect(big[2 * 4 + 2]).toBe(4);
    expect(Array.from(resizeCel(big, 4, 4, 2, 2))).toEqual([1, 2, 3, 4]);
  });
  it("shifts content", () => {
    expect(Array.from(shift(new Uint8Array([1, 0, 0, 0]), 2, 2, 1, 1))).toEqual([0, 0, 0, 1]);
  });
});

describe("editor history", () => {
  beforeEach(() => useEditor.getState().load(createMascot("T", 16)));

  it("undoes and redoes structural edits", () => {
    const s = useEditor.getState();
    const anim = s.mascot!.animations[0]!.id;
    s.apply(ops.addFrame(anim, 0));
    expect(useEditor.getState().mascot!.animations[0]!.frames.length).toBe(2);
    useEditor.getState().undo();
    expect(useEditor.getState().mascot!.animations[0]!.frames.length).toBe(1);
    useEditor.getState().redo();
    expect(useEditor.getState().mascot!.animations[0]!.frames.length).toBe(2);
  });

  it("treats a whole stroke as one undo step", () => {
    const s = useEditor.getState();
    const before = s.mascot;
    s.beginStroke();
    for (let i = 0; i < 5; i++) {
      const cel = new Uint8Array(256);
      cel.fill(1, 0, i + 1);
      useEditor.getState().strokeUpdate(cel);
    }
    useEditor.getState().endStroke();
    expect(useEditor.getState().past.length).toBe(1);
    useEditor.getState().undo();
    expect(useEditor.getState().mascot).toBe(before);
  });

  it("keeps event mappings consistent when deleting animations", () => {
    const s = useEditor.getState();
    s.apply(ops.deleteAnimation("happy"));
    const m = useEditor.getState().mascot!;
    expect(m.animations.some((a) => a.id === "happy")).toBe(false);
    expect(Object.values(m.events)).not.toContain("happy");
  });

  it("adds layers to every frame", () => {
    useEditor.getState().apply(ops.addLayer());
    const m = useEditor.getState().mascot!;
    const id = m.layers.at(-1)!.id;
    for (const a of m.animations) for (const f of a.frames) expect(f.cels[id]?.length).toBe(256);
  });
});
