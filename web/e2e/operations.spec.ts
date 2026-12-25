import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Download, type Page } from "@playwright/test";
import exifr from "exifr";
import { PDFDocument } from "pdf-lib";
import { readHead } from "../src/core/dims";
import { FIXTURES, open, PICTURES, settled, tile } from "./helpers";

const choose = async (page: Page, names: string[]) => { for (const n of names) { await tile(page, n).hover(); await tile(page, n).locator("[data-pick]").click(); } };
const act = async (page: Page, id: string) => { await page.getByTestId("more").click(); await page.getByTestId(`act-${id}`).click(); };
const save = async (page: Page): Promise<Download> => { await expect(page.getByTestId("done")).toBeVisible({ timeout: 30_000 }); const w = page.waitForEvent("download"); await page.getByTestId("done-save").click(); return w; };
const seven = (args: string[]) => execFileSync("7z", args, { encoding: "utf8" });
const unpack = async (d: Download, password?: string) => { const to = mkdtempSync(join(tmpdir(), "fotoz-")); seven(["x", `-o${to}`, "-y", ...(password ? [`-p${password}`] : []), await d.path()]); return to; };

test("convert several to WebP, smaller, in one zip", async ({ page }) => {
  await open(page); await settled(page);
  await choose(page, ["lake", "daisy"]);
  await act(page, "convert");
  await page.getByRole("radio", { name: "WebP" }).click();
  await page.getByRole("radio", { name: "1280" }).click();
  await expect(page.getByTestId("guess")).toContainText("KB");
  await page.getByTestId("go").click();
  const dir = await unpack(await save(page));
  expect(readHead(readFileSync(join(dir, "lake.webp")))).toMatchObject({ w: 1280, h: 720 });
  expect(readHead(readFileSync(join(dir, "daisy.webp")))).toMatchObject({ w: 800, h: 1067 });
});

test("HEIC to JPG", async ({ page }) => {
  await open(page, [join(FIXTURES, "photo.heic")]); await settled(page);
  await page.keyboard.press("Control+a");
  await act(page, "convert");
  await page.getByTestId("go").click();
  const d = await save(page);
  expect(d.suggestedFilename()).toBe("photo.jpg");
  expect(readHead(readFileSync(await d.path()))!.w).toBeGreaterThan(8);
});

test("a photo turned by its camera comes out upright, with its date", async ({ page }) => {
  await open(page, [join(PICTURES, "Hills/pines.jpg")]); await settled(page);
  await page.keyboard.press("Control+a");
  await act(page, "convert");
  await page.getByRole("radio", { name: "PNG" }).click();
  await page.getByTestId("go").click();
  const b = readFileSync(await (await save(page)).path());
  expect(readHead(b)).toMatchObject({ w: 800, h: 1067 });
  const t = await exifr.parse(b, { tiff: true, exif: true });
  expect(t.DateTimeOriginal).toBeDefined();
});

test("a zip with a password opens in 7-Zip with it, and not without", async ({ page }) => {
  await open(page); await settled(page);
  await choose(page, ["wood", "city"]);
  await act(page, "zip");
  await page.getByTestId("zip-password").fill("monsoon 26");
  await page.getByTestId("go").click();
  const d = await save(page), p = await d.path();
  expect(seven(["l", "-slt", "-pmonsoon 26", p])).toContain("AES-256");
  expect(() => execFileSync("7z", ["t", "-pwrong", p], { stdio: "ignore" })).toThrow();
  const dir = await unpack(d, "monsoon 26");
  expect(readFileSync(join(dir, "wood.jpg")).equals(readFileSync(join(PICTURES, "wood.jpg")))).toBe(true);
  expect(readFileSync(join(dir, "city.jpg")).equals(readFileSync(join(PICTURES, "city.jpg")))).toBe(true);
});

test("hiding the names leaves nothing to read from outside", async ({ page }) => {
  await open(page); await settled(page);
  await choose(page, ["wood"]);
  await act(page, "zip");
  await page.getByTestId("zip-password").fill("x1");
  await page.getByText("Hide the file names too").click();
  await expect(page.getByRole("switch", { name: "Hide the file names too" })).toBeChecked();
  await page.getByTestId("go").click();
  const p = await (await save(page)).path();
  expect(readFileSync(p).includes("wood")).toBe(false);
  expect(seven(["t", "-px1", p])).toContain("Everything is Ok");
});

test("one PDF, a page for each photo", async ({ page }) => {
  await open(page); await settled(page);
  await choose(page, ["lake", "daisy", "wood"]);
  await act(page, "pdf");
  await page.getByRole("radio", { name: "A4" }).click();
  await page.getByTestId("go").click();
  const doc = await PDFDocument.load(readFileSync(await (await save(page)).path()));
  expect(doc.getPageCount()).toBe(3);
});

test("taking the place out leaves the rest, and the picture byte for byte", async ({ page }) => {
  await open(page); await settled(page);
  await choose(page, ["sunset"]);
  await act(page, "clean");
  await expect(page.getByText("1 of 1 say where they were taken")).toBeVisible();
  await page.getByTestId("go").click();
  const b = readFileSync(await (await save(page)).path()), old = readFileSync(join(PICTURES, "Goa/sunset.jpg"));
  const t = await exifr.parse(b, { gps: true });
  expect(t.latitude).toBeUndefined();
  expect(t.Model).toBe("Panorma Seven");
  expect(b.subarray(-50000).equals(old.subarray(-50000))).toBe(true);
});

test("rename by rule shows every new name first, then makes copies", async ({ page }) => {
  await open(page); await settled(page);
  await choose(page, ["wood", "city"]);
  await act(page, "rename");
  await page.getByTestId("rename-pattern").fill("{folder}Trip {yyyy}-{MM} {counter:2}");
  await expect(page.getByTestId("rename-preview").locator("b")).toHaveText(["Trip 2026-11 01.jpg", "Trip 2026-10 02.jpg"]);
  await page.getByTestId("go").click();
  const dir = await unpack(await save(page));
  expect(readFileSync(join(dir, "Trip 2026-11 01.jpg")).equals(readFileSync(join(PICTURES, "city.jpg")))).toBe(true);
});

test("nothing is lost when one file can't be read", async ({ page }) => {
  await page.goto("./");
  await page.getByTestId("file-input").setInputFiles([{ name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("no") }, { name: "fine.jpg", mimeType: "image/jpeg", buffer: readFileSync(join(PICTURES, "wood.jpg")) }]);
  await expect(page.locator(".tile")).toHaveCount(2);
  await page.keyboard.press("Control+a");
  await act(page, "convert");
  await page.getByTestId("go").click();
  await expect(page.getByTestId("done")).toContainText("broken.jpg couldn't be read");
  expect((await save(page)).suggestedFilename()).toBe("fine.jpg");
});
