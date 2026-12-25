import { AesCtrLe, crc32, HmacSha1, winzipKeys } from "./crypto";

/**
 * Writes a ZIP without compressing (photos and videos already are). The result is a Blob that points at the original
 * files, so a large album isn't copied into memory. With a password every file is AES-256 encrypted in WinZip's
 * AE-2 form, which 7-Zip, WinZip, Keka, macOS Archive Utility's replacements and most phone file managers open.
 * File names are not encrypted by that format.
 */
export interface Entry { name: string; blob: Blob; modified?: number }
export interface ZipOptions {
  password?: string;
  /** Called with the bytes done so far. */
  onProgress?: (done: number) => void;
  signal?: AbortSignal;
  /** Use the 64-bit records even when they aren't needed; for tests. */
  force64?: boolean;
}

const PIECE = 4 * 1024 * 1024;
const MAX32 = 0xffffffff;

export async function makeZip(entries: Entry[], o: ZipOptions = {}): Promise<Blob> {
  const parts: BlobPart[] = [], central: BlobPart[] = [];
  let at = 0, done = 0;
  const names = uniqueNames(entries.map((e) => e.name));
  for (const [i, e] of entries.entries()) {
    const name = new TextEncoder().encode(names[i]!);
    const [time, date] = dosTime(e.modified ?? Date.now());
    let crc = 0, body: BlobPart[], stored: number;
    if (o.password) {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const keys = await winzipKeys(o.password, salt);
      const aes = new AesCtrLe(keys.aes), mac = new HmacSha1(keys.mac);
      body = [salt as BlobPart, keys.check as BlobPart];
      await eachPiece(e.blob, o, (b) => { aes.apply(b); mac.update(b); body.push(new Blob([b as BlobPart])); o.onProgress?.((done += b.length)); });
      body.push(mac.digest().slice(0, 10) as BlobPart);
      stored = e.blob.size + 16 + 2 + 10;
    } else {
      await eachPiece(e.blob, o, (b) => { crc = crc32(b, crc); o.onProgress?.((done += b.length)); });
      body = [e.blob];
      stored = e.blob.size;
    }
    const big = !!o.force64 || stored >= MAX32 || at >= MAX32;
    const method = o.password ? 99 : 0, version = o.password ? 51 : big ? 45 : 20;
    const flags = 0x800 | (o.password ? 1 : 0);
    const aesExtra = o.password ? bytes((w) => { w.u16(0x9901); w.u16(7); w.u16(2); w.u8(0x41); w.u8(0x45); w.u8(3); w.u16(0); }) : new Uint8Array(0);
    const local64 = big ? bytes((w) => { w.u16(1); w.u16(16); w.u64(e.blob.size); w.u64(stored); }) : new Uint8Array(0);
    const header = bytes((w) => {
      w.u32(0x04034b50); w.u16(version); w.u16(flags); w.u16(method); w.u16(time); w.u16(date); w.u32(crc);
      w.u32(big ? MAX32 : stored); w.u32(big ? MAX32 : e.blob.size); w.u16(name.length); w.u16(local64.length + aesExtra.length);
      w.raw(name); w.raw(local64); w.raw(aesExtra);
    });
    const start = at;
    parts.push(header as BlobPart, ...body);
    at += header.length + stored;
    const central64 = big ? bytes((w) => { w.u16(1); w.u16(24); w.u64(e.blob.size); w.u64(stored); w.u64(start); }) : new Uint8Array(0);
    central.push(bytes((w) => {
      w.u32(0x02014b50); w.u16(version); w.u16(version); w.u16(flags); w.u16(method); w.u16(time); w.u16(date); w.u32(crc);
      w.u32(big ? MAX32 : stored); w.u32(big ? MAX32 : e.blob.size); w.u16(name.length); w.u16(central64.length + aesExtra.length);
      w.u16(0); w.u16(0); w.u16(0); w.u32(0); w.u32(big ? MAX32 : start); w.raw(name); w.raw(central64); w.raw(aesExtra);
    }) as BlobPart);
  }
  const directory = new Blob(central);
  const n = entries.length, dirAt = at;
  const big = !!o.force64 || n >= 0xffff || dirAt >= MAX32 || directory.size >= MAX32;
  const end = bytes((w) => {
    if (big) {
      w.u32(0x06064b50); w.u64(44); w.u16(45); w.u16(45); w.u32(0); w.u32(0); w.u64(n); w.u64(n); w.u64(directory.size); w.u64(dirAt);
      w.u32(0x07064b50); w.u32(0); w.u64(dirAt + directory.size); w.u32(1);
    }
    w.u32(0x06054b50); w.u16(0); w.u16(0); w.u16(big ? 0xffff : n); w.u16(big ? 0xffff : n);
    w.u32(big ? MAX32 : directory.size); w.u32(big ? MAX32 : dirAt); w.u16(0);
  });
  return new Blob([...parts, directory, end as BlobPart], { type: "application/zip" });
}

async function eachPiece(b: Blob, o: ZipOptions, use: (b: Uint8Array) => void): Promise<void> {
  for (let p = 0; p < b.size; p += PIECE) {
    o.signal?.throwIfAborted();
    use(new Uint8Array(await b.slice(p, p + PIECE).arrayBuffer()));
  }
}

/** Two photos of one name become "a.jpg" and "a (2).jpg", never one over the other. */
export function uniqueNames(names: string[], taken: Iterable<string> = []): string[] {
  const used = new Set([...taken].map((n) => n.toLowerCase()));
  return names.map((name) => {
    const slash = name.lastIndexOf("/"), dot = name.lastIndexOf(".");
    const cut = dot > slash + 1 ? dot : name.length;
    let out = name;
    for (let i = 2; used.has(out.toLowerCase()); i++) out = `${name.slice(0, cut)} (${i})${name.slice(cut)}`;
    used.add(out.toLowerCase());
    return out;
  });
}

export function dosTime(ms: number): [number, number] {
  const d = new Date(ms), y = Math.min(2107, Math.max(1980, d.getFullYear()));
  return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()];
}

interface W { u8(v: number): void; u16(v: number): void; u32(v: number): void; u64(v: number): void; raw(b: Uint8Array): void }
function bytes(write: (w: W) => void): Uint8Array {
  const out: number[] = [];
  const w: W = {
    u8: (v) => out.push(v & 255), u16: (v) => out.push(v & 255, (v >>> 8) & 255),
    u32: (v) => out.push(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255),
    u64: (v) => { w.u32(v % 2 ** 32); w.u32(Math.floor(v / 2 ** 32)); }, raw: (b) => { for (const x of b) out.push(x); },
  };
  write(w);
  return Uint8Array.from(out);
}
