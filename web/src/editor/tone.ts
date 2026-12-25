import type { Tone } from "./recipe";

/**
 * The tone maths of the Android editor (app/.../editor/Adjustments.kt), so the same sliders give the same picture:
 * exposure in linear light, then white balance as a gain, black and white points, the two tone regions, an S-curve
 * for contrast, then saturation and vibrance per pixel.
 */
const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const decodeSrgb = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const encodeSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export function channelTable(t: Tone, gain: number): Uint8Array {
  const out = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    let v = i / 255;
    if (t.exposure) v = encodeSrgb(clamp(decodeSrgb(v) * 2 ** t.exposure));
    if (gain !== 1) v = clamp(v * gain);
    if (t.blacks || t.whites) {
      const black = clamp(-t.blacks * 0.25, -0.4, 0.4), white = 1 + clamp(t.whites * 0.25, -0.4, 0.4), span = white - black;
      if (span > 1e-4) v = clamp((v - black) / span);
    }
    if (t.highlights) v = clamp(v + t.highlights * 0.35 * clamp((v - 0.5) / 0.5) ** 2);
    if (t.shadows) v = clamp(v + t.shadows * 0.35 * clamp((0.5 - v) / 0.5) ** 2);
    if (t.contrast) v = clamp(v + (v * v * (3 - 2 * v) - v) * t.contrast);
    if (t.fade) v = t.fade + v * (1 - 2 * t.fade);
    out[i] = Math.floor(v * 255 + 1e-6);
  }
  return out;
}

export function applyTone(px: Uint8ClampedArray, w: number, h: number, t: Tone): void {
  const colour = t.exposure || t.contrast || t.highlights || t.shadows || t.whites || t.blacks || t.temperature || t.tint || t.saturation || t.vibrance || t.fade;
  if (colour) {
    const warm = t.temperature * 0.22, green = t.tint * 0.18;
    const R = channelTable(t, Math.max(0, 1 + warm)), G = channelTable(t, Math.max(0, 1 - green)), B = channelTable(t, Math.max(0, 1 - warm));
    const sat = t.saturation, vib = t.vibrance, mix = sat !== 0 || vib !== 0;
    for (let i = 0; i < px.length; i += 4) {
      let r = R[px[i]!]!, g = G[px[i + 1]!]!, b = B[px[i + 2]!]!;
      if (mix) {
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const spread = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
        const k = 1 + sat + vib * (1 - spread);
        r = l + (r - l) * k; g = l + (g - l) * k; b = l + (b - l) * k;
      }
      px[i] = r; px[i + 1] = g; px[i + 2] = b;
    }
  }
  if (t.clarity) localContrast(px, w, h, Math.max(2, Math.round(Math.min(w, h) / 40)), t.clarity * 0.6);
  if (t.sharpen) localContrast(px, w, h, Math.max(1, Math.round(Math.max(w, h) / 2400)), t.sharpen * 1.4);
  if (t.vignette) vignette(px, w, h, t.vignette);
}

/** Unsharp mask on brightness alone, so edges gain bite and colours don't fringe. A small radius sharpens; a large one is clarity. */
export function localContrast(px: Uint8ClampedArray, w: number, h: number, radius: number, amount: number): void {
  const n = w * h;
  const luma = new Uint8ClampedArray(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) luma[i] = 0.2126 * px[p]! + 0.7152 * px[p + 1]! + 0.0722 * px[p + 2]!;
  const soft = boxBlur(boxBlur(luma, w, h, radius), w, h, radius);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const d = (luma[i]! - soft[i]!) * amount;
    px[p] = px[p]! + d; px[p + 1] = px[p + 1]! + d; px[p + 2] = px[p + 2]! + d;
  }
}

function boxBlur(src: Uint8ClampedArray, w: number, h: number, r: number): Uint8ClampedArray {
  const mid = new Uint8ClampedArray(src.length), out = new Uint8ClampedArray(src.length);
  const k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += src[row + Math.min(w - 1, Math.max(0, x))]!;
    for (let x = 0; x < w; x++) {
      mid[row + x] = sum * k;
      sum += src[row + Math.min(w - 1, x + r + 1)]! - src[row + Math.max(0, x - r)]!;
    }
  }
  const sums = new Float64Array(w);
  for (let y = -r; y <= r; y++) { const row = Math.min(h - 1, Math.max(0, y)) * w; for (let x = 0; x < w; x++) sums[x]! += mid[row + x]!; }
  for (let y = 0; y < h; y++) {
    const row = y * w, add = Math.min(h - 1, y + r + 1) * w, sub = Math.max(0, y - r) * w;
    for (let x = 0; x < w; x++) { out[row + x] = sums[x]! * k; sums[x]! += mid[add + x]! - mid[sub + x]!; }
  }
  return out;
}

function vignette(px: Uint8ClampedArray, w: number, h: number, amount: number): void {
  const cx = w / 2, cy = h / 2, far = cx * cx + cy * cy;
  for (let y = 0, p = 0; y < h; y++) {
    const dy = (y + 0.5 - cy) ** 2;
    for (let x = 0; x < w; x++, p += 4) {
      const f = 1 + (amount * ((x + 0.5 - cx) ** 2 + dy)) / far;
      px[p] = px[p]! * f; px[p + 1] = px[p + 1]! * f; px[p + 2] = px[p + 2]! * f;
    }
  }
}
