/** Where every photo goes. Pure arithmetic over numbers, so ten thousand photos lay out in a few milliseconds. */

export type RungKind = "rows" | "squares" | "years";
export interface Rung { name: string; kind: RungKind; /** Row height to aim for, or tile side. */ size: number; gap: number; group: "day" | "month" | "none" }

/** The ladder, from one photo to whole years. Named, because the view room and screen readers say the name. */
export const RUNG_NAMES = ["One by one", "Large", "Medium", "Small", "Tiny", "Stamps", "Years"] as const;
export const LAST_RUNG = RUNG_NAMES.length - 1;

export function rungFor(n: number, width: number, height: number, squares = false): Rung {
  const phone = width < 600;
  const cols = (c: number, gap: number) => (width - gap * (c - 1)) / c;
  const wide = (side: number, gap: number) => cols(Math.max(4, Math.round((width + gap) / (side + gap))), gap);
  const name = RUNG_NAMES[n]!;
  switch (n) {
    case 0: return { name, kind: "rows", size: phone ? Infinity : Math.max(320, height * 0.78), gap: phone ? 6 : 8, group: "day" };
    case 1: return squares ? { name, kind: "squares", size: phone ? cols(2, 3) : wide(300, 4), gap: phone ? 3 : 4, group: "month" } : { name, kind: "rows", size: phone ? width * 0.52 : Math.min(420, Math.max(250, height * 0.42)), gap: phone ? 3 : 5, group: "day" };
    case 2: return squares ? { name, kind: "squares", size: phone ? cols(3, 3) : wide(176, 4), gap: phone ? 3 : 4, group: "month" } : { name, kind: "rows", size: phone ? width * 0.33 : 190, gap: phone ? 3 : 4, group: "day" };
    case 3: return { name, kind: "squares", size: phone ? cols(4, 2) : wide(112, 3), gap: phone ? 2 : 3, group: "month" };
    case 4: return { name, kind: "squares", size: phone ? cols(6, 2) : wide(72, 2), gap: 2, group: "month" };
    case 5: return { name, kind: "squares", size: phone ? cols(10, 1) : wide(42, 1), gap: 1, group: "month" };
    default: return { name, kind: "years", size: 0, gap: 0, group: "none" };
  }
}

export interface Heading { index: number; x: number; y: number; w: number; month: boolean }
export interface Row { top: number; bottom: number; start: number; end: number }
export interface Layout { x: Float32Array; y: Float64Array; w: Float32Array; h: Float32Array; rows: Row[]; headings: Heading[]; height: number; rung: Rung }

export interface LayoutInput {
  width: number;
  /** Width over height of each photo. */
  aspects: ArrayLike<number>;
  /** Which day (or month) each belongs to; a change of number starts a new group. Null for orders with no dates. */
  groups: ArrayLike<number> | null;
  rung: Rung;
  top?: number;
}

const DAY_HEAD = 34, MONTH_HEAD = 56, DAY_GAP = 18;

export function layout(o: LayoutInput): Layout {
  const n = o.aspects.length;
  const out: Layout = { x: new Float32Array(n), y: new Float64Array(n), w: new Float32Array(n), h: new Float32Array(n), rows: [], headings: [], height: o.top ?? 0, rung: o.rung };
  if (!n || o.width <= 0) return out;
  if (o.rung.kind === "squares") squares(o, out); else if (o.rung.kind === "rows") flow(o, out);
  return out;
}

function squares(o: LayoutInput, out: Layout): void {
  const { width, groups, rung } = o, n = o.aspects.length;
  const cols = Math.max(1, Math.round((width + rung.gap) / (rung.size + rung.gap)));
  const side = (width - rung.gap * (cols - 1)) / cols;
  // A month needs room for its name; short months share a line, so one with two photos doesn't leave the rest empty.
  const need = Math.max(1, Math.ceil(116 / (side + rung.gap)));
  let y = o.top ?? 0;
  for (let i = 0; i < n; ) {
    if (groups) {
      const band: [number, number, number][] = [];
      for (let s = i, col = 0; s < n; ) {
        let e = s + 1;
        while (e < n && groups[e] === groups[s]) e++;
        if (band.length && col + Math.max(need, e - s) > cols) break;
        band.push([s, e, col]);
        if (e - s > cols) break;
        col += Math.max(need, e - s) + (side < 90 ? 1 : 0);
        s = e;
      }
      if (i) y += 10;
      for (const [s, e, col] of band) { const x = col * (side + rung.gap); out.headings.push({ index: s, x, y, w: band.length > 1 ? Math.max(need, e - s) * (side + rung.gap) - 8 : width, month: true }); }
      y += MONTH_HEAD;
      if (band.length > 1) {
        for (const [s, e, col] of band) for (let k = s; k < e; k++) { out.x[k] = (col + k - s) * (side + rung.gap); out.y[k] = y; out.w[k] = side; out.h[k] = side; }
        const last = band.at(-1)![1];
        out.rows.push({ top: y, bottom: y + side, start: i, end: last });
        y += side + rung.gap; i = last;
        continue;
      }
      i = fill(i, band[0]![1]);
    } else i = fill(i, n);
  }
  out.height = y;

  function fill(from: number, end: number): number {
    for (let s = from; s < end; s += cols) {
      const e = Math.min(end, s + cols);
      for (let k = s; k < e; k++) { out.x[k] = (k - s) * (side + rung.gap); out.y[k] = y; out.w[k] = side; out.h[k] = side; }
      out.rows.push({ top: y, bottom: y + side, start: s, end: e });
      y += side + rung.gap;
    }
    return end;
  }
}

/**
 * Rows of whole photos, filled edge to edge. Days run on along a row the way words do, each with its date above its
 * first photo, so a day with one photo doesn't leave the rest of the line empty. Row breaks are chosen over the
 * whole run (least sum of squared differences from the wanted height), not one row at a time.
 */
function flow(o: LayoutInput, out: Layout): void {
  const { width, groups, rung } = o, n = o.aspects.length, gap = rung.gap;
  const ratio = (i: number) => Math.min(3.2, Math.max(0.42, o.aspects[i] || 4 / 3));
  const starts = (i: number) => !!groups && (i === 0 || groups[i] !== groups[i - 1]);
  let y = o.top ?? 0;
  const put = (s: number, e: number, h: number) => {
    let head = false;
    for (let i = s; i < e; i++) if (starts(i)) head = true;
    if (head) y += s ? DAY_HEAD + 6 : DAY_HEAD;
    let x = 0;
    for (let i = s; i < e; i++) {
      if (i > s) x += starts(i) ? DAY_GAP : gap;
      const w = Math.min(width - x, h * ratio(i));
      out.x[i] = x; out.y[i] = y; out.w[i] = w; out.h[i] = h;
      if (starts(i)) {
        let end = i + 1, room = w;
        while (end < e && !starts(end)) { room += gap + h * ratio(end); end++; }
        out.headings.push({ index: i, x, y: y - DAY_HEAD, w: Math.min(room, width - x), month: false });
      }
      x += w;
    }
    out.rows.push({ top: y, bottom: y + h, start: s, end: e });
    y += h + gap;
  };
  if (!Number.isFinite(rung.size)) {
    for (let i = 0; i < n; i++) put(i, i + 1, width / Math.max(0.72, ratio(i)));
    out.height = y;
    return;
  }
  const best = new Float64Array(n + 1).fill(Infinity), from = new Int32Array(n + 1), tall = new Float64Array(n + 1);
  best[0] = 0;
  for (let s = 0; s < n; s++) {
    if (best[s] === Infinity) continue;
    let sum = 0, gaps = 0;
    for (let e = s + 1; e <= n; e++) {
      sum += ratio(e - 1);
      if (e - 1 > s) gaps += starts(e - 1) ? DAY_GAP : gap;
      let h = (width - gaps) / sum;
      let cost = (h / rung.size - 1) ** 2;
      if (h > rung.size * 1.9) {
        if (e === n) { h = rung.size * 1.1; cost = 0.35; } // the last row may stop short
        else if (e - s > 1 || sum < width / (rung.size * 4)) { continue; }
      }
      // A day that starts on the last tile of a row reads as an orphan.
      if (e < n && e - 1 > s && starts(e - 1) && !starts(e)) cost += 0.06;
      if (best[s]! + cost < best[e]!) { best[e] = best[s]! + cost; from[e] = s; tall[e] = h; }
      if (h < rung.size * 0.5) break;
    }
  }
  const cuts: number[] = [];
  for (let e = n; e > 0; e = from[e]!) cuts.push(e);
  let s = 0;
  for (const e of cuts.reverse()) { put(s, e, tall[e]!); s = e; }
  out.height = y;
}

/** Rows that touch [top, bottom), as a pair of positions in `rows`. */
export function rowsIn(rows: Row[], top: number, bottom: number): [number, number] {
  let lo = 0, hi = rows.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m]!.bottom > top) hi = m; else lo = m + 1; }
  const first = lo;
  hi = rows.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m]!.top >= bottom) hi = m; else lo = m + 1; }
  return [first, lo];
}

/** The photo nearest a point, for keeping its place when the ladder moves. */
export function nearest(l: Layout, x: number, y: number): number {
  if (!l.rows.length) return -1;
  let [r] = rowsIn(l.rows, y, y + 1);
  r = Math.min(r, l.rows.length - 1);
  const row = l.rows[r]!;
  for (let i = row.start; i < row.end; i++) if (l.x[i]! + l.w[i]! >= x) return i;
  return row.end - 1;
}
