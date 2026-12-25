import { blobReader, boxes, findBox } from "../core/mp4";

/**
 * Takes hidden information out of a file without touching the picture. The picture data is copied byte for byte.
 *  - "place": GPS, and the notes that may name a place.
 *  - "all": everything except what the picture needs to look right (its rotation and its colour profile).
 * Returns null when this kind of file can't be cleaned safely here; the caller says so, and offers a converted copy.
 */
export type Strip = "place" | "all";

const u16 = (b: Uint8Array, p: number) => (b[p]! << 8) | b[p + 1]!;
const u32 = (b: Uint8Array, p: number) => ((b[p]! << 24) | (b[p + 1]! << 16) | (b[p + 2]! << 8) | b[p + 3]!) >>> 0;
const l32 = (b: Uint8Array, p: number) => (b[p]! | (b[p + 1]! << 8) | (b[p + 2]! << 16) | (b[p + 3]! << 24)) >>> 0;
const str = (b: Uint8Array, p: number, n: number) => String.fromCharCode(...b.subarray(p, p + n));
const latin = (b: Uint8Array) => new TextDecoder("latin1").decode(b);
const PLACE_WORDS = /exif:GPS|GPSLatitude|photoshop:(City|State|Country)|Iptc4xmp(Core|Ext):(Location|CountryCode|Sublocation|City|ProvinceState|CountryName|LocationCreated|LocationShown)/;

export async function strip(file: Blob, how: Strip): Promise<Blob | null> {
  const first = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const type = file.type;
  if (first[0] === 0xff && first[1] === 0xd8) return new Blob(stripJpeg(new Uint8Array(await file.arrayBuffer()), how) as BlobPart[], { type: "image/jpeg" });
  if (u32(first, 0) === 0x89504e47) return new Blob(stripPng(new Uint8Array(await file.arrayBuffer()), how) as BlobPart[], { type: "image/png" });
  if (str(first, 0, 4) === "RIFF" && str(first, 8, 4) === "WEBP") return new Blob([stripWebp(new Uint8Array(await file.arrayBuffer()), how) as BlobPart], { type: "image/webp" });
  if (str(first, 0, 4) === "GIF8") return new Blob([file], { type: "image/gif" }); // a GIF holds neither camera facts nor places
  if (str(first, 4, 4) === "ftyp" && /^(isom|iso2|iso[4-9]|mp4[12]|qt  |M4V |avc1|3gp|MSNV|mmp4)/.test(str(first, 8, 4))) return stripMovie(file, how, type);
  return null;
}

export function stripJpeg(b: Uint8Array, how: Strip): Uint8Array[] {
  const out: Uint8Array[] = [b.subarray(0, 2)];
  let p = 2;
  while (p + 4 <= b.length && b[p] === 0xff) {
    const m = b[p + 1]!;
    if (m === 0xff) { p++; continue; }
    if (m === 0xda) break;
    const n = 2 + u16(b, p + 2), seg = b.subarray(p, p + n), body = p + 4;
    const name = latin(b.subarray(body, body + 40));
    if (m === 0xe1 && name.startsWith("Exif\0\0")) {
      if (how === "place") out.push(blankGps(seg.slice()));
      else { const o = orientationOf(seg.subarray(10)); if (o > 1) out.push(orientationSegment(o)); }
    } else if (m === 0xe1) { if (how === "place" && !PLACE_WORDS.test(latin(seg))) out.push(seg); }
    else if (m === 0xed) { if (how === "place" && !iptcPlace(seg)) out.push(seg); }
    else if (m === 0xe2 && name.startsWith("ICC_PROFILE")) out.push(seg);
    else if (m === 0xe0 || m === 0xee) out.push(seg);
    else if ((m >= 0xe1 && m <= 0xef) || m === 0xfe) { if (how === "place") out.push(seg); }
    else out.push(seg);
    p += n;
  }
  let end = b.length;
  if (how === "all") {
    // Anything after the picture (a Motion Photo's video, a depth map) goes too. Progressive files hold several scans.
    let q = p;
    while (q + 1 < b.length) {
      if (b[q] !== 0xff) { q = b.indexOf(0xff, q + 1); if (q < 0) { q = b.length; break; } continue; }
      const m = b[q + 1]!;
      if (m === 0xd9) { end = q + 2; break; }
      if (m === 0 || m === 0xff || (m >= 0xd0 && m <= 0xd7)) { q += m === 0xff ? 1 : 2; continue; }
      q += 2 + u16(b, q + 2);
    }
  }
  out.push(b.subarray(p, end));
  return out;
}

/** Datasets 2:90 city, 2:92 sublocation, 2:95 state, 2:100 and 2:101 country, 2:26 and 2:27 location. */
function iptcPlace(seg: Uint8Array): boolean {
  for (let i = 0; i + 2 < seg.length; i++) if (seg[i] === 0x1c && seg[i + 1] === 2 && [26, 27, 90, 92, 95, 100, 101].includes(seg[i + 2]!)) return true;
  return false;
}

interface Tiff { g16(p: number): number; g32(p: number): number; s16(p: number, v: number): void; s32(p: number, v: number): void; ifd0: number }
function tiff(t: Uint8Array): Tiff | null {
  const little = t[0] === 0x49;
  if (!(little ? t[1] === 0x49 : t[0] === 0x4d && t[1] === 0x4d)) return null;
  const v = new DataView(t.buffer, t.byteOffset, t.byteLength);
  if (t.length < 14 || v.getUint16(2, little) !== 42) return null;
  return { g16: (p) => v.getUint16(p, little), g32: (p) => v.getUint32(p, little), s16: (p, x) => v.setUint16(p, x, little), s32: (p, x) => v.setUint32(p, x, little), ifd0: v.getUint32(4, little) };
}
const SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
function entry(t: Tiff, at: number, tag: number): number {
  const n = t.g16(at);
  for (let i = 0; i < n; i++) if (t.g16(at + 2 + i * 12) === tag) return at + 2 + i * 12;
  return -1;
}

export function orientationOf(t: Uint8Array): number {
  try { const x = tiff(t); const e = x ? entry(x, x.ifd0, 0x112) : -1; return e < 0 ? 1 : x!.g16(e + 8); } catch { return 1; }
}

/** Zeroes every GPS value, the GPS table itself, and the pointer to it. The file keeps its length and everything else its place. */
export function blankPlace(tb: Uint8Array): void {
  const t = tiff(tb);
  if (!t) return;
  const e = entry(t, t.ifd0, 0x8825);
  if (e < 0) return;
  const at = t.g32(e + 8), n = t.g16(at);
  for (let i = 0; i < n; i++) {
    const p = at + 2 + i * 12, size = (SIZES[t.g16(p + 2)] ?? 1) * t.g32(p + 4);
    if (size > 4) { const q = t.g32(p + 8); tb.fill(0, q, Math.min(tb.length, q + size)); }
  }
  tb.fill(0, at, at + 2 + n * 12);
  // The entry goes from the first table: the rest move up one, so readers never see an empty pointer.
  const count = t.g16(t.ifd0), end = t.ifd0 + 2 + count * 12;
  tb.copyWithin(e, e + 12, end + 4);
  tb.fill(0, end - 12 + 4, end + 4);
  t.s16(t.ifd0, count - 1);
}

function blankGps(seg: Uint8Array): Uint8Array {
  try { blankPlace(seg.subarray(10)); return seg; } catch { return orientationSegment(orientationOf(seg.subarray(10))); }
}

/** An EXIF block that says how the picture is turned and nothing else. */
export function orientationSegment(o: number): Uint8Array {
  return Uint8Array.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0]);
}

/** For a copy whose picture is already upright: says so, and drops the small preview of the old picture. */
export function tidyTiff(body: Uint8Array): void {
  const t = tiff(body);
  if (!t) throw new Error("not EXIF");
  const o = entry(t, t.ifd0, 0x112);
  if (o >= 0) t.s16(o + 8, 1);
  const next = t.ifd0 + 2 + t.g16(t.ifd0) * 12, thumb = t.g32(next);
  if (!thumb) return;
  const a = entry(t, thumb, 0x201), l = entry(t, thumb, 0x202);
  if (a >= 0 && l >= 0) body.fill(0, t.g32(a + 8), t.g32(a + 8) + t.g32(l + 8));
  t.s32(next, 0);
}

export function stripPng(b: Uint8Array, how: Strip): Uint8Array[] {
  const out = [b.subarray(0, 8)];
  for (let p = 8; p + 12 <= b.length; ) {
    const n = 12 + u32(b, p), type = str(b, p + 4, 4);
    const note = ["tEXt", "zTXt", "iTXt", "eXIf", "tIME"].includes(type);
    // Notes can be compressed, so "place" can't look inside them: any that could hold a place goes.
    if (!note || (how === "place" && (type === "tIME" || type === "tEXt"))) out.push(b.subarray(p, p + n));
    p += n;
    if (type === "IEND") break;
  }
  return out;
}

export function stripWebp(b: Uint8Array, how: Strip): Uint8Array {
  const keep: Uint8Array[] = [];
  let flags = 0, x = -1;
  for (let p = 12; p + 8 <= b.length; ) {
    const type = str(b, p, 4), n = 8 + l32(b, p + 4) + (l32(b, p + 4) & 1);
    const chunk = b.slice(p, p + n);
    if (type === "VP8X") { x = keep.length; flags = chunk[8]!; keep.push(chunk); } else if (type === "EXIF") {
      const at = str(chunk, 8, 6) === "Exif\0\0" ? 14 : 8;
      if (how === "place") { try { blankPlace(chunk.subarray(at)); keep.push(chunk); } catch { flags &= ~8; } } else flags &= ~8;
    } else if (type === "XMP ") { if (how === "place" && !PLACE_WORDS.test(latin(chunk))) keep.push(chunk); else flags &= ~4; } else keep.push(chunk);
    p += n;
  }
  if (x >= 0) keep[x]![8] = flags;
  const size = keep.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(12 + size);
  out.set(b.subarray(0, 12));
  new DataView(out.buffer).setUint32(4, size + 4, true);
  let at = 12;
  for (const c of keep) { out.set(c, at); at += c.length; }
  return out;
}

/**
 * Videos: the boxes that hold a place (and, for "all", every user note) are renamed `free` and zeroed where they
 * stand, so no other offset in the file moves.
 */
async function stripMovie(file: Blob, how: Strip, type: string): Promise<Blob | null> {
  const at = await findBox(blobReader(file), "moov");
  if (!at || at[1] > 64 * 1024 * 1024) return null;
  const b = new Uint8Array(await file.slice(at[0], at[0] + at[1]).arrayBuffer());
  const wipe = (s: number, e: number) => { b.set([0x66, 0x72, 0x65, 0x65], s - 4); b.fill(0, s, e); };
  const walk = (from: number, to: number) => {
    for (const [t, s, e] of [...boxes(b, from, to)]) {
      if (t === "udta" || t === "meta") { if (how === "all" || t === "meta") wipe(s, e); else for (const [u, us, ue] of [...boxes(b, s, e)]) if (["\u00a9xyz", "loci", "meta"].includes(u)) wipe(us, ue); }
      else if (t === "trak") walk(s, e);
      else if (how === "all" && (t === "mvhd" || t === "tkhd")) b.fill(0, s + 4, s + (b[s] === 1 ? 20 : 12));
    }
  };
  walk(8, b.length);
  return new Blob([file.slice(0, at[0]), b as BlobPart, file.slice(at[0] + at[1])], { type });
}
