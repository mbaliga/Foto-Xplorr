import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import exifr from "exifr";
import { readHead } from "../src/core/dims";
import { open, settled, tile } from "./helpers";

const begin = async (page: Page, name: string) => { await open(page); await settled(page); await tile(page, name).click(); await page.getByTestId("viewer-edit").click(); await expect(page.getByTestId("editor-canvas")).toHaveAttribute("data-drawn", /\d/); };
const mean = (page: Page) => page.getByTestId("editor-canvas").evaluate((c: HTMLCanvasElement) => { const o = document.createElement("canvas"); o.width = o.height = 16; const g = o.getContext("2d")!; g.drawImage(c, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i]! + d[i + 1]! + d[i + 2]!; return s / 768; });
const set = (page: Page, id: string, v: number) => page.getByTestId(id).fill(String(v));

test("light changes the picture, undo takes it back, and holding shows the original", async ({ page }) => {
  await begin(page, "ridge");
  const plain = await mean(page);
  await set(page, "tone-exposure", 50);
  await expect.poll(() => mean(page)).toBeGreaterThan(plain + 12);
  const bright = await mean(page), b = (await page.getByTestId("before").boundingBox())!;
  await page.mouse.move(b.x + 10, b.y + 10); await page.mouse.down();
  await expect(page.locator(".before-mark")).toBeVisible();
  await expect.poll(async () => Math.abs((await mean(page)) - plain)).toBeLessThan(3);
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await mean(page)) - bright)).toBeLessThan(3);
  await page.waitForTimeout(500);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => Math.abs((await mean(page)) - plain)).toBeLessThan(3);
});

test("crop, turn, draw, and save a copy that keeps the camera's facts", async ({ page }) => {
  await begin(page, "sunset"); // 1200 by 800
  await page.getByTestId("group-crop").click();
  await page.getByRole("radio", { name: "1:1" }).click();
  await page.getByTestId("turn").click();
  await set(page, "straighten", 40);
  await page.getByTestId("group-draw").click();
  await page.getByTestId("draw-arrow").click();
  const c = (await page.getByTestId("editor-over").boundingBox())!;
  await page.mouse.move(c.x + 60, c.y + 60); await page.mouse.down(); await page.mouse.move(c.x + 200, c.y + 180, { steps: 5 }); await page.mouse.up();
  await page.getByTestId("draw-text").click();
  await page.mouse.click(c.x + 80, c.y + c.height - 90);
  await page.getByTestId("type-here").fill("Goa");
  await page.getByTestId("type-here").press("Enter");
  await page.getByTestId("editor-save").click();
  await page.getByTestId("save-copy").click();
  const wait = page.waitForEvent("download");
  await page.getByTestId("save-download").click();
  const d = await wait, bytes = readFileSync(await d.path());
  expect(d.suggestedFilename()).toBe("sunset edited.jpg");
  expect(readHead(bytes)).toEqual({ w: 800, h: 800 });
  const t = await exifr.parse(bytes, { gps: true });
  expect(t.Model).toBe("Panorma Seven");
  expect(t.latitude).toBeCloseTo(15.303, 2);
  await expect(page.getByTestId("editor")).toHaveCount(0);
});

test("looks and size, saved smaller as WebP without the place", async ({ page }) => {
  await begin(page, "dahlia");
  await page.getByTestId("group-looks").click();
  await page.getByTestId("look-mono").click();
  await page.getByTestId("editor-save").click();
  await page.getByRole("radio", { name: "WebP" }).click();
  await page.getByRole("radio", { name: "1280" }).click();
  await page.getByRole("radio", { name: "Without the place" }).click();
  await page.getByTestId("save-copy").click();
  const wait = page.waitForEvent("download");
  await page.getByTestId("save-download").click();
  const b = readFileSync(await (await wait).path());
  expect(readHead(b)).toMatchObject({ w: 1000, h: 1000 });
  expect(b.includes("EXIF")).toBe(true);
});

test("leaving with changes asks first", async ({ page }) => {
  await begin(page, "wood");
  await set(page, "tone-contrast", 40);
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await expect(page.getByText("These changes aren't saved.")).toBeVisible();
  await page.getByTestId("throw-away").click();
  await expect(page.getByTestId("editor")).toHaveCount(0);
  await expect(page.getByTestId("viewer")).toBeVisible();
});

test("a corner of the crop can be dragged", async ({ page }) => {
  await begin(page, "wood");
  await page.getByTestId("group-crop").click();
  await page.waitForTimeout(300);
  const box = page.getByTestId("crop"), a = (await box.boundingBox())!;
  await page.mouse.move(a.x + a.width, a.y + a.height); await page.mouse.down(); await page.mouse.move(a.x + a.width - 200, a.y + a.height - 100, { steps: 6 }); await page.mouse.up();
  const b = (await box.boundingBox())!;
  expect(b.width).toBeCloseTo(a.width - 200, -1);
  expect(b.height).toBeCloseTo(a.height - 100, -1);
});
