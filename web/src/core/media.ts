import { db } from "./db";
import { length } from "./format";
import { extOf } from "./kinds";
import type { Recipe } from "../editor/recipe";
import type { Ask, Made, Thumb } from "../workers/media.worker";
import type { Item, Meta } from "./types";

/** Work goes to a few workers; what is on screen goes first, and the newest request before older ones. */
export type Rank = 0 | 1 | 2; // on screen, soon, idle
interface Job { ask: () => Promise<Ask>; rank: Rank; done: (v: unknown) => void; fail: (e: Error & { page?: boolean }) => void; dropped?: boolean }
const queues: [Job[], Job[], Job[]] = [[], [], []];
const LIMIT = Math.max(1, Math.min(4, (typeof navigator === "undefined" ? 2 : navigator.hardwareConcurrency || 2) - 1));
const free: Worker[] = [];
let made = 0, ids = 0;

function next(): Job | undefined {
  for (const q of queues) while (q.length) { const j = q.pop()!; if (!j.dropped) return j; }
  return undefined;
}
function pump(): void {
  while (free.length || made < LIMIT) {
    const j = next();
    if (!j) return;
    const w = free.pop() ?? (made++, new Worker(new URL("../workers/media.worker.ts", import.meta.url), { type: "module" }));
    void work(w, j);
  }
}
async function work(w: Worker, j: Job): Promise<void> {
  let ok = true;
  try {
    const ask = await j.ask(), id = ++ids;
    const answer = await new Promise((done, fail) => {
      w.onmessage = (e: MessageEvent<{ id: number; answer?: unknown; error?: string; page?: boolean }>) => { if (e.data.id !== id) return; if (e.data.error !== undefined) fail(Object.assign(new Error(e.data.error), { page: e.data.page })); else done(e.data.answer); };
      w.onerror = (e) => { ok = false; fail(new Error(e.message || "worker stopped")); };
      w.postMessage({ id, ask }, "bitmap" in ask && ask.bitmap ? [ask.bitmap] : []);
    });
    j.done(answer);
  } catch (e) { j.fail(e as Error); }
  if (ok) free.push(w); else { w.terminate(); made--; }
  pump();
}
function send<T>(ask: () => Promise<Ask>, rank: Rank, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((done, fail) => {
    const j: Job = { ask, rank, done: done as (v: unknown) => void, fail };
    signal?.addEventListener("abort", () => { j.dropped = true; fail(new DOMException("dropped", "AbortError")); });
    if (rank === 2) queues[2].unshift(j); else queues[rank].push(j);
    pump();
  });
}

const VERSION = "1";
export const cacheKey = (i: Item) => `${VERSION}|${i.path}|${i.size}|${i.modified}`;

export async function probeItem(i: Item, rank: Rank = 1): Promise<Meta> { return send<Meta>(async () => ({ op: "probe", file: await i.file(), kind: i.kind, ext: i.ext }), rank); }

// ---- small pictures ----

export const SMALL = 480, BIG = 1600;
export type Tier = "small" | "big";
const urls = new Map<string, string>(); // tier + id -> object URL, oldest first
const failed = new Set<string>();
const underway = new Map<string, Promise<string>>();
const KEEP = 1600, KEEP_BIG = 40;
/** Hears about sizes and colours as pictures are opened for the first time. */
let onLearn: (i: Item, m: Partial<Meta>) => void = () => {};
export const whenLearned = (f: typeof onLearn) => { onLearn = f; };

export function have(i: Item, tier: Tier): string | undefined {
  const k = tier + i.id, u = urls.get(k);
  if (u) { urls.delete(k); urls.set(k, u); }
  return u;
}
export const cannotShow = (i: Item) => failed.has(i.id);
export function forget(i: Item): void { for (const t of ["small", "big"] as const) { const u = urls.get(t + i.id); if (u) { URL.revokeObjectURL(u); urls.delete(t + i.id); } } failed.delete(i.id); }

function keep(k: string, b: Blob, tier: Tier): string {
  const u = URL.createObjectURL(b);
  urls.set(k, u);
  let n = 0;
  for (const x of urls.keys()) if (x.startsWith(tier)) n++;
  // Dropped addresses are released a moment later, in case a tile is still drawing one.
  for (const [x, v] of urls) { if (n <= (tier === "big" ? KEEP_BIG : KEEP)) break; if (x.startsWith(tier)) { urls.delete(x); n--; setTimeout(() => URL.revokeObjectURL(v), 4000); } }
  return u;
}

export function picture(i: Item, tier: Tier, rank: Rank, signal?: AbortSignal): Promise<string> {
  const k = tier + i.id, got = have(i, tier);
  if (got) return Promise.resolve(got);
  const same = underway.get(k);
  if (same && !signal) return same;
  const p = (async () => {
    if (tier === "small") {
      const b = await db.get<Blob>("thumbs", cacheKey(i));
      if (b instanceof Blob && b.size) return keep(k, b, tier);
    }
    signal?.throwIfAborted();
    const t = await draw(i, tier === "small" ? SMALL : BIG, rank, signal);
    if (tier === "small") void db.put("thumbs", cacheKey(i), t.blob);
    onLearn(i, { ...(i.meta?.w ? {} : { w: t.w, h: t.h }), ...(i.meta?.colour === undefined ? { colour: t.colour } : {}) });
    return keep(k, t.blob, tier);
  })();
  underway.set(k, p);
  p.catch((e: Error) => { if (e.name !== "AbortError") failed.add(i.id); }).finally(() => { if (underway.get(k) === p) underway.delete(k); });
  return p;
}

async function draw(i: Item, edge: number, rank: Rank, signal?: AbortSignal): Promise<Thumb> {
  const ask = async (bitmap?: ImageBitmap): Promise<Ask> => ({ op: "thumb", file: await i.file(), kind: i.kind, ext: i.ext, meta: i.meta ?? { w: 0, h: 0 }, edge, bitmap });
  if (i.kind !== "video" && i.ext !== "svg") {
    if (i.kind === "raw" && !i.meta?.preview) { const m = await probeItem(i, rank); onLearn(i, m); i = { ...i, meta: { ...m, ...i.meta, preview: m.preview } }; }
    try { return await send<Thumb>(() => ask(), rank, signal); } catch (e) { if (!(e as { page?: boolean }).page || i.kind === "raw") throw e; }
  }
  const bmp = i.kind === "video" ? await frame(i, signal) : await throughImage(i, edge);
  return send<Thumb>(() => ask(bmp), rank, signal);
}

/** Formats only the page can draw (SVG), or that this browser knows but its workers don't. */
export async function throughImage(i: Item, edge = 2048): Promise<ImageBitmap> {
  const f = await i.file();
  const url = URL.createObjectURL(i.ext === "svg" ? new Blob([f], { type: "image/svg+xml" }) : f);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let w = img.naturalWidth || i.meta?.w || 512, h = img.naturalHeight || i.meta?.h || 512;
    if (i.ext === "svg") { const k = Math.max(1, edge / Math.max(w, h)); w *= k; h *= k; }
    const c = document.createElement("canvas");
    c.width = Math.round(w); c.height = Math.round(h);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return await createImageBitmap(c);
  } finally { URL.revokeObjectURL(url); }
}

/** One frame of a video, a little way in. Only two at once: each needs a real video player. */
let players = 0;
const waiting: (() => void)[] = [];
async function frame(i: Item, signal?: AbortSignal): Promise<ImageBitmap> {
  if (players >= 2) await new Promise<void>((r) => waiting.push(r));
  players++;
  const url = URL.createObjectURL(await i.file());
  const v = document.createElement("video");
  try {
    signal?.throwIfAborted();
    v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
    await heard(v, "loadeddata", 9000);
    onLearn(i, { w: v.videoWidth, h: v.videoHeight, ...(Number.isFinite(v.duration) ? { duration: v.duration } : {}) });
    const at = Math.min(1, (Number.isFinite(v.duration) ? v.duration : 0) * 0.2);
    if (at > 0.05) { const s = heard(v, "seeked", 5000); v.currentTime = at; await s.catch(() => {}); }
    const c = document.createElement("canvas");
    const k = Math.min(1, BIG / Math.max(v.videoWidth, v.videoHeight));
    c.width = Math.max(1, Math.round(v.videoWidth * k)); c.height = Math.max(1, Math.round(v.videoHeight * k));
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    return await createImageBitmap(c);
  } finally {
    v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url);
    players--; waiting.shift()?.();
  }
}
function heard(v: HTMLMediaElement, what: string, ms: number): Promise<void> {
  return new Promise((done, fail) => {
    const t = setTimeout(() => end(new Error("no answer from this video")), ms);
    const end = (e?: Error) => { clearTimeout(t); v.removeEventListener(what, ok); v.removeEventListener("error", bad); if (e) fail(e); else done(); };
    const ok = () => end(), bad = () => end(new Error("this browser can't play it"));
    v.addEventListener(what, ok); v.addEventListener("error", bad);
  });
}

// ---- finished files ----

export interface MakeOptions { recipe?: Recipe; type: string; quality?: number; edge?: number; facts: "all" | "no place" | "none"; taken?: number }
export async function makePicture(i: Item, o: MakeOptions, signal?: AbortSignal): Promise<Made> {
  const ask = async (bitmap?: ImageBitmap): Promise<Ask> => ({ op: "make", file: await i.file(), kind: i.kind, ext: i.ext, meta: i.meta ?? { w: 0, h: 0 }, bitmap, ...o });
  if (i.kind === "video") return send<Made>(async () => ask(await frame(i, signal)), 0, signal);
  if (i.ext !== "svg") { try { return await send<Made>(() => ask(), 0, signal); } catch (e) { if (!(e as { page?: boolean }).page || i.kind === "raw") throw e; } }
  return send<Made>(async () => ask(await throughImage(i, o.edge ?? 2048)), 0, signal);
}

/** Which picture formats this browser can write. Asked once, by trying. */
let writable: Promise<string[]> | null = null;
export function writableTypes(): Promise<string[]> {
  return (writable ??= (async () => {
    const c = document.createElement("canvas"); c.width = c.height = 1;
    const out: string[] = [];
    for (const t of ["image/jpeg", "image/png", "image/webp", "image/avif"]) { const b = await new Promise<Blob | null>((r) => c.toBlob(r, t)); if (b?.type === t) out.push(t); }
    return out;
  })());
}

export const describeLength = (i: Item) => (i.kind === "video" ? (i.meta?.duration ? length(i.meta.duration) : extOf(i.name).toUpperCase()) : "");
