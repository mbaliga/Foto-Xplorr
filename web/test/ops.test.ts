import { createHash, createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import exifr from "exifr";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { findExif, forCopy, plainFacts, putFacts, tiffLength } from "../src/ops/facts";
import { orientationOf, strip, stripJpeg } from "../src/ops/strip";
import { AesCtrLe, crc32, HmacSha1, Sha1, winzipKeys } from "../src/ops/crypto";
import { makePdf } from "../src/ops/pdf";
import { planNames } from "../src/ops/rename";
import { makeZip, uniqueNames } from "../src/ops/zip";
import { blobReader, readMovie } from "../src/core/mp4";
import { readHead } from "../src/core/dims";
import { join8, picture, sample } from "./util";

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const noise = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 2654435761) >>> 24);
const blob = (b: Uint8Array, type = "") => new Blob([b as BlobPart], { type });
const load = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

describe("the arithmetic under the password", () => {
  it("CRC-32", () => { expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926); expect(crc32(noise(1000).subarray(400), crc32(noise(1000).subarray(0, 400)))).toBe(crc32(noise(1000))); });
  it.each([0, 1, 55, 56, 63, 64, 65, 119, 5000])("SHA-1 and HMAC of %i bytes, in pieces", (n) => {
    const b = noise(n), s = new Sha1(), h = new HmacSha1(noise(32));
    for (let p = 0; p < n; p += 37) { s.update(b.subarray(p, p + 37)); h.update(b.subarray(p, p + 37)); }
    expect(hex(s.digest())).toBe(createHash("sha1").update(b).digest("hex"));
    expect(hex(h.digest())).toBe(createHmac("sha1", noise(32)).update(b).digest("hex"));
  });
  it("AES against FIPS-197", () => {
    const plain = Buffer.from("00112233445566778899aabbccddeeff", "hex");
    const key = (n: number) => Uint8Array.from({ length: n }, (_, i) => i);
    expect(hex(new AesCtrLe(key(16)).encryptBlock(plain))).toBe("69c4e0d86a7b0430d8cdb78070b4c55a");
    expect(hex(new AesCtrLe(key(32)).encryptBlock(plain))).toBe("8ea2b7ca516745bfeafc49904b496089");
  });
  it("counts little-endian from 1 and gives back what went in, in any pieces", () => {
    const k = noise(32), b = noise(5000), one = new AesCtrLe(k).apply(b.slice());
    const first = new Uint8Array(16); first[0] = 1;
    const pad = new AesCtrLe(k).encryptBlock(first);
    expect(hex(one.subarray(0, 16))).toBe(hex(b.subarray(0, 16).map((x, i) => x ^ pad[i]!)));
    const two = new AesCtrLe(k), cut = b.slice();
    two.apply(cut.subarray(0, 7)); two.apply(cut.subarray(7, 4099)); two.apply(cut.subarray(4099));
    expect(hex(cut)).toBe(hex(one));
    expect(hex(new AesCtrLe(k).apply(one))).toBe(hex(b));
  });
  it("derives keys the way WinZip does", async () => { const k = await winzipKeys("password", noise(16)); expect([k.aes.length, k.mac.length, k.check.length]).toEqual([32, 32, 2]); });
});

const PY = "import sys,zipfile,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps([[i.filename,i.file_size,i.date_time[0],z.read(i)[:4].hex()] for i in z.infolist()]))";
const python = (args: string[]) => execFileSync("python3", ["-I", "-c", ...args], { encoding: "utf8" });

const hasPillow = () => { try { python(["import PIL"]); return true; } catch { return false; } };

describe("zip", () => {
  const files = [{ name: "sunset.jpg", blob: blob(picture("Goa/sunset.jpg")), modified: +new Date(2026, 10, 29, 9, 12) }, { name: "sunset.jpg", blob: blob(picture("night.jpg")) }, { name: "Été/नदी.jpg", blob: blob(picture("wood.jpg")) }];
  const dir = mkdtempSync(join(tmpdir(), "fotoz-"));
  const save = async (n: string, b: Blob) => { const p = join(dir, n); writeFileSync(p, await load(b)); return p; };
  it.each([false, true])("opens in Python, with 64-bit records: %s", async (force64) => {
    const got = JSON.parse(python([PY, await save(`plain-${force64}.zip`, await makeZip(files, { force64 }))])) as [string, number, number, string][];
    expect(got.map((g) => g[0])).toEqual(["sunset.jpg", "sunset (2).jpg", "Été/नदी.jpg"]);
    expect(got.map((g) => g[1])).toEqual(files.map((f) => f.blob.size));
    expect(got[0]![2]).toBe(2026);
    expect(got.every((g) => g[3]!.startsWith("ffd8ff"))).toBe(true);
  });
  it("can be stopped", async () => { const c = new AbortController(); c.abort(); await expect(makeZip(files, { signal: c.signal })).rejects.toThrow(); });
  it("with a password, holds nothing readable and says AES-256, AE-2", async () => {
    const z = await load(await makeZip(files, { password: "मेरा pass" }));
    expect(Buffer.from(z).includes(Buffer.from(picture("wood.jpg").subarray(200, 260)))).toBe(false);
    const extra = Buffer.from(z).indexOf(Buffer.from([1, 0x99, 7, 0, 2, 0, 0x41, 0x45, 3, 0, 0]));
    expect(extra).toBeGreaterThan(0);
    expect(new DataView(z.buffer).getUint32(14, true)).toBe(0); // AE-2 leaves the checksum out
  });
  // 7-Zip is the independent check. GitHub's Ubuntu runners have it; there this test must run, not be skipped.
  const seven = ["7z", "7zz", "7za"].find((c) => { try { execFileSync(c, ["i"], { stdio: "ignore" }); return true; } catch { return false; } });
  it.runIf(!!seven || !!process.env.CI)("7-Zip opens the password one, and only with the password", async () => {
    const p = await save("locked.zip", await makeZip(files, { password: "S3cret & long" }));
    const out = mkdtempSync(join(tmpdir(), "fotoz-out-"));
    execFileSync(seven!, ["x", `-o${out}`, "-pS3cret & long", "-y", p]);
    expect(readFileSync(join(out, "sunset.jpg")).equals(Buffer.from(picture("Goa/sunset.jpg")))).toBe(true);
    expect(readFileSync(join(out, "Été/नदी.jpg")).equals(Buffer.from(picture("wood.jpg")))).toBe(true);
    expect(() => execFileSync(seven!, ["t", "-pwrong", p], { stdio: "ignore" })).toThrow();
    expect(execFileSync(seven!, ["l", "-slt", p], { encoding: "utf8" })).toContain("AES-256");
    const big = await save("locked64.zip", await makeZip(files, { password: "x", force64: true }));
    execFileSync(seven!, ["t", "-px", big]);
  });
  it("never gives two files one name", () => expect(uniqueNames(["a.jpg", "A.jpg", "a.jpg", "a (2).jpg"], ["b.jpg", "a.jpg"])).toEqual(["a (2).jpg", "A (3).jpg", "a (4).jpg", "a (2) (2).jpg"]));
});

describe("pdf", () => {
  const jpegs = ["Goa/sunset.jpg", "daisy.jpg"].map((p) => { const b = picture(p), h = readHead(b)!; return { jpeg: b, w: h.w, h: h.h }; });
  it("is a real PDF with a page per photo", async () => {
    const doc = await PDFDocument.load(await load(makePdf(jpegs, { paper: "a4", margin: 24, title: "Goa · नदी" })));
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getTitle()).toBe("Goa · नदी");
    const [a, b] = doc.getPages().map((p) => p.getSize());
    expect(a!.width).toBeGreaterThan(a!.height);
    expect(b!.width).toBeLessThan(b!.height);
  });
  it("can take the photo's own shape", async () => {
    const doc = await PDFDocument.load(await load(makePdf(jpegs, { paper: "photo" })));
    const s = doc.getPage(0).getSize();
    expect(s.width / s.height).toBeCloseTo(jpegs[0]!.w / jpegs[0]!.h, 2);
  });
});

describe("taking information out", () => {
  const goa = picture("Goa/sunset.jpg");
  const data = (b: Uint8Array) => { // from the scan on, which is the picture itself
    let p = 2; while (b[p + 1] !== 0xda) p += 2 + ((b[p + 2]! << 8) | b[p + 3]!); return hex(b.subarray(p)); };
  const read = (b: Uint8Array) => exifr.parse(Buffer.from(b), { gps: true, tiff: true, exif: true, xmp: true }) as Promise<Record<string, unknown> | undefined>;
  it("the test picture does have a place", async () => expect((await read(goa))!.latitude).toBeCloseTo(15.3, 1));
  it("place only: the rest stays, the picture is byte for byte the same", async () => {
    const out = join8(stripJpeg(goa, "place")), t = (await read(out))!;
    expect(t.latitude).toBeUndefined();
    expect(t.GPSLatitude).toBeUndefined();
    expect(t.Model).toBe("Panorma Seven");
    expect(t.LensModel).toBe("35mm F1.8");
    expect(t.DateTimeOriginal).toBeDefined();
    expect(data(out)).toBe(data(goa));
    // The numbers are gone from the file, not just unlinked: 15.303 is kept as 15, 18, 10.80.
    const three = findExif(goa)![0] === 0x49 ? Uint8Array.from([15, 0, 0, 0, 1, 0, 0, 0, 18, 0, 0, 0, 1]) : Uint8Array.from([0, 0, 0, 15, 0, 0, 0, 1, 0, 0, 0, 18, 0, 0, 0, 1]);
    expect(Buffer.from(goa).includes(three)).toBe(true);
    expect(Buffer.from(out).includes(three)).toBe(false);
  });
  it("everything: only how the picture is turned is left", async () => {
    const pines = picture("Hills/pines.jpg"), out = join8(stripJpeg(pines, "all")), t = await read(out);
    expect(Object.keys(t!)).toEqual(["Orientation"]);
    expect(data(out)).toBe(data(pines));
    expect(out.length).toBeLessThan(pines.length);
    expect(await read(join8(stripJpeg(goa, "all")))).toBeUndefined();
  });
  it("everything: a video tucked behind the picture goes too", () => {
    const motion = new Uint8Array(goa.length + 500).fill(7);
    motion.set(goa);
    const out = join8(stripJpeg(motion, "all"));
    expect([out.at(-2), out.at(-1)]).toEqual([0xff, 0xd9]);
    expect(join8(stripJpeg(motion, "place")).length).toBeGreaterThan(out.length + 499);
  });
  it("drops an XMP note that names a place, keeps one that doesn't", () => {
    const seg = (s: string) => { const b = new TextEncoder().encode("http://ns.adobe.com/xap/1.0/\0" + s); return Uint8Array.from([0xff, 0xe1, (b.length + 2) >> 8, (b.length + 2) & 255, ...b]); };
    const make = (s: string) => join8([goa.subarray(0, 2), seg(s), goa.subarray(2)]);
    const has = (b: Uint8Array, s: string) => Buffer.from(b).includes(s);
    expect(has(join8(stripJpeg(make('<x photoshop:City="Panaji"/>'), "place")), "Panaji")).toBe(false);
    expect(has(join8(stripJpeg(make('<x xmp:Rating="5"/>'), "place")), 'Rating="5"')).toBe(true);
    expect(has(join8(stripJpeg(make('<x xmp:Rating="5"/>'), "all")), "Rating")).toBe(false);
  });
  it("PNG, WebP and GIF stay valid", async () => {
    for (const f of ["png-rgba8.png", "webp-lossy.webp", "gif-animated.gif", "apng-2frames.png"]) {
      const b = sample(f), out = await load((await strip(blob(b), "all"))!);
      expect(readHead(out)).toEqual(readHead(b));
    }
    const png = sample("png-rgb8.png"), text = new TextEncoder().encode("Comment\0taken at home");
    const chunk = new Uint8Array(12 + text.length); new DataView(chunk.buffer).setUint32(0, text.length); chunk.set(new TextEncoder().encode("tEXt"), 4); chunk.set(text, 8);
    const noted = join8([png.subarray(0, 33), chunk, png.subarray(33)]);
    expect(hex(await load((await strip(blob(noted), "all"))!))).toBe(hex(png));
  });
  it("videos lose their place without moving a byte of the film", async () => {
    const mp4 = picture("Goa/waves.mp4"), out = await load((await strip(blob(mp4, "video/mp4"), "place"))!);
    expect(out.length).toBe(mp4.length);
    const m = await readMovie(blobReader(blob(out)));
    expect(m.gps).toBeUndefined();
    expect(m.duration).toBeCloseTo(4, 1);
    expect(m.taken).toBe(Date.UTC(2026, 10, 29, 9, 12));
    const all = await readMovie(blobReader((await strip(blob(mp4), "all"))!));
    expect(all.taken).toBeUndefined();
    expect(all.w).toBe(640);
  });
  it("says so when it can't", async () => expect(await strip(blob(sample("stub-heic.heic")), "all")).toBeNull());
});

describe("an edited or converted copy keeps the camera's facts", () => {
  const pines = picture("Hills/pines.jpg");
  const read = (b: Uint8Array) => exifr.parse(Buffer.from(b), { gps: true, tiff: true, exif: true }) as Promise<Record<string, unknown> | undefined>;
  const PIL = "import sys,json;from PIL import Image;i=Image.open(sys.argv[1]);i.load();e=i.getexif();x=e.get_ifd(0x8769);print(json.dumps([list(i.size),e.get(0x0112),str(e.get(0x0110)),str(x.get(0x9003)),len(e.get_ifd(0x8825))]))";
  const pil = async (b: Blob, ext: string) => { const p = join(tmpdir(), `fotoz-facts.${ext}`); writeFileSync(p, await load(b)); return JSON.parse(python([PIL, p])) as [number[], number, string, string, number]; };
  it("upright, dated, with its place or without", async () => {
    const bare = blob(join8(stripJpeg(picture("daisy.jpg"), "all")), "image/jpeg");
    const kept = await load(await putFacts(bare, forCopy(findExif(pines)!, true)!)), t = (await read(kept))!;
    expect(t.Make).toBeDefined();
    expect(t.latitude).toBeDefined();
    expect(orientationOf(kept.subarray(12))).toBe(1);
    expect((await read(await load(await putFacts(bare, forCopy(findExif(pines)!, false)!))))!.latitude).toBeUndefined();
    expect(readHead(kept)).toEqual(readHead(picture("daisy.jpg")));
  });
  it.runIf(hasPillow())("Pillow reads them from JPEG, PNG and WebP", async () => {
    const tiff = forCopy(findExif(pines)!, true)!;
    for (const [f, type] of [["jpeg-baseline.jpg", "image/jpeg"], ["png-rgba8.png", "image/png"], ["webp-lossy.webp", "image/webp"], ["webp-lossless.webp", "image/webp"]] as const) {
      const [size, turn, , when, gps] = await pil(await putFacts(blob(sample(f), type), tiff), f.split(".").pop()!);
      expect([f, size, turn, when, gps]).toEqual([f, [readHead(sample(f))!.w, readHead(sample(f))!.h], 1, "2026:10:03 09:38:02", 4]);
    }
  });
  it("finds the block in a HEIC by its marks, and nothing more than the block", () => {
    const tiff = findExif(pines)!;
    const heic = join8([new TextEncoder().encode("\0\0\0\x18ftypheic"), new Uint8Array(400).fill(0x45), new TextEncoder().encode("Exif\0\0"), tiff, noise(3000)]);
    expect(hex(findExif(heic)!)).toBe(hex(tiff));
    expect(tiffLength(tiff)).toBe(tiff.length);
    expect(findExif(noise(4000))).toBeNull();
  });
  it("writes a plain date and camera when there is nothing to copy", async () => {
    const at = +new Date(2025, 2, 15, 6, 30, 1);
    const t = (await read(await load(await putFacts(blob(sample("jpeg-baseline.jpg"), "image/jpeg"), plainFacts({ taken: at, camera: "Kestrel X-20" })!))))!;
    expect(t.Model).toBe("Kestrel X-20");
    expect(+(t.DateTimeOriginal as Date)).toBe(at);
    expect(plainFacts({})).toBeNull();
  });
});

describe("rename", () => {
  const at = +new Date(2026, 7, 3, 9, 5, 7);
  const s = (name: string) => ({ name, taken: at, camera: "Aster P9", folder: "Trips/Goa" });
  it("fills in the tokens the app knows", () => {
    expect(planNames([s("IMG_1.JPG"), s("IMG_2.heic")], { pattern: "{yyyy}-{MM}-{dd} {HH}.{mm}.{ss} {folder}_{counter:3}", startAt: 1 })).toEqual(["2026-08-03 09.05.07 Goa_001.JPG", "2026-08-03 09.05.07 Goa_002.heic"]);
    expect(planNames([s("a.jpg")], { pattern: "{orig}-{typo}", startAt: 1 })).toEqual(["a-{typo}.jpg"]);
  });
  it("finds and replaces, and changes case", () => expect(planNames([s("IMG_1.JPG")], { pattern: "", startAt: 1, find: "IMG_", replace: "Goa ", letters: "lower" })).toEqual(["goa 1.JPG"]));
  it("never lands on a name in use", () => expect(planNames([s("a.jpg"), s("b.jpg")], { pattern: "Goa", startAt: 1 }, ["goa.jpg"])).toEqual(["Goa (2).jpg", "Goa (3).jpg"]));
  it("makes safe names", () => expect(planNames([s("a.jpg"), s("b.jpg")], { pattern: "../x:{counter}", startAt: 0 })).toEqual(["_x_0.jpg", "_x_1.jpg"]));
  it("never makes an empty one", () => expect(planNames([s("a.jpg")], { pattern: "...", startAt: 0 })).toEqual(["a.jpg"]));
});
