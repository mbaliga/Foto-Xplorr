/** Where a photo sits: scale over its fitted size, and the offset of its middle from the middle of the stage. */
export interface View { s: number; x: number; y: number }
export const HOME: View = { s: 1, x: 0, y: 0 };

/** The size a photo has when it just fits. */
export function fit(w: number, h: number, W: number, H: number): [number, number] { const k = Math.min(W / w, H / h); return [w * k, h * k]; }

/** Keeps the photo covering the stage where it is larger than it, and centred where it isn't. */
export function clampView(v: View, fw: number, fh: number, W: number, H: number): View {
  const mx = Math.max(0, (fw * v.s - W) / 2), my = Math.max(0, (fh * v.s - H) / 2);
  return { s: v.s, x: Math.min(mx, Math.max(-mx, v.x)), y: Math.min(my, Math.max(-my, v.y)) };
}
/** Zooms so that the point under the finger (measured from the middle of the stage) stays under it. */
export function zoomAt(v: View, s: number, px: number, py: number): View { const k = s / v.s; return { s, x: px - (px - v.x) * k, y: py - (py - v.y) * k }; }
/** As far in as makes sense: three device pixels to one of the photo's, and at least three times. */
export function mostZoom(w: number, fw: number, dpr: number): number { return Math.max(3, ((w / fw) * 3) / dpr); }
/** Where a double tap goes: the photo's own pixels, or 2.5 times for one that is small already. */
export function doubleZoom(w: number, fw: number, dpr: number): number { const own = w / fw / dpr; return own > 1.4 ? Math.min(own, 6) : 2.5; }
