import { render, usableSize } from "../editor/render";
import { outputSize } from "../editor/geometry";
import { UNTOUCHED, type Recipe } from "../editor/recipe";
import type { Kind, Meta } from "../core/types";
import { decode, CannotDecode } from "./decode";
import { probe } from "./probe";

/** What the page may ask of a worker. Files are handed over by reference; nothing is copied to do so. */
export type Ask =
  | { op: "probe"; file: File; kind: Kind; ext: string }
  | { op: "thumb"; file: File; kind: Kind; ext: string; meta: Meta; edge: number; bitmap?: ImageBitmap }
  | { op: "make"; file: File; kind: Kind; ext: string; meta: Meta; recipe?: Recipe; type: string; quality?: number; edge?: number; facts: "all" | "no place" | "none"; bitmap?: ImageBitmap; taken?: number };
export interface Thumb { blob: Blob; w: number; h: number; colour: number }
export interface Made { blob: Blob; w: number; h: number; shrunk: boolean }

let webp: Promise<boolean> | null = null;
const hasWebp = () => (webp ??= new OffscreenCanvas(1, 1).convertToBlob({ type: "image/webp" }).then((b) => b.type === "image/webp", () => false));
const seeThrough = (ext: string) => ["png", "apng", "gif", "webp", "svg", "avif", "ico"].includes(ext);

async function thumb(a: Extract<Ask, { op: "thumb" }>): Promise<Thumb> {
  const src = a.bitmap ?? (await decode(a.file, a.kind, a.ext, a.meta));
  const { width: W, height: H } = src;
  const k = Math.min(1, a.edge / Math.max(W, H)), w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));
  const c = new OffscreenCanvas(w, h), g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  // Halving first keeps fine detail from sparkling in browsers whose "high" is one pass.
  if (k < 0.3) { const mid = new OffscreenCanvas(w * 2, h * 2), m = mid.getContext("2d")!; m.imageSmoothingQuality = "high"; m.drawImage(src, 0, 0, w * 2, h * 2); g.drawImage(mid, 0, 0, w, h); } else g.drawImage(src, 0, 0, w, h);
  src.close();
  const dot = new OffscreenCanvas(8, 8), d = dot.getContext("2d")!;
  d.drawImage(c, 0, 0, 8, 8);
  const px = d.getImageData(0, 0, 8, 8).data;
  let r = 0, gr = 0, b = 0, n = 0;
  for (let i = 0; i < px.length; i += 4) if (px[i + 3]! > 127) { r += px[i]!; gr += px[i + 1]!; b += px[i + 2]!; n++; }
  n ||= 1;
  const type = (await hasWebp()) ? "image/webp" : seeThrough(a.ext) ? "image/png" : "image/jpeg";
  return { blob: await c.convertToBlob({ type, quality: 0.8 }), w: W, h: H, colour: (Math.round(r / n) << 16) | (Math.round(gr / n) << 8) | Math.round(b / n) };
}

async function make(a: Extract<Ask, { op: "make" }>): Promise<Made> {
  const src = a.bitmap ?? (await decode(a.file, a.kind, a.ext, a.meta));
  const recipe = a.recipe ?? UNTOUCHED, W = src.width, H = src.height;
  const [w, h] = outputSize(W, H, recipe, a.edge);
  const [uw, uh] = usableSize(w, h, (x, y) => new OffscreenCanvas(x, y));
  const shrunk = uw < w;
  const c = new OffscreenCanvas(1, 1);
  if (recipe.drawings.some((d) => d.type === "text")) await loadFont();
  render(src, W, H, recipe, c, shrunk ? Math.max(uw, uh) : a.edge ?? Infinity, { background: a.type === "image/jpeg" ? "#fff" : undefined });
  src.close();
  let blob = await c.convertToBlob({ type: a.type, quality: a.quality });
  const out = { w: c.width, h: c.height, shrunk };
  if (blob.type !== a.type) throw new Error(`This browser can't write ${a.type.slice(6).toUpperCase()}.`);
  if (a.facts !== "none") {
    const { findExif, forCopy, plainFacts, putFacts } = await import("../ops/facts");
    const head = new Uint8Array(await a.file.slice(0, 4 * 1024 * 1024).arrayBuffer());
    const found = a.kind === "photo" ? findExif(head) : null;
    const tiff = (found && forCopy(found, a.facts === "all")) ?? plainFacts({ taken: a.taken ?? a.meta.taken, camera: a.meta.camera });
    if (tiff) blob = await putFacts(blob, tiff);
  }
  return { blob, ...out };
}

let font: Promise<unknown> | null = null;
function loadFont(): Promise<unknown> {
  const set = (self as unknown as { fonts?: FontFaceSet }).fonts;
  if (!set || typeof FontFace === "undefined") return Promise.resolve();
  return (font ??= new FontFace("Hyle Grotesk", `url(${new URL("../fonts/hyle-grotesk-medium.woff", import.meta.url).href})`, { weight: "500" }).load().then((f) => set.add(f), () => undefined));
}

self.onmessage = async (e: MessageEvent<{ id: number; ask: Ask }>) => {
  const { id, ask } = e.data;
  try {
    const answer = ask.op === "probe" ? await probe(ask.file, ask.kind, ask.ext) : ask.op === "thumb" ? await thumb(ask) : await make(ask);
    self.postMessage({ id, answer });
  } catch (err) { self.postMessage({ id, error: String(err), page: err instanceof CannotDecode }); }
};
