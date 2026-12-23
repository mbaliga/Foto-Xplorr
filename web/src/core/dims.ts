/** Size, animation and a few flags from the first bytes of a picture, without decoding it. */
export interface Head { w: number; h: number; animated?: boolean; /** EXIF rotation already applied by the container's own size (HEIC, AVIF). */ upright?: boolean }

const u16 = (b: Uint8Array, p: number) => (b[p]! << 8) | b[p + 1]!;
const u32 = (b: Uint8Array, p: number) => ((b[p]! << 24) | (b[p + 1]! << 16) | (b[p + 2]! << 8) | b[p + 3]!) >>> 0;
const l16 = (b: Uint8Array, p: number) => b[p]! | (b[p + 1]! << 8);
const l24 = (b: Uint8Array, p: number) => l16(b, p) | (b[p + 2]! << 16);
const l32 = (b: Uint8Array, p: number) => (l24(b, p) | (b[p + 3]! << 24)) >>> 0;
const str = (b: Uint8Array, p: number, n: number) => String.fromCharCode(...b.subarray(p, p + n));

export function readHead(b: Uint8Array): Head | null {
  if (b.length < 16) return null;
  if (b[0] === 0xff && b[1] === 0xd8) return jpeg(b);
  if (u32(b, 0) === 0x89504e47) return png(b);
  const four = str(b, 0, 4);
  if (four === "GIF8") return gif(b);
  if (four === "RIFF" && str(b, 8, 4) === "WEBP") return webp(b);
  if (str(b, 0, 2) === "BM") return { w: Math.abs(l32(b, 18) | 0), h: Math.abs(l32(b, 22) | 0) };
  if (str(b, 4, 4) === "ftyp") return isobmff(b);
  if (l32(b, 0) === 0x00010000) return { w: b[6] || 256, h: b[7] || 256 };
  return null;
}

function jpeg(b: Uint8Array): Head | null {
  let p = 2;
  while (p + 9 < b.length) {
    if (b[p] !== 0xff) { p++; continue; }
    const m = b[p + 1]!;
    if (m === 0xff) { p++; continue; }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: u16(b, p + 7), h: u16(b, p + 5) };
    if (m === 0xd9 || m === 0xda) return null;
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; }
    p += 2 + u16(b, p + 2);
  }
  return null;
}

function png(b: Uint8Array): Head {
  const out: Head = { w: u32(b, 16), h: u32(b, 20) };
  for (let p = 8; p + 8 < b.length; ) {
    const type = str(b, p + 4, 4);
    if (type === "acTL") { out.animated = true; break; }
    if (type === "IDAT") break;
    p += 12 + u32(b, p);
  }
  return out;
}

function gif(b: Uint8Array): Head {
  const out: Head = { w: l16(b, 6), h: l16(b, 8) };
  let p = 13 + (b[10]! & 0x80 ? 3 * (2 << (b[10]! & 7)) : 0);
  const skip = () => { while (p < b.length && b[p]) p += b[p]! + 1; p++; };
  for (let frames = 0; p < b.length; ) {
    if (b[p] === 0x21) {
      if (str(b, p + 3, 11) === "NETSCAPE2.0") { out.animated = true; break; }
      p += 2; skip();
    } else if (b[p] === 0x2c) {
      if (++frames > 1) { out.animated = true; break; }
      p += 10 + (b[p + 9]! & 0x80 ? 3 * (2 << (b[p + 9]! & 7)) : 0) + 1;
      skip();
    } else break;
  }
  return out;
}

function webp(b: Uint8Array): Head | null {
  const type = str(b, 12, 4);
  if (type === "VP8X") return { w: l24(b, 24) + 1, h: l24(b, 27) + 1, animated: !!(b[20]! & 2) };
  if (type === "VP8L") { const n = l32(b, 21); return { w: (n & 0x3fff) + 1, h: ((n >>> 14) & 0x3fff) + 1 }; }
  if (type === "VP8 ") return { w: l16(b, 26) & 0x3fff, h: l16(b, 28) & 0x3fff };
  return null;
}

/** HEIC and AVIF: the largest `ispe` is the whole picture; `irot` turns it. */
function isobmff(b: Uint8Array): Head | null {
  const brand = str(b, 8, 4);
  if (!/^(avif|avis|heic|heix|heim|heis|hevc|hevx|mif1|msf1)$/.test(brand)) return null;
  let w = 0, h = 0, turn = 0;
  for (let p = 4; p + 16 < b.length; p++) {
    if (b[p] !== 0x69) continue; // "i"
    const t = str(b, p, 4);
    if (t === "ispe") { const a = u32(b, p + 8), c = u32(b, p + 12); if (a * c > w * h && a < 1e5 && c < 1e5) { w = a; h = c; } }
    else if (t === "irot") turn = b[p + 4]! & 3;
  }
  if (!w) return null;
  return { w: turn & 1 ? h : w, h: turn & 1 ? w : h, animated: brand === "avis" || brand === "msf1" || brand === "hevc", upright: true };
}

/** What EXIF orientation 5 to 8 does to a size. */
export function upright(w: number, h: number, orientation: number): [number, number] {
  return orientation >= 5 && orientation <= 8 ? [h, w] : [w, h];
}
