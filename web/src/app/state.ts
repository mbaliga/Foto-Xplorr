import { inAlbum, markKey, takenOf, type Marks } from "../core/albums";
import { db } from "../core/db";
import { count } from "../core/format";
import { extOf, kindOf, sniffKind } from "../core/kinds";
import { cacheKey, forget, picture, probeItem, whenLearned } from "../core/media";
import { stack } from "../core/pairs";
import { matcher, parse } from "../core/search";
import { createStore } from "../core/store";
import type { Item, Mark, Meta, Source } from "../core/types";
import { writeNew, freeName, resolveDir, walk } from "../fs/folder";

export type Order = "newest" | "oldest" | "name" | "size";
export type Theme = "system" | "light" | "dark";
export type Room = "left" | "top" | "bottom" | "right" | null;
export interface Busy { label: string; done: number; total: number; stop?: () => void }
export interface Note { text: string; act?: { label: string; run: () => void }; id: number }

export interface State {
  /** False until the browser's memory of last time has been read. */
  ready: boolean;
  sources: Source[];
  /** A folder from last time that needs a tap before the browser lets it be read again. */
  waiting: FileSystemDirectoryHandle | null;
  /** Every file, each on its own. */
  files: Item[];
  /** The same with RAW and Live Photo partners folded in. */
  items: Item[];
  /** What the grid shows, in order. */
  shown: Item[];
  album: string;
  query: string;
  order: Order;
  rung: number;
  squares: boolean;
  timeline: boolean;
  autoplay: boolean;
  theme: Theme;
  room: Room;
  page: "library" | "bin" | null;
  chosen: ReadonlySet<string>;
  /** Position in `shown` of the photo that is open, or null. */
  open: number | null;
  editing: Item | null;
  /** Which operation the actions room is set to. */
  op: string | null;
  marks: Marks;
  busy: Busy | null;
  /** True while the files' own notes are still being read, so dates may still move. */
  reading: boolean;
  note: Note | null;
  /** Goes up whenever sizes or dates arrive, so layouts know to redo themselves. */
  version: number;
}

export const app = createStore<State>({
  ready: false, sources: [], waiting: null, files: [], items: [], shown: [], album: "all", query: "", order: "newest", rung: 2, squares: false, timeline: true, autoplay: true,
  theme: "system", room: null, page: null, chosen: new Set(), open: null, editing: null, op: null, marks: new Map(), busy: null, reading: false, note: null, version: 0,
});
const { get, set } = app;

let notes = 0;
export function say(text: string, act?: Note["act"]): void { set({ note: { text, act, id: ++notes } }); }
export function trouble(e: unknown): void { if ((e as Error)?.name === "AbortError") return; console.error(e); say(friendly(e)); }
function friendly(e: unknown): string {
  const x = e as Error;
  if (x?.name === "NotAllowedError" || x?.name === "SecurityError") return "The browser didn't allow that.";
  if (x?.name === "QuotaExceededError") return "There isn't enough room left for that.";
  if (x?.name === "NotFoundError") return "A file isn't where it was any more. Open the folder again to refresh it.";
  return x?.message || String(e);
}

// ---- what is shown ----

export const taken = (i: Item) => takenOf(i, get().marks);

export function arrange(items: Item[], s: Pick<State, "album" | "query" | "order" | "marks">): Item[] {
  const inside = inAlbum(s.album, s.marks), terms = parse(s.query);
  const fits = terms.length ? matcher(terms, s.marks) : null;
  const list = items.filter((i) => inside(i) && (!fits || fits(i)));
  const t = new Map(list.map((i) => [i, takenOf(i, s.marks)]));
  const byName = (a: Item, b: Item) => a.name.localeCompare(b.name, undefined, { numeric: true });
  if (s.order === "name") return list.sort(byName);
  if (s.order === "size") return list.sort((a, b) => b.size - a.size);
  const way = s.order === "newest" ? -1 : 1;
  return list.sort((a, b) => way * (t.get(a)! - t.get(b)!) || way * byName(a, b));
}

function refresh(patch: Partial<State> = {}, restack = false): void {
  const s = { ...get(), ...patch };
  if (restack) s.items = stack(s.files);
  const at = s.open === null ? null : get().shown[s.open]?.id;
  s.shown = arrange(s.items, s);
  if (at !== null) { const n = s.shown.findIndex((i) => i.id === at); s.open = n >= 0 ? n : s.shown.length ? Math.min(s.open!, s.shown.length - 1) : null; }
  const alive = new Set(s.items.map((i) => i.id));
  s.chosen = [...s.chosen].every((id) => alive.has(id)) ? s.chosen : new Set([...s.chosen].filter((id) => alive.has(id)));
  set({ items: s.items, shown: s.shown, open: s.open, chosen: s.chosen, ...patch, version: get().version + 1 });
}

export const goTo = (album: string) => { refresh({ album, page: null, chosen: new Set() }); remember(); };
export const search = (query: string) => refresh({ query, page: null });
export function prefer(p: Partial<Pick<State, "order" | "rung" | "squares" | "timeline" | "theme" | "autoplay">>): void { if (p.order) refresh(p); else set(p); remember(); }
function remember(): void { const { order, rung, squares, timeline, theme, autoplay } = get(); void db.put("kv", "prefs", { order, rung, squares, timeline, theme, autoplay }); }

// ---- choosing ----

let anchor: string | null = null;
export function toggle(i: Item): void { const c = new Set(get().chosen); if (!c.delete(i.id)) c.add(i.id); anchor = i.id; set({ chosen: c }); }
export function chooseTo(i: Item): void {
  const { shown, chosen } = get(), a = shown.findIndex((x) => x.id === anchor), b = shown.indexOf(i);
  if (a < 0) return toggle(i);
  const c = new Set(chosen);
  for (let k = Math.min(a, b); k <= Math.max(a, b); k++) c.add(shown[k]!.id);
  set({ chosen: c });
}
export const choose = (ids: Iterable<string>) => set({ chosen: new Set(ids) });
export const chosenItems = () => { const c = get().chosen; return get().shown.filter((i) => c.has(i.id)).concat(get().items.filter((i) => c.has(i.id) && !get().shown.includes(i))); };
/** What an action works on: the open photo, else what is chosen. */
export const subjects = (): Item[] => { const s = get(); return s.open !== null ? [s.shown[s.open]!].filter(Boolean) : chosenItems(); };

// ---- marks ----

export const markOf = (i: Item): Mark => get().marks.get(markKey(i)) ?? {};
export function mark(items: Item[], change: (m: Mark) => Mark): void {
  const marks = new Map(get().marks), save: [string, unknown][] = [];
  for (const i of items) {
    const m = change({ ...marks.get(markKey(i)) });
    if (!m.fav) delete m.fav; if (!m.tags?.length) delete m.tags; if (!m.note) delete m.note;
    if (Object.keys(m).length) { marks.set(markKey(i), m); save.push([markKey(i), m]); } else { marks.delete(markKey(i)); void db.delete("marks", markKey(i)); }
  }
  void db.putAll("marks", save);
  refresh({ marks });
}
export function favourite(items: Item[]): void { const all = items.every((i) => markOf(i).fav); mark(items, (m) => ({ ...m, fav: !all })); }

// ---- what the files say about themselves ----

const fresh = new Map<Item, Partial<Meta>>();
let timer = 0;
function learned(i: Item, m: Partial<Meta>): void { fresh.set(i, { ...fresh.get(i), ...m }); timer ||= window.setTimeout(settle, get().version < 3 ? 160 : 700); }
function settle(): void {
  clearTimeout(timer); timer = 0;
  if (!fresh.size) return;
  const save: [string, unknown][] = [];
  let moved = false, partners = false;
  for (const [i, m] of fresh) {
    const was = i.meta;
    i.meta = { ...(was ?? { w: 0, h: 0 }), ...m };
    if (!was || was.w !== i.meta.w || was.h !== i.meta.h || was.taken !== i.meta.taken || was.duration !== i.meta.duration) moved = true;
    if (!was || was.duration !== i.meta.duration) partners = true;
    if (i.meta.read) save.push([cacheKey(i), i.meta]);
  }
  fresh.clear();
  void db.putAll("meta", save);
  if (moved) refresh({}, partners); else set({ version: get().version + 1 });
}
let index: { files: Item[]; by: Map<string, Item> } = { files: [], by: new Map() };
export function fileById(id: string): Item | undefined {
  const { files } = get();
  if (index.files !== files) index = { files, by: new Map(files.map((f) => [f.id, f])) };
  return index.by.get(id);
}
whenLearned((i, m) => { const real = fileById(i.id); if (real) learned(real, m); });

let reading = 0;
async function readAll(items: Item[]): Promise<void> {
  const mine = ++reading;
  const order = [...items].sort((a, b) => taken(b) - taken(a));
  let at = 0;
  const lane = async () => { while (at < order.length) { const i = order[at++]!; if (i.meta?.read) continue; try { const m = await probeItem(i, 1); learned(i, m.w ? m : { ...m, w: i.meta?.w ?? 0, h: i.meta?.h ?? 0 }); } catch { learned(i, { read: true }); } } };
  set({ reading: true });
  await Promise.all(Array.from({ length: 6 }, lane));
  if (mine !== reading) return;
  settle();
  set({ reading: false });
  void warm();
}
/** When nothing else is going on, small pictures are made ahead of being scrolled to. */
async function warm(): Promise<void> {
  const mine = reading;
  if (matchMedia("(pointer: coarse)").matches) return; // phones and tablets: only what is looked at
  for (const i of get().shown.slice(0, 6000)) {
    if (mine !== reading) return;
    if (document.hidden) await new Promise((r) => document.addEventListener("visibilitychange", r, { once: true }));
    if (i.meta?.colour === undefined && i.kind !== "video") await picture(i, "small", 2).catch(() => {});
  }
}

// ---- getting photos in ----

interface Found { path: string; file: () => Promise<File>; size: number; modified: number; type: string }
let sourceIds = 0;

async function add(source: Source, found: Found[], o: { replace?: boolean } = {}): Promise<number> {
  const known = await db.all<Meta>("meta");
  const items: Item[] = [], used = new Set<string>();
  const have = new Set(o.replace ? [] : get().files.filter((f) => f.sourceId === source.id || source.kind === "picked").map((f) => `${f.path}|${f.size}`));
  let other = 0;
  for (const f of found) {
    const name = f.path.split("/").pop()!;
    let kind = kindOf(name, f.type);
    if (!kind && !extOf(name) && !name.startsWith(".")) kind = sniffKind(new Uint8Array(await (await f.file()).slice(0, 16).arrayBuffer()));
    if (!kind) { if (!name.startsWith(".")) other++; continue; }
    if (have.has(`${f.path}|${f.size}`)) continue;
    const i: Item = { id: `${source.id}/${f.path}`, name, path: f.path, folder: f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "", size: f.size, modified: f.modified, kind, ext: extOf(name) || (kind === "photo" ? "jpg" : ""), sourceId: source.id, file: f.file };
    for (let n = 2; used.has(i.id); n++) i.id = `${source.id}/${f.path}#${n}`;
    used.add(i.id);
    const m = known.get(cacheKey(i));
    if (m) i.meta = m;
    items.push(i);
  }
  const sources = [...get().sources.filter((s) => s.id !== source.id), source];
  const files = [...get().files.filter((f) => !(o.replace && f.sourceId === source.id)), ...items];
  refresh({ sources, files, page: null, waiting: source.kind === "folder" ? null : get().waiting }, true);
  if (!items.length) say(found.length ? "There are no photos or videos in there." : "That folder is empty.");
  else if (other && source.kind === "picked") say(`${count(other, "other file")} left out.`);
  void readAll(items);
  return items.length;
}

/** Files handed over by a picker, a drop or a paste. They last for this visit; nothing is copied or uploaded. */
export async function addFiles(files: File[], paths?: string[]): Promise<number> {
  const where = files.map((f, n) => (paths?.[n] || f.webkitRelativePath || f.name).replace(/^\/+/, ""));
  // A whole folder was handed over: its name says where these came from, and doesn't need repeating in every path.
  const top = where[0]?.includes("/") ? where[0].slice(0, where[0].indexOf("/")) : "";
  const one = top && where.every((w) => w.startsWith(`${top}/`));
  const source = get().sources.find((s) => s.kind === "picked") ?? { id: `p${++sourceIds}`, kind: "picked" as const, name: one ? top : "Chosen" };
  return add(source, files.map((f, n) => ({ path: one ? where[n]!.slice(top.length + 1) : where[n]!, file: async () => f, size: f.size, modified: f.lastModified, type: f.type })));
}

export const canOpenFolder = () => typeof window.showDirectoryPicker === "function";

export async function openFolder(): Promise<void> {
  try { await showFolder(await window.showDirectoryPicker!({ id: "photos", mode: "read" })); } catch (e) { trouble(e); }
}

export async function showFolder(dir: FileSystemDirectoryHandle, quiet = false): Promise<void> {
  const old = get().sources.find((s) => s.kind === "folder");
  let same = false;
  for (const s of get().sources) if (s.kind === "folder" && s.dir && (await s.dir.isSameEntry(dir))) same = true;
  if (old && !same) { refresh({ sources: get().sources.filter((s) => s !== old), files: get().files.filter((f) => f.sourceId !== old.id), album: "all" }, true); }
  const source: Source = { id: "folder", kind: "folder", name: dir.name || "Folder", dir };
  set({ busy: { label: "Looking through the folder", done: 0, total: 0 } });
  try { await add(source, await list(dir), { replace: true }); } finally { set({ busy: null }); }
  await db.put("kv", "folder", dir);
  if (!quiet) void navigator.storage?.persist?.().catch(() => false);
}

async function list(dir: FileSystemDirectoryHandle): Promise<Found[]> {
  const out: Found[] = [];
  let batch: Promise<void>[] = [];
  for await (const { path, handle } of walk(dir)) {
    if (!kindOf(path.split("/").pop()!)) continue;
    batch.push(handle.getFile().then((f) => { out.push({ path, file: () => handle.getFile(), size: f.size, modified: f.lastModified, type: f.type }); }, () => {}));
    if (batch.length >= 64) { await Promise.all(batch); batch = []; const b = get().busy; if (b) set({ busy: { ...b, done: out.length } }); }
  }
  await Promise.all(batch);
  return out;
}

export async function reopen(): Promise<void> {
  const dir = get().waiting;
  if (!dir) return;
  try { if ((await dir.requestPermission?.({ mode: "read" })) === "denied") return say("The browser didn't allow that folder."); await showFolder(dir, true); } catch (e) { trouble(e); }
}

export async function rescan(): Promise<void> { for (const s of get().sources) if (s.dir) await add(s, await list(s.dir), { replace: true }); }

/** Asks once for leave to change files in an opened folder. */
export async function mayWrite(s: Source): Promise<boolean> {
  if (!s.dir) return false;
  if (s.kind === "kept" || !s.dir.queryPermission) return true;
  if ((await s.dir.queryPermission({ mode: "readwrite" })) === "granted") return true;
  return (await s.dir.requestPermission!({ mode: "readwrite" })) === "granted";
}
export const sourceOf = (i: Item) => get().sources.find((s) => s.id === i.sourceId);

// ---- the kept copy ----

const KEPT = "photos";
export const canKeep = () => typeof navigator !== "undefined" && typeof navigator.storage?.getDirectory === "function";
async function keptDir(create: boolean): Promise<FileSystemDirectoryHandle | null> { try { return await (await navigator.storage.getDirectory()).getDirectoryHandle(KEPT, { create }); } catch { return null; } }

/** Copies the chosen files into this browser's own storage, so they are here next time. */
export async function keepCopy(): Promise<void> {
  const picked = get().sources.find((s) => s.kind === "picked"), dir = await keptDir(true);
  if (!picked || !dir) return say("This browser won't keep a copy here. A private window never does.");
  const files = get().files.filter((f) => f.sourceId === picked.id), total = files.reduce((n, f) => n + f.size, 0);
  const room = await navigator.storage.estimate?.().catch(() => null);
  if (room?.quota && total > room.quota - (room.usage ?? 0)) return say("There isn't enough room in this browser for all of them.");
  void navigator.storage.persist?.().catch(() => false);
  let on = true;
  set({ busy: { label: "Keeping a copy", done: 0, total: files.length, stop: () => { on = false; } } });
  try {
    let n = 0;
    for (const f of files) {
      if (!on) break;
      const d = await resolveDir(dir, f.folder, true), name = await freeName(d, f.name);
      await writeNew(d, name, await f.file());
      const at = f.meta?.taken ? undefined : f.modified; // the copy's own date would be today
      if (at) mark([f], (m) => ({ ...m, taken: m.taken ?? at }));
      set({ busy: { ...get().busy!, done: ++n } });
    }
    const gone = new Set(files.slice(0, n).map((f) => f.id));
    refresh({ files: get().files.filter((f) => !gone.has(f.id)), sources: get().sources.filter((s) => s !== picked || n < files.length) }, true);
    await add({ id: "kept", kind: "kept", name: "Kept here", dir }, await list(dir), { replace: true });
  } catch (e) { trouble(e); } finally { set({ busy: null }); }
}
export async function forgetKept(): Promise<void> {
  try { await (await navigator.storage.getDirectory()).removeEntry(KEPT, { recursive: true }); } catch { /* none */ }
  close("kept");
}
export function close(id: string): void {
  for (const f of get().files) if (f.sourceId === id) forget(f);
  if (id === "folder") void db.delete("kv", "folder");
  refresh({ sources: get().sources.filter((s) => s.id !== id), files: get().files.filter((f) => f.sourceId !== id), album: "all", chosen: new Set() }, true);
}

/** After a rename, a move, a delete or a save in an opened folder: the list again, keeping what is known. */
export async function reread(s: Source): Promise<void> { if (s.dir) await add(s, await list(s.dir), { replace: true }); }
export async function saveTaken(i: Item, name: string): Promise<void> {
  // Marks hang on name and size, so they are carried to the new name; the old date too where the file itself has none.
  const m = { ...markOf(i), ...(i.meta?.taken ? {} : { taken: taken(i) }) };
  if (!Object.keys(m).length) return;
  const marks = new Map(get().marks);
  marks.set(markKey({ name, size: i.size }), m);
  set({ marks });
  await db.put("marks", markKey({ name, size: i.size }), m);
}

// ---- starting ----

export async function start(): Promise<void> {
  const [prefs, marks] = await Promise.all([db.get<Partial<State>>("kv", "prefs"), db.all<Mark>("marks")]);
  refresh({ ...prefs, marks });
  try {
    const dir = await db.get<FileSystemDirectoryHandle>("kv", "folder");
    if (dir) {
      const p = dir.queryPermission ? await dir.queryPermission({ mode: "read" }) : "granted";
      if (p === "granted") await showFolder(dir, true); else set({ waiting: dir });
    }
  } catch { /* the folder is gone, or this browser never had one */ }
  if (canKeep()) { const dir = await keptDir(false); if (dir) { const found = await list(dir); if (found.length) await add({ id: "kept", kind: "kept", name: "Kept here", dir }, found, { replace: true }); } }
  set({ ready: true });
}
