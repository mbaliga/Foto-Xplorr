import { app, close, mayWrite, reread, say, saveTaken, sourceOf, taken, trouble } from "../app/state";
import { count } from "../core/format";
import { extOf, mimeOf, stemOf } from "../core/kinds";
import { makePicture, type MakeOptions } from "../core/media";
import { withPartners } from "../core/pairs";
import type { Item, Source } from "../core/types";
import { binStamp, freeName, moveFile, moveToBin, resolveDir, restore, writeNew } from "../fs/folder";
import { withExt } from "./rename";
import { uniqueNames } from "./zip";

/** Finished files, waiting to be shared, saved or put in the folder. */
export interface Outcome { files: File[]; /** The original each came from, where it matters. */ from: (Item | null)[]; note?: string }

/** Runs something over many photos, showing how far it is, stoppable, and never losing the rest to one bad file. */
export async function each<T>(label: string, items: Item[], work: (i: Item, n: number, stop: AbortSignal) => Promise<T>, lanes = 2): Promise<{ done: { item: Item; value: T }[]; failed: { item: Item; why: string }[]; stopped: boolean }> {
  const c = new AbortController(), done: { item: Item; value: T; n: number }[] = [], failed: { item: Item; why: string }[] = [];
  const show = () => app.set({ busy: { label, done: done.length + failed.length, total: items.length, stop: () => c.abort() } });
  show();
  let at = 0;
  const lane = async () => { while (at < items.length && !c.signal.aborted) { const n = at++, item = items[n]!; try { done.push({ item, value: await work(item, n, c.signal), n }); } catch (e) { if (!c.signal.aborted) failed.push({ item, why: (e as Error).message || String(e) }); } show(); } };
  try { await Promise.all(Array.from({ length: lanes }, lane)); } finally { app.set({ busy: null }); }
  done.sort((a, b) => a.n - b.n);
  return { done, failed, stopped: c.signal.aborted };
}
const missed = (f: { item: Item }[]) => (f.length ? `${f.length === 1 ? f[0]!.item.name : count(f.length, "file")} couldn't be read, so ${f.length === 1 ? "it was" : "they were"} left out.` : undefined);
const outcome = (list: { item: Item; name: string; blob: Blob }[], note?: string): Outcome => {
  const names = uniqueNames(list.map((l) => l.name));
  return { files: list.map((l, i) => new File([l.blob], names[i]!, { type: l.blob.type || mimeOf(names[i]!), lastModified: taken(l.item) })), from: list.map((l) => l.item), note };
};

export async function originals(items: Item[]): Promise<Outcome> {
  const all = withPartners(items), files = await Promise.all(all.map((i) => i.file())), names = uniqueNames(all.map((i) => i.name));
  return { files: files.map((f, i) => new File([f], names[i]!, { type: f.type || mimeOf(names[i]!), lastModified: f.lastModified })), from: all };
}

export const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };

export async function convert(items: Item[], o: MakeOptions): Promise<Outcome | null> {
  const photos = items.filter((i) => i.kind !== "video");
  const r = await each("Converting", photos, (i, _, s) => makePicture(i, { ...o, taken: taken(i) }, s));
  if (!r.done.length) { if (!r.stopped) say(r.failed[0]?.why ?? "There are no photos to convert."); return null; }
  const small = r.done.filter((d) => d.value.shrunk).length;
  const notes = [missed(r.failed), items.length > photos.length ? "Videos were left out." : undefined, small ? `${count(small, "photo")} came out smaller: this browser has a size limit.` : undefined];
  return outcome(r.done.map((d) => ({ item: d.item, name: withExt(d.item.name, EXT[o.type]!), blob: d.value.blob })), notes.filter(Boolean).join(" ") || undefined);
}

export async function toPdf(items: Item[], o: { paper: "photo" | "a4" | "letter"; margin: number; edge: number; quality: number; name: string }): Promise<Outcome | null> {
  const photos = items.filter((i) => i.kind !== "video");
  const r = await each("Making the PDF", photos, (i, _, s) => makePicture(i, { type: "image/jpeg", quality: o.quality, edge: o.edge, facts: "none" }, s));
  if (!r.done.length) { if (!r.stopped) say("There are no photos to put in a PDF."); return null; }
  if (r.stopped) return null;
  const { makePdf } = await import("./pdf");
  const pdf = makePdf(r.done.map((d) => ({ jpeg: d.value.blob, w: d.value.w, h: d.value.h })), { paper: o.paper, margin: o.margin, title: o.name });
  return { files: [new File([pdf], `${o.name}.pdf`, { type: "application/pdf" })], from: [null], note: missed(r.failed) };
}

export async function clean(items: Item[], how: "place" | "all"): Promise<Outcome | null> {
  const { strip } = await import("./strip");
  const list = withPartners(items);
  let turned = 0;
  const r = await each("Removing", list, async (i, _, s) => {
    const f = await i.file(), out = i.kind === "raw" ? null : await strip(f, how);
    if (out) return { name: i.name, blob: out };
    if (i.kind !== "photo") throw new Error("not possible");
    turned++;
    return { name: withExt(i.name, "jpg"), blob: (await makePicture(i, { type: "image/jpeg", quality: 0.94, facts: how === "all" ? "none" : "no place", taken: taken(i) }, s)).blob };
  });
  if (!r.done.length) { if (!r.stopped) say("Information can't be taken out of these files here."); return null; }
  const notes = [turned ? `${count(turned, "photo")} had to be turned into JPG for this.` : undefined, r.failed.length ? `${count(r.failed.length, "file")} (RAW, or a video of a kind that can't be cleaned here) left out.` : undefined];
  return outcome(r.done.map((d) => ({ item: d.item, ...d.value })), notes.filter(Boolean).join(" ") || undefined);
}

export async function zip(items: Item[], o: { name: string; password?: string; hideNames?: boolean; without?: "place" | "all" }): Promise<Outcome | null> {
  const source = o.without ? await clean(items, o.without) : await originals(items);
  if (!source) return null;
  const { makeZip } = await import("./zip");
  const c = new AbortController(), total = source.files.reduce((n, f) => n + f.size, 0);
  const turns = o.password && o.hideNames ? 2 : 1;
  let base = 0;
  const onProgress = (done: number) => app.set({ busy: { label: o.password ? "Locking" : "Zipping", done: Math.round(((base + done) / (total * turns || 1)) * 100), total: 100, stop: () => c.abort() } });
  onProgress(0);
  try {
    const several = new Set(source.from.map((i) => i?.folder ?? "")).size > 1;
    const entries = source.files.map((f, n) => ({ name: several && source.from[n]?.folder ? `${source.from[n]!.folder}/${f.name}` : f.name, blob: f as Blob, modified: f.lastModified }));
    let out: Blob;
    if (o.password && o.hideNames) { const inner = await makeZip(entries, { onProgress, signal: c.signal }); base = total; out = await makeZip([{ name: "photos.zip", blob: inner }], { password: o.password, onProgress, signal: c.signal }); } else out = await makeZip(entries, { password: o.password || undefined, onProgress, signal: c.signal });
    return { files: [new File([out], `${o.name}.zip`, { type: "application/zip" })], from: [null], note: source.note };
  } catch (e) { trouble(e); return null; } finally { app.set({ busy: null }); }
}

// ---- handing over ----

export const canShare = (files: File[]): boolean => { try { return !!navigator.canShare?.({ files }); } catch { return false; } };
/** False when the browser wants a fresh tap first. */
export async function share(files: File[]): Promise<boolean> {
  try { await navigator.share({ files }); return true; } catch (e) { const n = (e as Error).name; if (n === "AbortError") return true; if (n === "NotAllowedError") return false; trouble(e); return true; }
}
export function download(file: File): void {
  const u = URL.createObjectURL(file), a = document.createElement("a");
  a.href = u; a.download = file.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60_000);
}
export async function saveAll(files: File[], name: string): Promise<void> {
  if (files.length === 1) return download(files[0]!);
  const { makeZip } = await import("./zip");
  download(new File([await makeZip(files.map((f) => ({ name: f.name, blob: f, modified: f.lastModified })))], `${name}.zip`, { type: "application/zip" }));
}

/** The one opened folder all of these came from, if there is one. */
export function homeOf(items: Item[]): Source | null { const s = items[0] && sourceOf(items[0]); return s?.dir && items.every((i) => i.sourceId === s.id) ? s : null; }

/** Puts new files beside the photos they came from. A name in use gets a number; nothing is replaced. */
export async function putBeside(o: Outcome, home: Source): Promise<void> {
  if (!(await mayWrite(home))) return say("The browser didn't allow changes in that folder.");
  let n = 0;
  try { for (const [k, f] of o.files.entries()) { const d = await resolveDir(home.dir!, o.from[k]?.folder ?? ""); await writeNew(d, await freeName(d, f.name), f); n++; } say(`${count(n, "file")} saved in ${home.name}.`); } catch (e) { trouble(e); }
  if (n) await reread(home);
}

// ---- changes in an opened folder ----

/** Moves or renames, telling what went wrong and leaving the rest as it was. */
async function shift(home: Source, label: string, list: { item: Item; folder: string; name: string }[]): Promise<{ done: { item: Item; path: string }[]; failed: { item: Item; why: string }[] }> {
  const to = new Map(list.map((l) => [l.item, l]));
  const r = await each(label, list.map((l) => l.item), async (i) => {
    const t = to.get(i)!, from = await resolveDir(home.dir!, i.folder), dir = await resolveDir(home.dir!, t.folder, true);
    await saveTaken(i, t.name);
    await moveFile(from, i.name, dir, t.name);
    return t.folder ? `${t.folder}/${t.name}` : t.name;
  }, 1);
  return { done: r.done.map((d) => ({ item: d.item, path: d.value })), failed: r.failed };
}
const problem = (f: { item: Item; why: string }[]) => (f.length ? ` ${count(f.length, "file")} stayed as ${f.length === 1 ? "it was" : "they were"}: ${f[0]!.why}.` : "");

export async function renameInPlace(items: Item[], names: string[], home: Source): Promise<void> {
  if (!(await mayWrite(home))) return say("The browser didn't allow changes in that folder.");
  // A RAW and a Live Photo's video take their photo's new name, or they would stop being a pair.
  const list = items.flatMap((i, n) => [{ item: i, folder: i.folder, name: names[n]! }, ...[i.raw, i.live].filter((x): x is Item => !!x).map((x) => ({ item: x, folder: x.folder, name: `${stemOf(names[n]!)}.${extOf(x.name) ? x.name.slice(stemOf(x.name).length + 1) : x.ext}` }))]).filter((l) => l.name !== l.item.name);
  const r = await shift(home, "Renaming", list);
  await reread(home);
  app.set({ chosen: new Set() });
  say(`${count(r.done.length, "file")} renamed.${problem(r.failed)}`, r.done.length ? { label: "Undo", run: () => void undoMoves(home, r.done).catch(trouble) } : undefined);
}
async function undoMoves(home: Source, done: { item: Item; path: string }[]): Promise<void> {
  let n = 0;
  for (const d of [...done].reverse()) { const cut = d.path.lastIndexOf("/"); const from = await resolveDir(home.dir!, d.path.slice(0, Math.max(0, cut))), to = await resolveDir(home.dir!, d.item.folder, true); await moveFile(from, d.path.slice(cut + 1), to, d.item.name); n++; }
  await reread(home);
  say(`${count(n, "file")} back as before.`);
}

export async function moveTo(items: Item[], folder: string, home: Source): Promise<void> {
  if (!(await mayWrite(home))) return say("The browser didn't allow changes in that folder.");
  const all = withPartners(items).filter((i) => i.folder !== folder), dir = await resolveDir(home.dir!, folder, true);
  const list: { item: Item; folder: string; name: string }[] = [], used = new Set<string>();
  for (const i of all) { let name = await freeName(dir, i.name); if (used.has(name.toLowerCase())) name = uniqueNames([name], used)[0]!; used.add(name.toLowerCase()); list.push({ item: i, folder, name }); }
  const r = await shift(home, "Moving", list);
  await reread(home);
  app.set({ chosen: new Set() });
  say(`${count(r.done.length, "file")} moved to ${folder.split("/").pop() || home.name}.${problem(r.failed)}`, r.done.length ? { label: "Undo", run: () => void undoMoves(home, r.done).catch(trouble) } : undefined);
}

export async function toBin(items: Item[], home: Source): Promise<void> {
  if (!(await mayWrite(home))) return say("The browser didn't allow changes in that folder.");
  const stamp = binStamp();
  const r = await each("Moving to the bin", withPartners(items), (i) => moveToBin(home.dir!, i.path, stamp), 1);
  await reread(home);
  app.set({ chosen: new Set() });
  const back = async () => { for (const d of r.done) await restore(home.dir!, { stamp, path: d.value.split("/").slice(2).join("/") }); await reread(home); say(`${count(r.done.length, "file")} put back.`); };
  say(`${count(r.done.length, "file")} moved to the bin.${problem(r.failed)}`, r.done.length ? { label: "Undo", run: () => void back().catch(trouble) } : undefined);
}

/** Photos that were only chosen, not in a folder Fotoz can change: they leave the view, the files stay. */
export function leaveOut(items: Item[]): void {
  const gone = new Set(withPartners(items).map((i) => i.id)), files = app.get().files.filter((f) => !gone.has(f.id));
  if (!files.length) return close(items[0]!.sourceId);
  app.set({ files, items: app.get().items.filter((i) => !gone.has(i.id)), shown: app.get().shown.filter((i) => !gone.has(i.id)), chosen: new Set(), open: null, version: app.get().version + 1 });
}
