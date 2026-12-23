/** How many pixels there are at each brightness, per channel, as three filled curves (0 to 1) of 64 steps. */
export function histogram(px: Uint8ClampedArray): [number[], number[], number[]] {
  const out = [0, 1, 2].map(() => new Array<number>(64).fill(0)) as [number[], number[], number[]];
  for (let i = 0; i < px.length; i += 4) { if (px[i + 3]! < 128) continue; for (let c = 0; c < 3; c++) out[c]![px[i + c]! >> 2]!++; }
  // The two ends often hold a spike that would flatten everything else.
  const top = Math.max(1, ...out.flatMap((c) => c.slice(1, 63)));
  return out.map((c) => c.map((n, i) => Math.min(1, ((c[i - 1] ?? n) + 2 * n + (c[i + 1] ?? n)) / 4 / top))) as [number[], number[], number[]];
}
export const curve = (v: number[], w: number, h: number) => `M0 ${h}` + v.map((n, i) => `L${((i / (v.length - 1)) * w).toFixed(1)} ${(h - n * h).toFixed(1)}`).join("") + `L${w} ${h}Z`;
