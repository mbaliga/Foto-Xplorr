/**
 * Every change to files in an opened folder goes through here, and keeps one promise: nothing is overwritten, and an
 * original leaves its place only after its bytes are safely in the new one.
 */
export const BIN = "Fotoz bin";
const PIECE = 4 * 1024 * 1024;

export class NameTaken extends Error { constructor(public taken: string) { super(`${taken} already exists`); this.name = "NameTaken"; } }

const named = (e: unknown, n: string) => e instanceof Error && e.name === n;

export async function isTaken(dir: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try { await dir.getFileHandle(name); return true; } catch (e) { if (named(e, "NotFoundError")) return false; if (named(e, "TypeMismatchError")) return true; throw e; }
}

export async function freeName(dir: FileSystemDirectoryHandle, name: string): Promise<string> {
  const dot = name.lastIndexOf("."), cut = dot > 0 ? dot : name.length;
  for (let i = 1; ; i++) { const n = i === 1 ? name : `${name.slice(0, cut)} (${i})${name.slice(cut)}`; if (!(await isTaken(dir, n))) return n; }
}

export async function resolveDir(root: FileSystemDirectoryHandle, path: string, create = false): Promise<FileSystemDirectoryHandle> {
  let d = root;
  for (const part of path.split("/").filter(Boolean)) d = await d.getDirectoryHandle(part, { create });
  return d;
}

/** Safari keeps `createWritable` from the kept copy until version 26, but lets a worker write there. */
let writer: Worker | null = null, jobs = 0;
function writeInWorker(handle: FileSystemFileHandle, blob: Blob): Promise<void> {
  writer ??= new Worker(new URL("../workers/write.worker.ts", import.meta.url), { type: "module" });
  const id = ++jobs, w = writer;
  return new Promise((done, fail) => {
    const heard = (e: MessageEvent<{ id: number; error?: string }>) => { if (e.data.id !== id) return; w.removeEventListener("message", heard); if (e.data.error) fail(new Error(e.data.error)); else done(); };
    w.addEventListener("message", heard);
    w.postMessage({ id, handle, blob });
  });
}

/** Creates a new file. Throws NameTaken rather than touch one that exists. A failed write leaves nothing behind. */
export async function writeNew(dir: FileSystemDirectoryHandle, name: string, blob: Blob): Promise<FileSystemFileHandle> {
  if (await isTaken(dir, name)) throw new NameTaken(name);
  const h = await dir.getFileHandle(name, { create: true });
  try {
    if (typeof h.createWritable === "function") {
      const w = await h.createWritable();
      try { await w.write(blob); await w.close(); } catch (e) { await w.abort?.().catch(() => {}); throw e; }
    } else await writeInWorker(h, blob);
    if ((await h.getFile()).size !== blob.size) throw new Error(`${name} was not written completely`);
    return h;
  } catch (e) { await dir.removeEntry(name).catch(() => {}); throw e; }
}

async function sameBytes(a: Blob, b: Blob): Promise<boolean> {
  if (a.size !== b.size) return false;
  for (let p = 0; p < a.size; p += PIECE) {
    const [x, y] = (await Promise.all([a.slice(p, p + PIECE).arrayBuffer(), b.slice(p, p + PIECE).arrayBuffer()])).map((z) => new Uint8Array(z)) as [Uint8Array, Uint8Array];
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  }
  return true;
}

/**
 * Moves or renames one file. Uses the browser's own move where it has one (it keeps the file's date); otherwise
 * copies, compares every byte, and only then removes the old one.
 */
export async function moveFile(from: FileSystemDirectoryHandle, name: string, to: FileSystemDirectoryHandle, newName: string): Promise<FileSystemFileHandle> {
  const same = await from.isSameEntry(to);
  if (same && name === newName) return from.getFileHandle(name);
  if (same && name.toLowerCase() === newName.toLowerCase()) {
    // Only the case changes, which some disks can't tell apart: go by way of a third name.
    const between = await freeName(from, `${newName}.fotoz`);
    await moveFile(from, name, from, between);
    try { return await moveFile(from, between, to, newName); } catch (e) { await moveFile(from, between, from, name).catch(() => {}); throw e; }
  }
  if (await isTaken(to, newName)) throw new NameTaken(newName);
  const old = await from.getFileHandle(name), file = await old.getFile();
  if (typeof old.move === "function") {
    try {
      await old.move(to, newName);
      const h = await to.getFileHandle(newName);
      if ((await h.getFile()).size === file.size) return h;
    } catch { /* not here; copy instead */ }
    if (await isTaken(to, newName)) throw new Error(`${name} could not be moved`);
  }
  const h = await writeNew(to, newName, file);
  if (!(await sameBytes(file, await h.getFile()))) { await to.removeEntry(newName).catch(() => {}); throw new Error(`${name} did not copy correctly, so it was left where it is`); }
  await from.removeEntry(name);
  return h;
}

const split = (path: string): [string, string] => { const i = path.lastIndexOf("/"); return [path.slice(0, Math.max(0, i)), path.slice(i + 1)]; };

export function binStamp(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}.${p(now.getMinutes())}.${p(now.getSeconds())}`;
}

/**
 * Deleting moves files into "Fotoz bin" inside the same folder, under the time of the deletion and with their folders
 * kept, so they can be found and put back with any file manager, with or without Fotoz.
 */
export async function moveToBin(root: FileSystemDirectoryHandle, path: string, stamp: string): Promise<string> {
  const [folder, name] = split(path);
  const from = await resolveDir(root, folder), to = await resolveDir(root, [BIN, stamp, folder].join("/"), true);
  const free = await freeName(to, name);
  await moveFile(from, name, to, free);
  return [BIN, stamp, folder, free].filter(Boolean).join("/");
}

export interface Binned { stamp: string; path: string; handle: FileSystemFileHandle }
export async function listBin(root: FileSystemDirectoryHandle): Promise<Binned[]> {
  const out: Binned[] = [];
  let bin: FileSystemDirectoryHandle;
  try { bin = await root.getDirectoryHandle(BIN); } catch { return out; }
  const walk = async (d: FileSystemDirectoryHandle, stamp: string, at: string) => { for await (const [n, h] of entries(d)) if (h.kind === "directory") await walk(h as FileSystemDirectoryHandle, stamp, at ? `${at}/${n}` : n); else if (stamp) out.push({ stamp, path: at ? `${at}/${n}` : n, handle: h as FileSystemFileHandle }); };
  for await (const [n, h] of entries(bin)) if (h.kind === "directory") await walk(h as FileSystemDirectoryHandle, n, "");
  return out.sort((a, b) => b.stamp.localeCompare(a.stamp) || a.path.localeCompare(b.path));
}

/** Puts a file back where it was; beside whatever took its name since, never over it. Returns its path. */
export async function restore(root: FileSystemDirectoryHandle, b: Pick<Binned, "stamp" | "path">): Promise<string> {
  const [folder, name] = split(b.path);
  const from = await resolveDir(root, [BIN, b.stamp, folder].join("/")), to = await resolveDir(root, folder, true);
  const free = await freeName(to, name);
  await moveFile(from, name, to, free);
  await tidyBin(root, b.stamp, folder);
  return folder ? `${folder}/${free}` : free;
}

export async function deleteForGood(root: FileSystemDirectoryHandle, b: Pick<Binned, "stamp" | "path">): Promise<void> {
  const [folder, name] = split(b.path);
  await (await resolveDir(root, [BIN, b.stamp, folder].join("/"))).removeEntry(name);
  await tidyBin(root, b.stamp, folder);
}

/** Removes folders the bin no longer needs. `removeEntry` without `recursive` refuses a folder that holds anything. */
async function tidyBin(root: FileSystemDirectoryHandle, stamp: string, folder: string): Promise<void> {
  const parts = [BIN, stamp, ...folder.split("/").filter(Boolean)];
  try { while (parts.length) { const last = parts.pop()!; await (await resolveDir(root, parts.join("/"))).removeEntry(last); } } catch { /* not empty: stays */ }
}

/** Saves over a photo: the old one goes to the bin first, so it can always be put back. */
export async function replaceFile(root: FileSystemDirectoryHandle, path: string, blob: Blob, stamp: string): Promise<FileSystemFileHandle> {
  const [folder, name] = split(path), dir = await resolveDir(root, folder);
  const spare = await freeName(dir, `${name}.fotoz`);
  await writeNew(dir, spare, blob); // the new picture is on the disk before the old one moves
  let binned = "";
  try {
    binned = await moveToBin(root, path, stamp);
    return await moveFile(dir, spare, dir, name);
  } catch (e) {
    // The photo goes back to its place before the unfinished save is thrown away; if it can't, both files stay.
    if (binned) {
      const [bin, kept] = split(binned);
      try { await moveFile(await resolveDir(root, bin), kept, dir, name); } catch { throw new Error(`${name} is in ${BIN}, and the new version is beside it as ${spare}`); }
    }
    await dir.removeEntry(spare).catch(() => {});
    throw e;
  }
}

type Entries = AsyncIterable<[string, FileSystemHandle]>;
export const entries = (d: FileSystemDirectoryHandle): Entries => (d as unknown as { entries(): Entries }).entries();

/** Every file under a folder, leaving out the bin and hidden folders. */
export async function* walk(dir: FileSystemDirectoryHandle, at = ""): AsyncGenerator<{ path: string; handle: FileSystemFileHandle }> {
  const inside: [string, FileSystemDirectoryHandle][] = [];
  for await (const [name, h] of entries(dir)) {
    if (name.startsWith(".") || (!at && name === BIN) || name === "$RECYCLE.BIN" || name === "@eaDir") continue;
    if (h.kind === "directory") inside.push([name, h as FileSystemDirectoryHandle]); else yield { path: at + name, handle: h as FileSystemFileHandle };
  }
  for (const [name, d] of inside) yield* walk(d, `${at}${name}/`);
}
