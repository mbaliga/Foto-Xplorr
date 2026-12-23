import { blankPlace, orientationSegment, tidyTiff } from "./strip";

/**
 * A canvas forgets when and with what a photo was taken. These put the camera's facts back into a converted or edited
 * copy, so it still sorts under the right day everywhere else.
 */
const u32 = (b: Uint8Array, p: number) => ((b[p]! << 24) | (b[p + 1]! << 16) | (b[p + 2]! << 8) | b[p + 3]!) >>> 0;
const str = (b: Uint8Array, p: number, n: number) => String.fromCharCode(...b.subarray(p, p + n));

/** The EXIF block (from its "II" or "MM") inside a JPEG, PNG, WebP, HEIC or AVIF, as a copy. */
export function findExif(b: Uint8Array): Uint8Array | null {
  let at = -1, end = b.length;
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let p = 2; p + 4 < b.length && b[p] === 0xff && b[p + 1] !== 0xda; ) {
      const n = 2 + ((b[p + 2]! << 8) | b[p + 3]!);
      if (b[p + 1] === 0xe1 && str(b, p + 4, 6) === "Exif\0\0") { at = p + 10; end = p + n; break; }
      p += n;
    }
  } else if (u32(b, 0) === 0x89504e47) {
    for (let p = 8; p + 12 < b.length; p += 12 + u32(b, p)) if (str(b, p + 4, 4) === "eXIf") { at = p + 8; end = at + u32(b, p); break; }
  } else {
    // HEIC, AVIF and WebP: the block starts with the same marks wherever the container put it.
    for (let p = b.indexOf(0x45); p >= 0 && p + 14 < b.length; p = b.indexOf(0x45, p + 1)) if (str(b, p, 6) === "Exif\0\0" && isTiff(b, p + 6)) { at = p + 6; break; }
    if (at < 0 && str(b, 0, 4) === "RIFF") for (let p = 12; p + 8 < b.length; ) { const n = b[p + 4]! | (b[p + 5]! << 8) | (b[p + 6]! << 16) | (b[p + 7]! << 24); if (str(b, p, 4) === "EXIF") { at = p + 8; end = at + n; break; } p += 8 + n + (n & 1); }
  }
  if (at < 0 || !isTiff(b, at)) return null;
  const n = tiffLength(b.subarray(at, end));
  return n ? b.slice(at, at + n) : null;
}
const isTiff = (b: Uint8Array, p: number) => (b[p] === 0x49 && b[p + 1] === 0x49 && b[p + 2] === 42) || (b[p] === 0x4d && b[p + 1] === 0x4d && b[p + 3] === 42);

const SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
/** How far the tables of an EXIF block and the values they point at reach. 0 when it makes no sense. */
export function tiffLength(b: Uint8Array): number {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), le = b[0] === 0x49;
  let end = 8;
  const seen = new Set<number>();
  const table = (at: number): boolean => {
    if (!at || seen.has(at)) return true;
    if (at + 2 > b.length) return false;
    seen.add(at);
    const n = v.getUint16(at, le);
    if (at + 6 + n * 12 > b.length) return false;
    end = Math.max(end, at + 6 + n * 12);
    let jpegAt = 0, jpegN = 0;
    for (let i = 0; i < n; i++) {
      const e = at + 2 + i * 12, tag = v.getUint16(e, le), size = (SIZE[v.getUint16(e + 2, le)] ?? 1) * v.getUint32(e + 4, le), to = v.getUint32(e + 8, le);
      if (size > 4) { if (to + size > b.length) return false; end = Math.max(end, to + size); }
      if ((tag === 0x8769 || tag === 0x8825 || tag === 0xa005) && !table(to)) return false;
      if (tag === 0x201) jpegAt = to;
      if (tag === 0x202) jpegN = to;
    }
    if (jpegAt + jpegN <= b.length) end = Math.max(end, jpegAt + jpegN);
    return table(v.getUint32(at + 2 + n * 12, le));
  };
  try { return table(v.getUint32(4, le)) ? end : 0; } catch { return 0; }
}

/** When there is no block to copy (a RAW, a screenshot): just the camera and the date taken. */
export function plainFacts(o: { taken?: number; camera?: string }): Uint8Array | null {
  if (!o.taken) return null;
  const d = new Date(o.taken), two = (n: number) => String(n).padStart(2, "0");
  const when = `${d.getFullYear()}:${two(d.getMonth() + 1)}:${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}\0`;
  const model = ((o.camera ?? "").replace(/[^\x20-\x7e]/g, "") || "Unknown") + "\0";
  const enc = new TextEncoder();
  const ifd0 = 8, exif = ifd0 + 2 + 3 * 12 + 4, data = exif + 2 + 12 + 4;
  const modelAt = data + when.length, out = new Uint8Array(modelAt + Math.max(model.length, 5));
  const v = new DataView(out.buffer);
  out.set([0x4d, 0x4d, 0, 42]); v.setUint32(4, 8);
  const put = (p: number, tag: number, type: number, n: number, value: number, short = false) => { v.setUint16(p, tag); v.setUint16(p + 2, type); v.setUint32(p + 4, n); if (short) v.setUint16(p + 8, value); else v.setUint32(p + 8, value); };
  v.setUint16(ifd0, 3);
  const padded = model.padEnd(5, "\0");
  put(ifd0 + 2, 0x0110, 2, padded.length, modelAt); put(ifd0 + 14, 0x0112, 3, 1, 1, true); put(ifd0 + 26, 0x8769, 4, 1, exif);
  v.setUint16(exif, 1); put(exif + 2, 0x9003, 2, when.length, data);
  out.set(enc.encode(when), data); out.set(enc.encode(padded), modelAt);
  return out;
}

/** Upright, without the old thumbnail, with or without the place. */
export function forCopy(tiff: Uint8Array, keepPlace: boolean): Uint8Array | null {
  const t = tiff.slice();
  try { tidyTiff(t); if (!keepPlace) blankPlace(t); return t; } catch { return null; }
}

/** Writes the block into a JPEG, PNG or WebP made by a canvas. Other kinds come back as they were. */
export async function putFacts(made: Blob, tiff: Uint8Array): Promise<Blob> {
  if (made.type === "image/jpeg") {
    if (tiff.length > 65525) return made;
    const n = tiff.length + 8;
    return new Blob([made.slice(0, 2), Uint8Array.from([0xff, 0xe1, n >> 8, n & 255, 0x45, 0x78, 0x69, 0x66, 0, 0]), tiff as BlobPart, made.slice(2)], { type: made.type });
  }
  if (made.type === "image/png") {
    const { crc32 } = await import("./crypto");
    const chunk = new Uint8Array(12 + tiff.length), v = new DataView(chunk.buffer);
    v.setUint32(0, tiff.length); chunk.set([0x65, 0x58, 0x49, 0x66], 4); chunk.set(tiff, 8); v.setUint32(8 + tiff.length, crc32(chunk.subarray(4, 8 + tiff.length)));
    return new Blob([made.slice(0, 33), chunk, made.slice(33)], { type: made.type });
  }
  if (made.type === "image/webp") {
    const b = new Uint8Array(await made.arrayBuffer());
    const exif = new Uint8Array(8 + tiff.length + (tiff.length & 1));
    exif.set([0x45, 0x58, 0x49, 0x46]); new DataView(exif.buffer).setUint32(4, tiff.length, true); exif.set(tiff, 8);
    const { readHead } = await import("../core/dims");
    const head = readHead(b)!;
    let front: Uint8Array, rest: Uint8Array;
    if (str(b, 12, 4) === "VP8X") { front = b.slice(12, 30); front[8]! |= 8; rest = b.subarray(30); } else {
      const w = head.w - 1, h = head.h - 1;
      const alpha = str(b, 12, 4) === "VP8L" && !!(b[24]! & 0x10);
      front = Uint8Array.from([0x56, 0x50, 0x38, 0x58, 10, 0, 0, 0, 8 | (alpha ? 16 : 0), 0, 0, 0, w & 255, (w >> 8) & 255, w >> 16, h & 255, (h >> 8) & 255, h >> 16]);
      rest = b.subarray(12);
    }
    const riff = new Uint8Array(12);
    riff.set(b.subarray(0, 12)); new DataView(riff.buffer).setUint32(4, 4 + front.length + rest.length + exif.length, true);
    return new Blob([riff, front as BlobPart, rest as BlobPart, exif], { type: made.type });
  }
  return made;
}

export { orientationSegment };
