import { describe, expect, it } from "vitest";
import { bump, peakFor, thinned } from "../src/grid/bulge";
import { layout, nearest, rowsIn, rungFor } from "../src/grid/layout";

const random = (n: number) => { let s = 7; return Array.from({ length: n }, () => ((s = (s * 48271) % 2147483647) / 2147483647)); };
const shapes = (n: number) => random(n).map((r) => [4 / 3, 3 / 4, 1, 16 / 9, 3, 2 / 3][Math.floor(r * 6)]!);
const days = (n: number) => { let d = 0; return random(n * 2).slice(n).map((r) => (r < 0.3 ? ++d : d)); };

describe("the ladder", () => {
  for (const width of [390, 820, 1440, 2560]) for (const squares of [false, true]) for (let rung = 0; rung < 6; rung++) {
    it(`${width} wide, step ${rung}${squares ? ", square" : ""}: nothing overlaps, everything is inside`, () => {
      const n = 700, l = layout({ width, aspects: shapes(n), groups: days(n), rung: rungFor(rung, width, 850, squares) });
      let last = 0;
      expect(l.rows[0]!.start).toBe(0);
      expect(l.rows.at(-1)!.end).toBe(n);
      l.rows.forEach((r, k) => {
        expect(r.top).toBeGreaterThanOrEqual(last - 0.01);
        last = r.bottom;
        if (k) expect(r.start).toBe(l.rows[k - 1]!.end);
        for (let i = r.start; i < r.end; i++) {
          expect(l.w[i]).toBeGreaterThan(5);
          expect(l.x[i]! + l.w[i]!).toBeLessThanOrEqual(width + 0.6);
          if (i > r.start) expect(l.x[i]).toBeGreaterThanOrEqual(l.x[i - 1]! + l.w[i - 1]! - 0.1);
        }
      });
      expect(l.height).toBeGreaterThanOrEqual(last);
    });
  }
  it("fills every row but the last from edge to edge", () => {
    const n = 500, l = layout({ width: 1200, aspects: shapes(n), groups: days(n), rung: rungFor(2, 1200, 800) });
    for (const r of l.rows.slice(0, -1)) expect(l.x[r.end - 1]! + l.w[r.end - 1]!).toBeCloseTo(1200, 0);
    const heights = l.rows.slice(0, -1).map((r) => r.bottom - r.top);
    expect(Math.min(...heights)).toBeGreaterThan(95);
    expect(Math.max(...heights)).toBeLessThan(361);
  });
  it("puts each day's date over its first photo, once", () => {
    const g = days(300), l = layout({ width: 1200, aspects: shapes(300), groups: g, rung: rungFor(2, 1200, 800) });
    expect(l.headings.map((h) => h.index)).toEqual(g.flatMap((d, i) => (i === 0 || d !== g[i - 1] ? [i] : [])));
    for (const h of l.headings) { expect(h.y).toBeLessThan(l.y[h.index]!); expect(h.x).toBeCloseTo(l.x[h.index]!, 2); }
  });
  it("gets closer at every step", () => {
    for (const w of [390, 1440]) { const seen = [0, 1, 2, 3, 4, 5].map((r) => layout({ width: w, aspects: shapes(400), groups: null, rung: rungFor(r, w, 850) }).height); expect(seen).toEqual([...seen].sort((a, b) => b - a)); }
  });
  it("copes with nothing, one photo, and no known sizes", () => {
    const rung = rungFor(2, 390, 800);
    expect(layout({ width: 390, aspects: [], groups: [], rung }).height).toBe(0);
    expect(layout({ width: 390, aspects: [1.5], groups: [1], rung }).rows).toHaveLength(1);
    expect(layout({ width: 390, aspects: [NaN, 0, 1], groups: null, rung }).rows.at(-1)!.end).toBe(3);
  });
  it("lays out 50,000 photos quickly", () => {
    const a = shapes(50000), g = days(50000), t = performance.now();
    layout({ width: 1440, aspects: a, groups: g, rung: rungFor(2, 1440, 850) });
    expect(performance.now() - t).toBeLessThan(400);
  });
  it("finds rows and the photo under a point", () => {
    const l = layout({ width: 1200, aspects: shapes(500), groups: null, rung: rungFor(2, 1200, 800) });
    const [a, b] = rowsIn(l.rows, 2000, 2600);
    expect(l.rows[a]!.bottom).toBeGreaterThan(2000);
    expect(a === 0 || l.rows[a - 1]!.bottom <= 2000).toBe(true);
    expect(l.rows[b - 1]!.top).toBeLessThan(2600);
    const i = 123;
    expect(nearest(l, l.x[i]! + l.w[i]! / 2, l.y[i]! + 5)).toBe(i);
  });
});

describe("the edge timeline", () => {
  it("bends most at the finger and not at all far away", () => {
    expect(bump(0, 100)).toBe(1);
    expect(bump(60, 100)).toBeGreaterThan(0);
    expect(bump(60, 100)).toBeLessThan(1);
    expect(bump(200, 100)).toBe(0);
  });
  it("always clears the finger", () => { for (const depth of [0, 20, 44, 70]) expect(20 + peakFor(depth) - depth).toBeGreaterThanOrEqual(28); });
  it("keeps labels apart", () => {
    const s = thinned(Array.from({ length: 200 }, (_, i) => ({ index: i * 10, label: String(i), time: 0 })), 2000, 600, 30);
    for (let i = 1; i < s.length; i++) expect(s[i]!.at - s[i - 1]!.at).toBeGreaterThanOrEqual(30);
  });
});
