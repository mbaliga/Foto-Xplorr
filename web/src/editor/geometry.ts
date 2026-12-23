import type { Recipe, Rect } from "./recipe";

/** Size of the frame: the picture after its quarter turns. */
export const frameOf = (w: number, h: number, r: Pick<Recipe, "turn">): [number, number] => (r.turn & 1 ? [h, w] : [w, h]);

/** How much a straightened picture has to grow so that no corner of the frame is left empty. */
export function fillScale(w: number, h: number, degrees: number): number {
  const a = (Math.abs(degrees) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return Math.max((w * c + h * s) / w, (w * s + h * c) / h);
}

/** Size of the finished picture, never larger than `edge` on its long side. */
export function outputSize(w: number, h: number, r: Recipe, edge = Infinity): [number, number] {
  const [fw, fh] = frameOf(w, h, r);
  const cw = fw * r.crop.w, ch = fh * r.crop.h, k = Math.min(1, edge / Math.max(cw, ch));
  return [Math.max(1, Math.round(cw * k)), Math.max(1, Math.round(ch * k))];
}

/** Turning the frame by a quarter carries the crop and the drawings with it. */
export function turnPoint([x, y]: [number, number]): [number, number] { return [1 - y, x]; }
export function turnRect(r: Rect): Rect { return { x: 1 - r.y - r.h, y: r.x, w: r.h, h: r.w }; }
export function flipRect(r: Rect): Rect { return { ...r, x: 1 - r.x - r.w }; }

/** The largest rectangle of a shape (width over height, in pixels) around the middle of the present crop. */
export function cropTo(shape: number, crop: Rect, fw: number, fh: number): Rect {
  const cx = crop.x + crop.w / 2, cy = crop.y + crop.h / 2;
  let w = 1, h = fw / fh / shape;
  if (h > 1) { h = 1; w = (shape * fh) / fw; }
  return { x: Math.min(1 - w, Math.max(0, cx - w / 2)), y: Math.min(1 - h, Math.max(0, cy - h / 2)), w, h };
}

/** Drags one edge or corner ("nw", "e", ...) or the whole rectangle ("move"), staying in the frame and above a least size. */
export function dragCrop(start: Rect, handle: string, dx: number, dy: number, shape: number | null, fw: number, fh: number, least = 0.05): Rect {
  if (handle === "move") return { ...start, x: Math.min(1 - start.w, Math.max(0, start.x + dx)), y: Math.min(1 - start.h, Math.max(0, start.y + dy)) };
  let l = start.x, t = start.y, r = start.x + start.w, b = start.y + start.h;
  if (handle.includes("w")) l = Math.min(r - least, Math.max(0, l + dx));
  if (handle.includes("e")) r = Math.max(l + least, Math.min(1, r + dx));
  if (handle.includes("n")) t = Math.min(b - least, Math.max(0, t + dy));
  if (handle.includes("s")) b = Math.max(t + least, Math.min(1, b + dy));
  if (shape) {
    const k = fw / fh / shape; // height for a width, in parts of the frame
    let w = r - l, h = w * k;
    if (handle === "n" || handle === "s") { h = b - t; w = h / k; }
    const roomW = handle.includes("w") ? r : 1 - l, roomH = handle.includes("n") ? b : 1 - t;
    const fit = Math.min(1, roomW / w, roomH / h);
    w *= fit; h *= fit;
    if (handle.includes("w")) l = r - w; else r = l + w;
    if (handle.includes("n")) t = b - h; else b = t + h;
  }
  return { x: l, y: t, w: r - l, h: b - t };
}
