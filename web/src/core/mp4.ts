/** The few facts an MP4 or MOV header holds: length, size, when, where. Walks the boxes; reads only the `moov` one. */
export interface MovieHead { duration?: number; w?: number; h?: number; taken?: number; gps?: [number, number]; camera?: string }
export interface Reader { size: number; read(at: number, n: number): Promise<Uint8Array> }
export const blobReader = (b: Blob): Reader => ({ size: b.size, read: async (at, n) => new Uint8Array(await b.slice(at, at + n).arrayBuffer()) });

const u32 = (b: Uint8Array, p: number) => ((b[p]! << 24) | (b[p + 1]! << 16) | (b[p + 2]! << 8) | b[p + 3]!) >>> 0;
const u64 = (b: Uint8Array, p: number) => u32(b, p) * 2 ** 32 + u32(b, p + 4);
const four = (b: Uint8Array, p: number) => String.fromCharCode(b[p]!, b[p + 1]!, b[p + 2]!, b[p + 3]!);
const EPOCH_1904 = 2082844800;

/** Where a top-level box sits: offset of its first byte and its whole length. */
export async function findBox(r: Reader, type: string): Promise<[number, number] | null> {
  for (let at = 0, guard = 0; at + 8 <= r.size && guard < 200; guard++) {
    const h = await r.read(at, 16);
    if (h.length < 8) return null;
    let n = u32(h, 0);
    if (n === 1 && h.length >= 16) n = u64(h, 8);
    else if (n === 0) n = r.size - at;
    if (four(h, 4) === type) return [at, n];
    if (n < 8) return null;
    at += n;
  }
  return null;
}

/** Every box inside [from, to) of a buffer, as (type, start of its content, end). */
export function* boxes(b: Uint8Array, from: number, to: number): Generator<[string, number, number]> {
  for (let p = from; p + 8 <= to; ) {
    const n = u32(b, p);
    if (n < 8 || p + n > to) return;
    yield [four(b, p + 4), p + 8, p + n];
    p += n;
  }
}

export function iso6709(s: string): [number, number] | undefined {
  const m = /^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)/.exec(s);
  if (!m) return undefined;
  const at: [number, number] = [+m[1]!, +m[2]!];
  return Math.abs(at[0]) <= 90 && Math.abs(at[1]) <= 180 ? at : undefined;
}

export function parseMoov(b: Uint8Array): MovieHead {
  const out: MovieHead = {};
  const text = (a: number, z: number) => new TextDecoder().decode(b.subarray(a, z)).replace(/\0+$/, "");
  const start = u32(b, 0) === 1 ? 16 : 8;
  let keys: string[] = [];
  const meta = (a: number, z: number) => {
    // QuickTime's `meta` has no version field, ISO's has four bytes of it.
    const from = four(b, a + 4) === "hdlr" ? a : a + 4;
    for (const [t, s, e] of boxes(b, from, z)) {
      if (t === "keys") { keys = []; for (const [, ks, ke] of boxes(b, s + 8, e)) keys.push(text(ks, ke)); }
      else if (t === "ilst") for (const [, is, ie] of boxes(b, s, e)) {
        const key = keys[u32(b, is - 4) - 1];
        for (const [d, ds, de] of boxes(b, is, ie)) if (d === "data") {
          if (key === "com.apple.quicktime.location.ISO6709") out.gps ??= iso6709(text(ds + 8, de));
          if (key === "com.apple.quicktime.model") out.camera ??= text(ds + 8, de);
          if (key === "com.apple.quicktime.creationdate") { const t = Date.parse(text(ds + 8, de).replace(/([+-]\d\d)(\d\d)$/, "$1:$2")); if (t) out.taken = t; }
        }
      }
    }
  };
  for (const [t, s, e] of boxes(b, start, b.length)) {
    if (t === "mvhd") {
      const v1 = b[s] === 1;
      const made = v1 ? u64(b, s + 4) : u32(b, s + 4);
      const scale = u32(b, s + (v1 ? 20 : 12)), dur = v1 ? u64(b, s + 24) : u32(b, s + 16);
      if (scale && dur) out.duration = dur / scale;
      if (made > EPOCH_1904) out.taken ??= (made - EPOCH_1904) * 1000;
    } else if (t === "trak") {
      for (const [tt, ts] of boxes(b, s, e)) if (tt === "tkhd") {
        const m = ts + (b[ts] === 1 ? 52 : 40);
        const w = u32(b, m + 36) / 65536, h = u32(b, m + 40) / 65536;
        const turned = u32(b, m) === 0 && u32(b, m + 16) === 0;
        if (w && h && !out.w) { out.w = Math.round(turned ? h : w); out.h = Math.round(turned ? w : h); }
      }
    } else if (t === "udta") {
      for (const [ut, us, ue] of boxes(b, s, e)) {
        if (ut === "\u00a9xyz") out.gps ??= iso6709(text(us + 4, ue));
        if (ut === "loci") { // 3GPP: a name, a role, then longitude and latitude in 16.16
          const p = b.indexOf(0, us + 6) + 2, fix = (q: number) => (u32(b, q) | 0) / 65536;
          if (p > 1 && p + 8 <= ue && Math.abs(fix(p + 4)) <= 90) out.gps ??= [fix(p + 4), fix(p)];
        }
        if (ut === "meta") meta(us, ue);
      }
    } else if (t === "meta") meta(s, e);
  }
  return out;
}

export async function readMovie(r: Reader): Promise<MovieHead> {
  const at = await findBox(r, "moov");
  if (!at || at[1] > 64 * 1024 * 1024) return {};
  try { return parseMoov(await r.read(at[0], at[1])); } catch { return {}; }
}
