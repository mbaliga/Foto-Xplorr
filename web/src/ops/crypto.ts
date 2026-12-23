/** CRC-32, streaming. */
const TABLE = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
export function crc32(b: Uint8Array, crc = 0): number {
  let c = ~crc;
  for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]!) & 255]! ^ (c >>> 8);
  return ~c >>> 0;
}

/** SHA-1, streaming. Only for WinZip's AES format, which is defined on it; WebCrypto can't take a file in pieces. */
export class Sha1 {
  private h = new Int32Array([0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476, 0xc3d2e1f0 | 0]);
  private block = new Uint8Array(64);
  private have = 0;
  private total = 0;
  private w = new Int32Array(80);
  update(b: Uint8Array): this {
    this.total += b.length;
    let p = 0;
    if (this.have) {
      const n = Math.min(64 - this.have, b.length);
      this.block.set(b.subarray(0, n), this.have);
      this.have += n; p = n;
      if (this.have < 64) return this;
      this.round(this.block, 0); this.have = 0;
    }
    for (; p + 64 <= b.length; p += 64) this.round(b, p);
    if (p < b.length) { this.block.set(b.subarray(p)); this.have = b.length - p; }
    return this;
  }
  digest(): Uint8Array {
    const bits = this.total * 8;
    const end = new Uint8Array((this.have < 56 ? 64 : 128) - this.have);
    end[0] = 0x80;
    const v = new DataView(end.buffer);
    v.setUint32(end.length - 8, Math.floor(bits / 2 ** 32)); v.setUint32(end.length - 4, bits >>> 0);
    this.update(end);
    const out = new Uint8Array(20), o = new DataView(out.buffer);
    this.h.forEach((x, i) => o.setInt32(i * 4, x));
    return out;
  }
  private round(b: Uint8Array, p: number): void {
    const w = this.w, h = this.h;
    for (let i = 0; i < 16; i++, p += 4) w[i] = (b[p]! << 24) | (b[p + 1]! << 16) | (b[p + 2]! << 8) | b[p + 3]!;
    for (let i = 16; i < 80; i++) { const x = w[i - 3]! ^ w[i - 8]! ^ w[i - 14]! ^ w[i - 16]!; w[i] = (x << 1) | (x >>> 31); }
    let a = h[0]!, c = h[1]!, d = h[2]!, e = h[3]!, f = h[4]!;
    for (let i = 0; i < 80; i++) {
      const k = i < 20 ? ((c & d) | (~c & e)) + 0x5a827999 : i < 40 ? (c ^ d ^ e) + 0x6ed9eba1 : i < 60 ? ((c & d) | (c & e) | (d & e)) + 0x8f1bbcdc : (c ^ d ^ e) + 0xca62c1d6;
      const t = (((a << 5) | (a >>> 27)) + f + w[i]! + k) | 0;
      f = e; e = d; d = (c << 30) | (c >>> 2); c = a; a = t;
    }
    h[0] = h[0]! + a; h[1] = h[1]! + c; h[2] = h[2]! + d; h[3] = h[3]! + e; h[4] = h[4]! + f;
  }
}

export class HmacSha1 {
  private inner = new Sha1();
  private pad = new Uint8Array(64);
  constructor(key: Uint8Array) {
    this.pad.set(key.length > 64 ? new Sha1().update(key).digest() : key);
    this.inner.update(this.pad.map((x) => x ^ 0x36));
  }
  update(b: Uint8Array): this { this.inner.update(b); return this; }
  digest(): Uint8Array { return new Sha1().update(this.pad.map((x) => x ^ 0x5c)).update(this.inner.digest()).digest(); }
}

/**
 * AES in counter mode the way WinZip counts: the block number is little-endian and starts at 1. WebCrypto's own
 * AES-CTR counts big-endian, so it cannot make these files; keys still come from WebCrypto's PBKDF2.
 */
const [SBOX, T0, T1, T2, T3] = (() => {
  const s = new Uint8Array(256), a = new Uint32Array(256), b = new Uint32Array(256), c = new Uint32Array(256), d = new Uint32Array(256);
  const x2 = (n: number) => ((n << 1) ^ (n & 0x80 ? 0x11b : 0)) & 255;
  let p = 1, q = 1;
  do {
    p = p ^ x2(p);
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 0x80) q ^= 0x09;
    s[p] = (q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4)) ^ 0x63) & 255;
  } while (p !== 1);
  s[0] = 0x63;
  for (let i = 0; i < 256; i++) {
    const v = s[i]!, t = ((x2(v) << 24) | (v << 16) | (v << 8) | (x2(v) ^ v)) >>> 0;
    a[i] = t; b[i] = (t >>> 8) | (t << 24); c[i] = (t >>> 16) | (t << 16); d[i] = (t >>> 24) | (t << 8);
  }
  return [s, a, b, c, d] as const;
})();

export class AesCtrLe {
  private k: Uint32Array;
  private rounds: number;
  private count = 1;
  private pad = new Uint8Array(16);
  private used = 16;
  constructor(key: Uint8Array) {
    const n = key.length / 4;
    this.rounds = n + 6;
    const k = (this.k = new Uint32Array(4 * (this.rounds + 1)));
    const v = new DataView(key.buffer, key.byteOffset, key.byteLength);
    for (let i = 0; i < n; i++) k[i] = v.getUint32(i * 4);
    const sub = (x: number) => ((SBOX[x >>> 24]! << 24) | (SBOX[(x >>> 16) & 255]! << 16) | (SBOX[(x >>> 8) & 255]! << 8) | SBOX[x & 255]!) >>> 0;
    for (let i = n, r = 1; i < k.length; i++) {
      let t = k[i - 1]!;
      if (i % n === 0) { t = sub(((t << 8) | (t >>> 24)) >>> 0) ^ (r << 24); r = ((r << 1) ^ (r & 0x80 ? 0x11b : 0)) & 255; } else if (n > 6 && i % n === 4) t = sub(t);
      k[i] = k[i - n]! ^ t;
    }
  }
  /** One block, for the tests to check against published vectors. */
  encryptBlock(b: Uint8Array): Uint8Array {
    const v = new DataView(b.buffer, b.byteOffset, 16), out = new Uint8Array(16);
    this.block(v.getUint32(0), v.getUint32(4), v.getUint32(8), v.getUint32(12), out);
    return out;
  }
  private block(a: number, b: number, c: number, d: number, out: Uint8Array): void {
    const k = this.k;
    a ^= k[0]!; b ^= k[1]!; c ^= k[2]!; d ^= k[3]!;
    let p = 4;
    for (let r = 1; r < this.rounds; r++, p += 4) {
      const e = T0[a >>> 24]! ^ T1[(b >>> 16) & 255]! ^ T2[(c >>> 8) & 255]! ^ T3[d & 255]! ^ k[p]!;
      const f = T0[b >>> 24]! ^ T1[(c >>> 16) & 255]! ^ T2[(d >>> 8) & 255]! ^ T3[a & 255]! ^ k[p + 1]!;
      const g = T0[c >>> 24]! ^ T1[(d >>> 16) & 255]! ^ T2[(a >>> 8) & 255]! ^ T3[b & 255]! ^ k[p + 2]!;
      d = T0[d >>> 24]! ^ T1[(a >>> 16) & 255]! ^ T2[(b >>> 8) & 255]! ^ T3[c & 255]! ^ k[p + 3]!;
      a = e; b = f; c = g;
    }
    const last = (w: number, x: number, y: number, z: number, i: number) => {
      const key = k[p + i]!, o = i * 4;
      out[o] = SBOX[w >>> 24]! ^ (key >>> 24); out[o + 1] = SBOX[(x >>> 16) & 255]! ^ ((key >>> 16) & 255);
      out[o + 2] = SBOX[(y >>> 8) & 255]! ^ ((key >>> 8) & 255); out[o + 3] = SBOX[z & 255]! ^ (key & 255);
    };
    last(a, b, c, d, 0); last(b, c, d, a, 1); last(c, d, a, b, 2); last(d, a, b, c, 3);
  }
  /** Encrypts (or decrypts) in place; call again with the next piece. */
  apply(b: Uint8Array): Uint8Array {
    for (let i = 0; i < b.length; i++) {
      if (this.used === 16) {
        const n = this.count, lo = n >>> 0, hi = Math.floor(n / 2 ** 32);
        const swap = (x: number) => (((x & 255) << 24) | ((x & 0xff00) << 8) | ((x >>> 8) & 0xff00) | (x >>> 24)) >>> 0;
        this.block(swap(lo), swap(hi), 0, 0, this.pad);
        this.count++; this.used = 0;
      }
      b[i]! ^= this.pad[this.used++]!;
    }
    return b;
  }
}

/** PBKDF2 with SHA-1 and 1000 rounds, as the format says: encryption key, authentication key, two check bytes. */
export async function winzipKeys(password: string, salt: Uint8Array): Promise<{ aes: Uint8Array; mac: Uint8Array; check: Uint8Array }> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-1", salt: salt as BufferSource, iterations: 1000 }, base, (32 + 32 + 2) * 8));
  return { aes: bits.slice(0, 32), mac: bits.slice(32, 64), check: bits.slice(64) };
}
