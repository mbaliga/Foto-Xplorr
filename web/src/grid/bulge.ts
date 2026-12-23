/**
 * The edge timeline bends away from the finger so the months beside it stay readable. A port of the app's RailBulge
 * (gallery/RailBulge.kt), for the right edge.
 */
export const REST = 20, FINGER = 28, PLATEAU = 17, MARGIN = 8, MOST = 1.3;

export function bump(distance: number, fall: number): number {
  const d = Math.abs(distance);
  if (d <= PLATEAU) return 1;
  if (fall <= 0 || d >= PLATEAU + fall) return 0;
  return (Math.cos(((d - PLATEAU) / fall) * Math.PI) + 1) / 2;
}
export const fallFor = (length: number) => Math.min(220, Math.max(49, length * 0.3));
export const peakFor = (depth: number) => Math.max(56, FINGER + Math.max(0, depth - REST) + MARGIN);

export interface Stop { index: number; label: string; time: number }
/** Stops with room for a label, at least `gap` apart. */
export function thinned(stops: Stop[], count: number, length: number, gap: number): (Stop & { at: number })[] {
  const out: (Stop & { at: number })[] = [];
  let last = -Infinity;
  for (const s of stops) {
    const at = ((s.index + 0.5) / count) * length;
    if (at - last < gap) continue;
    out.push({ ...s, at });
    last = at;
  }
  return out;
}
