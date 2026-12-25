import { describe, expect, it } from "vitest";
import { cropTo, dragCrop, fillScale, outputSize, turnPoint, turnRect } from "../src/editor/geometry";
import { PLAIN, UNTOUCHED, isUntouched, type Tone } from "../src/editor/recipe";
import { applyTone, channelTable } from "../src/editor/tone";

const apply = (t: Partial<Tone>, px: number[], w = 1, h = 1) => { const d = Uint8ClampedArray.from(px); applyTone(d, w, h, { ...PLAIN, ...t }); return [...d]; };

describe("light and colour", () => {
  it("nothing moved, nothing changes", () => { expect(apply({}, [10, 120, 250, 255])).toEqual([10, 120, 250, 255]); expect([...channelTable(PLAIN, 1)]).toEqual(Array.from({ length: 256 }, (_, i) => i)); });
  it("a stop of exposure doubles the light, not the number", () => {
    const [r] = apply({ exposure: 1 }, [100, 100, 100, 255]);
    expect(r).toBeGreaterThan(134); expect(r).toBeLessThan(142);
  });
  it("no slider ever makes a brighter pixel darker than a dimmer one", () => {
    for (const t of [{ exposure: 1.5 }, { contrast: 1 }, { contrast: -1 }, { highlights: -1 }, { shadows: 1 }, { shadows: -1 }, { whites: 1 }, { blacks: -1 }, { fade: 0.08 }]) {
      const x = channelTable({ ...PLAIN, ...t }, 1);
      for (let i = 1; i < 256; i++) expect(x[i]!).toBeGreaterThanOrEqual(x[i - 1]! - 1);
    }
  });
  it("no colour at -1", () => { const [r, g, b] = apply({ saturation: -1 }, [200, 60, 30, 255]); expect(r).toBe(g); expect(g).toBe(b); });
  it("warm lifts red and lowers blue", () => { const [r, g, b] = apply({ temperature: 0.5 }, [100, 100, 100, 255]); expect(r).toBeGreaterThan(100); expect(g).toBe(100); expect(b).toBeLessThan(100); });
  it("vibrance spares what is already strong", () => {
    const dull = apply({ vibrance: 1 }, [130, 110, 110, 255]), strong = apply({ vibrance: 1 }, [250, 20, 20, 255]);
    expect((dull[0]! - dull[1]!) / 20).toBeGreaterThan((strong[0]! - strong[1]!) / 230);
  });
  it("leaves transparency alone", () => expect(apply({ exposure: 1, saturation: 1 }, [10, 20, 30, 77])[3]).toBe(77));
  it("sharpening bites at an edge and leaves flat areas", () => {
    const px: number[] = []; for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) { const v = x < 5 ? 80 : 160; px.push(v, v, v, 255); }
    const out = apply({ sharpen: 1 }, px, 9, 9), at = (x: number) => out[(4 * 9 + x) * 4]!;
    expect(at(0)).toBe(80); expect(at(4)).toBeLessThan(80); expect(at(5)).toBeGreaterThan(160);
  });
  it("the vignette darkens corners, not the middle", () => {
    const out = apply({ vignette: -0.6 }, Array(9 * 9 * 4).fill(200), 9, 9);
    expect(out[0]).toBeLessThan(120); expect(out[(4 * 9 + 4) * 4]).toBeGreaterThan(197);
  });
});

describe("shape", () => {
  it("turning swaps the sides; the crop and the size limit count", () => {
    expect(outputSize(4000, 3000, { ...UNTOUCHED, turn: 1 })).toEqual([3000, 4000]);
    expect(outputSize(4000, 3000, { ...UNTOUCHED, crop: { x: 0, y: 0, w: 0.5, h: 1 } }, 1500)).toEqual([1000, 1500]);
  });
  it("four quarter turns come home", () => {
    let p: [number, number] = [0.2, 0.7], r = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };
    for (let i = 0; i < 4; i++) { p = turnPoint(p); r = turnRect(r); }
    expect(p[0]).toBeCloseTo(0.2); expect(r.x).toBeCloseTo(0.1); expect(r.h).toBeCloseTo(0.4);
  });
  it("a straightened picture covers its corners", () => {
    for (const a of [1, -7, 15]) {
      const w = 1600, h = 900, s = fillScale(w, h, a), t = (a * Math.PI) / 180;
      for (const [x, y] of [[w / 2, h / 2], [-w / 2, h / 2]]) {
        const u = (x! * Math.cos(t) + y! * Math.sin(t)) / s, v = (-x! * Math.sin(t) + y! * Math.cos(t)) / s;
        expect(Math.abs(u)).toBeLessThanOrEqual(w / 2 + 1e-6); expect(Math.abs(v)).toBeLessThanOrEqual(h / 2 + 1e-6);
      }
    }
  });
  it("a chosen shape holds while its corner is dragged", () => {
    const c = cropTo(1, { x: 0, y: 0, w: 1, h: 1 }, 4000, 3000);
    expect((c.w * 4000) / (c.h * 3000)).toBeCloseTo(1);
    for (const h of ["nw", "se", "e", "n"]) {
      const d = dragCrop(c, h, 0.1, -0.12, 1, 4000, 3000);
      expect((d.w * 4000) / (d.h * 3000)).toBeCloseTo(1);
      expect(d.x).toBeGreaterThanOrEqual(-1e-9); expect(d.y + d.h).toBeLessThanOrEqual(1 + 1e-9);
    }
  });
  it("can't be dragged out of the picture or down to nothing", () => {
    const d = dragCrop({ x: 0, y: 0, w: 1, h: 1 }, "w", 5, 0, null, 100, 100);
    expect(d.w).toBeGreaterThanOrEqual(0.049);
    expect(dragCrop({ x: 0.2, y: 0.2, w: 0.5, h: 0.5 }, "move", 9, -9, null, 1, 1)).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
  });
  it("knows when there is nothing to save", () => { expect(isUntouched(UNTOUCHED)).toBe(true); expect(isUntouched({ ...UNTOUCHED, tone: { ...PLAIN, tint: 0.1 } })).toBe(false); });
});
