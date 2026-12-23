import { fillScale, frameOf, outputSize } from "./geometry";
import { isPlain, type Drawing, type Recipe } from "./recipe";
import { applyTone } from "./tone";

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Surface = HTMLCanvasElement | OffscreenCanvas;

/**
 * Some browsers silently draw nothing on a canvas above their size limit (Safari on iPhone and iPad). Shrinks until a
 * far-corner pixel really takes paint, so a save is smaller rather than blank.
 */
export function usableSize(w: number, h: number, make: (w: number, h: number) => Surface): [number, number] {
  for (let k = 1; k > 0.05; k *= 0.8) {
    const a = Math.max(1, Math.round(w * k)), b = Math.max(1, Math.round(h * k));
    try {
      const c = make(a, b), g = c.getContext("2d", { willReadFrequently: true }) as Ctx | null;
      if (g) {
        g.fillRect(a - 1, b - 1, 1, 1);
        const ok = g.getImageData(a - 1, b - 1, 1, 1).data[3] === 255;
        c.width = c.height = 1;
        if (ok) return [a, b];
      }
    } catch { /* smaller */ }
  }
  return [1024, Math.max(1, Math.round((1024 * h) / w))];
}

/** Draws the picture through a recipe. `whole` leaves the crop out, for the crop screen. */
export function render(src: CanvasImageSource, w: number, h: number, r: Recipe, canvas: Surface, edge: number, o: { whole?: boolean; plain?: boolean; background?: string } = {}): void {
  const crop = o.whole ? { x: 0, y: 0, w: 1, h: 1 } : r.crop;
  const [ow, oh] = outputSize(w, h, { ...r, crop }, edge);
  const [fw, fh] = frameOf(w, h, r);
  canvas.width = ow; canvas.height = oh;
  const g = canvas.getContext("2d", { willReadFrequently: true }) as Ctx;
  const kx = ow / (fw * crop.w), ky = oh / (fh * crop.h);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (o.background) { g.fillStyle = o.background; g.fillRect(0, 0, ow, oh); }
  g.imageSmoothingQuality = "high";
  g.setTransform(kx, 0, 0, ky, -crop.x * fw * kx, -crop.y * fh * ky);
  g.translate(fw / 2, fh / 2);
  if (r.angle) { const s = fillScale(fw, fh, r.angle); g.rotate((r.angle * Math.PI) / 180); g.scale(s, s); }
  if (r.flip) g.scale(-1, 1);
  g.rotate((r.turn * Math.PI) / 2);
  g.drawImage(src, -w / 2, -h / 2, w, h);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (!o.plain && !isPlain(r.tone)) {
    const data = g.getImageData(0, 0, ow, oh);
    applyTone(data.data, ow, oh, r.tone);
    g.putImageData(data, 0, 0);
  }
  if (r.drawings.length && !o.plain) {
    g.setTransform(kx, 0, 0, ky, -crop.x * fw * kx, -crop.y * fh * ky);
    for (const d of r.drawings) draw(g, d, fw, fh);
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
}

/** Widths and sizes are parts of the frame's short side, so a drawing looks the same at every resolution. */
export function draw(g: Ctx, d: Drawing, fw: number, fh: number): void {
  const unit = Math.min(fw, fh);
  g.lineCap = g.lineJoin = "round";
  g.strokeStyle = g.fillStyle = d.colour;
  if (d.type === "text") {
    const size = d.size * unit;
    g.font = `500 ${size}px "Hyle Grotesk", system-ui, sans-serif`;
    g.textBaseline = "top";
    d.text.split("\n").forEach((line, i) => g.fillText(line, d.at[0] * fw, d.at[1] * fh + i * size * 1.2));
    return;
  }
  g.lineWidth = d.width * unit;
  g.beginPath();
  if (d.type === "pen") {
    const p = d.points.map(([x, y]) => [x * fw, y * fh] as const);
    g.moveTo(...p[0]!);
    if (p.length === 1) g.lineTo(p[0]![0] + 0.01, p[0]![1]);
    for (let i = 1; i < p.length; i++) {
      const [x, y] = p[i]!, n = p[i + 1];
      if (n) g.quadraticCurveTo(x, y, (x + n[0]) / 2, (y + n[1]) / 2); else g.lineTo(x, y);
    }
  } else {
    const [x0, y0, x1, y1] = [d.from[0] * fw, d.from[1] * fh, d.to[0] * fw, d.to[1] * fh];
    if (d.type === "box") g.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
    else if (d.type === "ring") g.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, 0, 0, Math.PI * 2);
    else {
      const a = Math.atan2(y1 - y0, x1 - x0), head = Math.min(Math.hypot(x1 - x0, y1 - y0) * 0.5, d.width * unit * 5);
      g.moveTo(x0, y0); g.lineTo(x1, y1);
      g.moveTo(x1 - head * Math.cos(a - 0.5), y1 - head * Math.sin(a - 0.5)); g.lineTo(x1, y1); g.lineTo(x1 - head * Math.cos(a + 0.5), y1 - head * Math.sin(a + 0.5));
    }
  }
  g.stroke();
}
