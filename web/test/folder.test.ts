import { describe, expect, it } from "vitest";
import { BIN, deleteForGood, listBin, moveFile, moveToBin, NameTaken, replaceFile, resolveDir, restore, walk, writeNew } from "../src/fs/folder";
import { FakeDir, type Faults } from "./fake-fs";

const disk = (f: Record<string, string>, x: Faults = {}) => { const d = FakeDir.of(f, x); return { d, h: d as unknown as FileSystemDirectoryHandle }; };
const T = "2026-12-23 10.00.00";
const text = (s: string) => new Blob([s]);

for (const move of [undefined, "works", "throws", "vanishes"] as const) describe(`renaming and moving (the browser's own move: ${move ?? "none"})`, () => {
  it("renames", async () => { const { d, h } = disk({ "a.jpg": "A" }, { move }); await moveFile(h, "a.jpg", h, "b.jpg"); expect(d.dump()).toEqual({ "b.jpg": "A" }); });
  it("never writes over another file", async () => {
    const { d, h } = disk({ "a.jpg": "A", "b.jpg": "B" }, { move });
    await expect(moveFile(h, "a.jpg", h, "b.jpg")).rejects.toThrow(NameTaken);
    expect(d.dump()).toEqual({ "a.jpg": "A", "b.jpg": "B" });
  });
  it("or over a folder of that name", async () => { const { d, h } = disk({ "a.jpg": "A", "b.jpg/x": "X" }, { move }); await expect(moveFile(h, "a.jpg", h, "b.jpg")).rejects.toThrow(NameTaken); expect(d.dump()).toEqual({ "a.jpg": "A", "b.jpg/x": "X" }); });
  it("changes only the case on a disk that ignores case", async () => { const { d, h } = disk({ "IMG.JPG": "A" }, { move, ignoreCase: true }); await moveFile(h, "IMG.JPG", h, "img.jpg"); expect(d.dump()).toEqual({ "img.jpg": "A" }); });
  it("deletes to the bin and brings back", async () => {
    const { d, h } = disk({ "Goa/a.jpg": "A", "Goa/b.jpg": "B", "c.jpg": "C" }, { move });
    expect(await moveToBin(h, "Goa/a.jpg", T)).toBe(`${BIN}/${T}/Goa/a.jpg`);
    await moveToBin(h, "c.jpg", T);
    expect(d.dump()).toEqual({ "Goa/b.jpg": "B", [`${BIN}/${T}/Goa/a.jpg`]: "A", [`${BIN}/${T}/c.jpg`]: "C" });
    expect((await listBin(h)).map((b) => b.path)).toEqual(["c.jpg", "Goa/a.jpg"]);
    for (const b of await listBin(h)) await restore(h, b);
    expect(d.dump()).toEqual({ "Goa/a.jpg": "A", "Goa/b.jpg": "B", "c.jpg": "C" });
    expect(d.map.has(BIN)).toBe(false);
  });
});

describe("when the disk fails", () => {
  it("a copy that can't be written leaves the original and no scrap", async () => {
    const { d, h } = disk({ "a.jpg": "A" }, { failWrite: (n) => n === "b.jpg" });
    await expect(moveFile(h, "a.jpg", h, "b.jpg")).rejects.toThrow();
    expect(d.dump()).toEqual({ "a.jpg": "A" });
  });
  it("a copy with one wrong byte is thrown away, not the original", async () => {
    const { d, h } = disk({ "a.jpg": "ABCDEF" }, { corrupt: (n) => n === "b.jpg" });
    await expect(moveFile(h, "a.jpg", h, "b.jpg")).rejects.toThrow(/left where it is/);
    expect(d.dump()).toEqual({ "a.jpg": "ABCDEF" });
  });
  it("saving over a photo with a full disk keeps the photo", async () => {
    const { d, h } = disk({ "a.jpg": "old" }, { failWrite: () => true });
    await expect(replaceFile(h, "a.jpg", text("new"), T)).rejects.toThrow();
    expect(d.dump()).toEqual({ "a.jpg": "old" });
  });
  it("a bin that can't be written leaves the photo", async () => {
    const { d, h } = disk({ "a.jpg": "old" }, { failWrite: () => true });
    await expect(moveToBin(h, "a.jpg", T)).rejects.toThrow();
    expect(d.dump()).toEqual({ "a.jpg": "old" });
  });
});

describe("files in place", () => {
  it("a new file never replaces one", async () => { const { d, h } = disk({ "a.jpg": "A" }); await expect(writeNew(h, "a.jpg", text("x"))).rejects.toThrow(NameTaken); expect(d.dump()).toEqual({ "a.jpg": "A" }); });
  it("saving over a photo puts the old one in the bin", async () => { const { d, h } = disk({ "Goa/a.jpg": "old" }); await replaceFile(h, "Goa/a.jpg", text("new"), T); expect(d.dump()).toEqual({ "Goa/a.jpg": "new", [`${BIN}/${T}/Goa/a.jpg`]: "old" }); });
  it("a save that fails after the old photo went to the bin brings the photo back", async () => {
    let writes = 0;
    const { d, h } = disk({ "Goa/a.jpg": "old" }, { failWrite: () => ++writes === 3 }); // the new version, the bin, then its own name
    await expect(replaceFile(h, "Goa/a.jpg", text("new"), T)).rejects.toThrow("QuotaExceededError");
    expect(d.dump()).toEqual({ "Goa/a.jpg": "old" });
  });
  it("and keeps both versions when even that fails", async () => {
    let writes = 0;
    const { d, h } = disk({ "a.jpg": "old" }, { failWrite: () => ++writes >= 3 });
    await expect(replaceFile(h, "a.jpg", text("new"), T)).rejects.toThrow("a.jpg is in Fotoz bin");
    expect(d.dump()).toEqual({ "a.jpg.fotoz": "new", [`${BIN}/${T}/a.jpg`]: "old" });
  });
  it("puts a file back beside the one that took its name", async () => {
    const { d, h } = disk({ "a.jpg": "first" });
    await moveToBin(h, "a.jpg", T); await writeNew(h, "a.jpg", text("second"));
    expect(await restore(h, { stamp: T, path: "a.jpg" })).toBe("a (2).jpg");
    expect(d.dump()).toEqual({ "a.jpg": "second", "a (2).jpg": "first" });
  });
  it("two of one name, deleted together, both survive in the bin", async () => { const { d, h } = disk({ "a.jpg": "1" }); await moveToBin(h, "a.jpg", T); await writeNew(h, "a.jpg", text("2")); await moveToBin(h, "a.jpg", T); expect(d.dump()).toEqual({ [`${BIN}/${T}/a.jpg`]: "1", [`${BIN}/${T}/a (2).jpg`]: "2" }); });
  it("deleting for good takes that one only", async () => { const { d, h } = disk({ "x/a.jpg": "1", "x/b.jpg": "2" }); await moveToBin(h, "x/a.jpg", T); await moveToBin(h, "x/b.jpg", T); await deleteForGood(h, { stamp: T, path: "x/a.jpg" }); expect(d.dump()).toEqual({ [`${BIN}/${T}/x/b.jpg`]: "2" }); });
  it("looks into every folder but the bin and hidden ones", async () => {
    const { h } = disk({ "a.jpg": "", "x/y/b.jpg": "", ".thumbs/c.jpg": "", [`${BIN}/${T}/d.jpg`]: "", [`x/${BIN}/e.jpg`]: "" });
    const seen: string[] = []; for await (const f of walk(h)) seen.push(f.path);
    expect(seen.sort()).toEqual(["a.jpg", `x/${BIN}/e.jpg`, "x/y/b.jpg"].sort());
    await expect(resolveDir(h, "nope")).rejects.toThrow();
  });
});
