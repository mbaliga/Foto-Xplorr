/** Packs the two Hyle Grotesk weights the app ships (../app/src/main/res/font) as WOFF, about half the size. */
import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
for (const weight of ["regular", "medium"]) {
  const ttf = readFileSync(join(root, `../app/src/main/res/font/hyle_grotesk_${weight}.ttf`));
  const n = ttf.readUInt16BE(4);
  const tables = Array.from({ length: n }, (_, i) => {
    const p = 12 + i * 16, at = ttf.readUInt32BE(p + 8), size = ttf.readUInt32BE(p + 12), raw = ttf.subarray(at, at + size), small = deflateSync(raw, { level: 9 });
    return { tag: ttf.subarray(p, p + 4), sum: ttf.readUInt32BE(p + 4), size, data: small.length < size ? small : raw };
  });
  const head = Buffer.alloc(44 + n * 20);
  let at = head.length, whole = 12 + n * 16;
  tables.forEach((t, i) => {
    const p = 44 + i * 20;
    t.tag.copy(head, p); head.writeUInt32BE(at, p + 4); head.writeUInt32BE(t.data.length, p + 8); head.writeUInt32BE(t.size, p + 12); head.writeUInt32BE(t.sum, p + 16);
    at += (t.data.length + 3) & ~3; whole += (t.size + 3) & ~3;
  });
  head.write("wOFF", 0, "latin1"); ttf.copy(head, 4, 0, 4); head.writeUInt32BE(at, 8); head.writeUInt16BE(n, 12); head.writeUInt32BE(whole, 16); head.writeUInt16BE(1, 20);
  const out = Buffer.concat([head, ...tables.map((t) => Buffer.concat([t.data, Buffer.alloc((4 - (t.data.length & 3)) & 3)]))]);
  writeFileSync(join(root, `src/fonts/hyle-grotesk-${weight}.woff`), out);
  console.log(weight, ttf.length, "->", out.length);
}
