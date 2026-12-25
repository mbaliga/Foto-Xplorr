import { describe, expect, it } from "vitest";
import { dateInName, dayLabel, exifDate, wallClock } from "../src/core/dates";
import { readHead, upright } from "../src/core/dims";
import { kindOf, sniffKind } from "../src/core/kinds";
import { blobReader, iso6709, readMovie } from "../src/core/mp4";
import { stack, withPartners } from "../src/core/pairs";
import { largestJpeg } from "../src/core/rawpreview";
import { label, matcher, parse } from "../src/core/search";
import { inAlbum, isPanorama, isScreenshot, markKey, places, takenOf, type Marks } from "../src/core/albums";
import { bytes, item, picture, sample } from "./util";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./util";

describe("what a file is", () => {
  it("goes by name, then by the system's word for it", () => {
    expect(kindOf("a.JPG")).toBe("photo");
    expect(kindOf("a.cr3")).toBe("raw");
    expect(kindOf("a.MOV")).toBe("video");
    expect(kindOf("notes.txt")).toBeNull();
    expect(kindOf("image", "image/jpeg")).toBe("photo");
    expect(kindOf("._a.jpg")).toBeNull();
  });
  it("knows a nameless file by its first bytes", () => {
    expect(sniffKind(picture("Goa/sunset.jpg"))).toBe("photo");
    expect(sniffKind(picture("Goa/waves.mp4"))).toBe("video");
    expect(sniffKind(bytes("test/fixtures/photo.heic"))).toBe("photo");
    expect(sniffKind(new Uint8Array(32))).toBeNull();
  });
});

describe("size from the first bytes", () => {
  const manifest = readFileSync(join(root, "../testdata/formats/manifest.txt"), "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split(/\s+/));
  const known = manifest.filter(([f, , , w]) => /\.(jpe?g|png|gif|webp|bmp)$/.test(f!) && !f!.startsWith("stub") && +w! > 0);
  it("covers the shared format samples", () => expect(known.length).toBeGreaterThan(12));
  it.each(known.map((r) => [r[0]!, +r[3]!, +r[4]!]))("%s", (f, w, h) => {
    const head = readHead(sample(f as string))!;
    const [W, H] = f === "jpeg-exif-rot6.jpg" ? upright(head.w, head.h, 6) : [head.w, head.h];
    expect([W, H]).toEqual([w, h]);
  });
  it("sees which ones move", () => {
    expect(readHead(sample("gif-animated.gif"))!.animated).toBe(true);
    expect(readHead(sample("gif-static.gif"))!.animated).toBeUndefined();
    expect(readHead(sample("apng-2frames.png"))!.animated).toBe(true);
    expect(readHead(sample("png-rgb8.png"))!.animated).toBeUndefined();
  });
  it("reads HEIC", () => expect(readHead(bytes("test/fixtures/photo.heic"))!.w).toBeGreaterThan(0));
});

describe("dates", () => {
  it("in file names", () => {
    expect(dateInName("IMG_20240831_170509.jpg")).toBe(+new Date(2024, 7, 31, 17, 5, 9));
    expect(dateInName("Screenshot from 2024-08-31 17-05-09.png")).toBe(+new Date(2024, 7, 31, 17, 5, 9));
    expect(dateInName("IMG-20240831-WA0003.jpg")).toBe(+new Date(2024, 7, 31, 12));
    expect(dateInName("20241399.jpg")).toBeUndefined();
    expect(dateInName("12345678901.jpg")).toBeUndefined();
  });
  it("as EXIF writes them", () => {
    expect(exifDate("2026:11:14 09:30:12")).toBe(+new Date(2026, 10, 14, 9, 30, 12));
    expect(exifDate("0000:00:00 00:00:00")).toBeUndefined();
    expect(wallClock(2026, 2, 30)).toBeUndefined();
  });
  it("today and yesterday", () => {
    const now = +new Date(2026, 11, 23, 0, 30);
    expect(dayLabel(+new Date(2026, 11, 23, 0, 10), now)).toBe("Today");
    expect(dayLabel(+new Date(2026, 11, 22, 23, 50), now)).toBe("Yesterday");
  });
});

describe("videos", () => {
  it("reads length, size, time and place from the header", async () => {
    const m = await readMovie(blobReader(new Blob([picture("Goa/waves.mp4") as BlobPart])));
    expect(m.duration).toBeCloseTo(4, 1);
    expect([m.w, m.h]).toEqual([640, 720]);
    expect(m.taken).toBe(Date.UTC(2026, 10, 29, 9, 12));
    expect(m.gps![0]).toBeCloseTo(15.299);
  });
  it("coordinates in the ISO form", () => {
    expect(iso6709("+37.7858-122.4064+000.000/")).toEqual([37.7858, -122.4064]);
    expect(iso6709("junk")).toBeUndefined();
  });
  it("doesn't trip on something else", async () => expect(await readMovie(blobReader(new Blob(["not a film at all, really"])))).toEqual({}));
});

describe("RAW files", () => {
  it("finds the largest picture inside", () => {
    const b = bytes("test/fixtures/shot.dng"), at = largestJpeg(b)!;
    expect([b[at[0]], b[at[0] + 1]]).toEqual([0xff, 0xd8]);
    expect([b[at[0] + at[1] - 2], b[at[0] + at[1] - 1]]).toEqual([0xff, 0xd9]);
    expect(readHead(b.subarray(at[0]))!.w).toBeGreaterThan(8);
  });
  it("takes the bigger of two and skips sensor data", () => {
    const small = picture("Goa/market.jpg"), big = picture("night.jpg");
    const fake = big.slice(); // a lossless JPEG is marked SOF3
    for (let p = 2; p < fake.length; p += 2 + ((fake[p + 2]! << 8) | fake[p + 3]!)) if (fake[p + 1]! >= 0xc0 && fake[p + 1]! <= 0xc2) { fake[p + 1] = 0xc3; break; }
    const all = new Uint8Array(100 + small.length + fake.length);
    all.set(small, 50); all.set(fake, 100 + small.length);
    expect(largestJpeg(all)).toEqual([50, small.length]);
  });
});

describe("one moment, several files", () => {
  const jpg = item("a/IMG_1.jpg"), raw = item("a/IMG_1.CR2"), heic = item("a/IMG_2.HEIC"), mov = item("a/IMG_2.MOV", { duration: 2.9 }), film = item("a/IMG_3.mov", { duration: 90 }), other = item("a/IMG_3.jpg"), away = item("b/IMG_1.CR2");
  const shown = stack([jpg, raw, heic, mov, film, other, away]);
  it("shows the picture and keeps the rest behind it", () => {
    expect(shown).toEqual([jpg, heic, film, other, away]);
    expect(jpg.raw).toBe(raw);
    expect(heic.live).toBe(mov);
    expect(other.live).toBeUndefined();
  });
  it("brings the partners along", () => expect(withPartners([jpg, heic])).toEqual([jpg, raw, heic, mov]));
});

describe("albums", () => {
  it("screenshots and panoramas", () => {
    expect(isScreenshot(item("Screenshot 2026-01-01 at 10.00.00.png"))).toBe(true);
    expect(isScreenshot(item("Pictures/Screenshots/a.png"))).toBe(true);
    expect(isPanorama(item("a.jpg", { w: 9000, h: 2600 }))).toBe(true);
    expect(isPanorama(item("a.jpg"))).toBe(false);
  });
  it("groups what was taken near each other", () => {
    const list = [item("a.jpg", { gps: [17.385, 78.486] }), item("b.jpg", { gps: [17.39, 78.49] }), item("c.jpg", { gps: [15.3, 74.12] }), item("d.jpg")];
    const p = places(list);
    expect(p.map((x) => x.count)).toEqual([2, 1]);
    expect(list.filter(inAlbum(`place:${p[0]!.id}`, new Map()))).toHaveLength(2);
  });
  it("uses the best date it has", () => {
    const i = item("IMG_20240831_170509.jpg"), marks: Marks = new Map([[markKey(i), { taken: 5 }]]);
    expect(takenOf({ ...i, meta: undefined })).toBe(+new Date(2024, 7, 31, 17, 5, 9));
    expect(takenOf(i, marks)).toBe(5);
    expect(takenOf(item("a.jpg"))).toBe(Date.UTC(2026, 0, 1));
  });
});

describe("search", () => {
  const now = new Date(2026, 11, 23);
  const at = (y: number, m: number, d: number) => +new Date(y, m - 1, d, 12);
  const a = item("Goa/sunset.jpg", { taken: at(2026, 11, 29), camera: "Panorma Seven", exposure: { iso: 100 } }, { size: 3e6 });
  const b = item("Goa/waves.mp4", { taken: at(2025, 12, 31) }), c = item("ridge.CR2", { taken: at(2026, 8, 2), camera: "Kestrel X-20", exposure: { iso: 3200 } });
  const marks: Marks = new Map([[markKey(a), { fav: true, tags: ["sea"], note: "the long walk" }]]);
  const find = (q: string) => [a, b, c].filter(matcher(parse(q, now), marks)).map((i) => i.name);
  it.each<[string, string[]]>([
    ["goa", ["sunset.jpg", "waves.mp4"]],
    ["pictures of sunset", ["sunset.jpg"]],
    ["november 2026", ["sunset.jpg"]],
    ["august", ["ridge.CR2"]],
    ["last year", ["waves.mp4"]],
    ["2026", ["sunset.jpg", "ridge.CR2"]],
    ["after:2026-08-02", ["sunset.jpg", "ridge.CR2"]],
    ["before:2026", ["waves.mp4"]],
    ["iso:>800", ["ridge.CR2"]],
    ["size:>2mb", ["sunset.jpg"]],
    ["#sea", ["sunset.jpg"]],
    ["walk", ["sunset.jpg"]],
    ["camera:kestrel", ["ridge.CR2"]],
    ["is:video", ["waves.mp4"]],
    ["videos", ["waves.mp4"]],
    ["favourites", ["sunset.jpg"]],
    ["type:raw", ["ridge.CR2"]],
    ["goa -videos", ["sunset.jpg"]],
    ["not goa", ["ridge.CR2"]],
    ["sunset or ridge", ["sunset.jpg", "ridge.CR2"]],
    ['"long walk"', ["sunset.jpg"]],
    ['camera:"panorma seven"', ["sunset.jpg"]],
    ["photos", ["sunset.jpg", "waves.mp4", "ridge.CR2"]],
    ["nothing like this", []],
  ])("%s", (q, want) => expect(find(q)).toEqual(want));
  it("says what it understood", () => expect(parse("goa august -#sea iso:>400", now).map(label)).toEqual(["goa", "August 2026", "not #sea", "iso >400"]));
});
