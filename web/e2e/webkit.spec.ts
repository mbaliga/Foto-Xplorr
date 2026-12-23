import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import exifr from "exifr";
import { readHead } from "../src/core/dims";
import { all, FIXTURES, open, PICTURES, settled, shownCount, tile, watch } from "./helpers";

const stills = all().filter((f) => f.endsWith(".jpg"));

test("the picker takes anything, and shows what is a photo", async ({ page }) => {
  const away = watch(page);
  await page.goto("./");
  await expect(page.getByTestId("choose-files")).toBeVisible();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("choose-files").click()]);
  expect(chooser.isMultiple()).toBe(true);
  expect(await page.getByTestId("file-input").getAttribute("accept")).toBeNull();
  await chooser.setFiles([...stills, join(FIXTURES, "../util.ts")]);
  await expect(page.getByTestId("toast")).toContainText("1 other file left out");
  await settled(page);
  expect(await shownCount(page)).toBe(26);
  expect(away).toEqual([]);
});

test("the gallery: turned photos upright, the ladder, search", async ({ page }) => {
  await open(page, stills);
  await settled(page);
  const g = page.getByTestId("grid"), pines = tile(page, "pines");
  for (let y = 0; !(await pines.count()) && y < 9000; y += 300) { await g.evaluate((e, y) => (e.scrollTop = y), y); await page.waitForTimeout(60); }
  await expect(pines.locator("img")).toBeVisible();
  expect(await pines.locator("img").evaluate((i: HTMLImageElement) => i.naturalHeight > i.naturalWidth)).toBe(true);
  await page.keyboard.press("-"); await page.keyboard.press("-");
  await expect(g).toHaveAttribute("data-rung", "Tiny");
  await page.getByTestId("open-search").click();
  await page.getByTestId("search").fill("november 2026");
  await expect.poll(() => shownCount(page)).toBe(6);
});

test("the viewer: open, next, closer, details, back", async ({ page }) => {
  await open(page, stills);
  await settled(page);
  await page.locator('.tile[data-i="2"]').click();
  await expect(page.getByTestId("photo")).toBeVisible();
  const name = () => page.getByTestId("viewer").getAttribute("aria-label"), first = await name();
  await page.keyboard.press("ArrowRight");
  await expect.poll(name).not.toBe(first);
  await page.waitForTimeout(300);
  await page.getByTestId("viewer").dblclick({ position: { x: 380, y: 380 } });
  await expect.poll(() => page.locator(".slide.here .photo").evaluate((e) => getComputedStyle(e).transform)).toMatch(/matrix\((1\.[3-9]|[2-9])/);
  await page.keyboard.press("0");
  await page.getByTestId("viewer-info").click();
  await expect(page.getByTestId("photo-info")).toContainText("ISO");
  await page.goBack();
  await expect(page.locator('.shell[data-room="home"]')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("viewer")).toHaveCount(0);
});

test("HEIC opens", async ({ page }) => {
  await open(page, [join(FIXTURES, "photo.heic")]);
  await settled(page);
  expect(await page.locator(".tile-bad").count()).toBe(0);
});

test("export: convert, and an edited copy", async ({ page }) => {
  await open(page, [join(PICTURES, "Hills/pines.jpg"), join(PICTURES, "wood.jpg")]);
  await settled(page);
  await tile(page, "pines").click();
  await page.getByTestId("viewer-more").click();
  await page.getByTestId("act-convert").click();
  await page.getByRole("radio", { name: "1280" }).click();
  await page.getByTestId("go").click();
  await expect(page.getByTestId("done")).toBeVisible();
  let wait = page.waitForEvent("download");
  await page.getByTestId("done-save").click();
  let b = readFileSync(await (await wait).path());
  expect(readHead(b)).toEqual({ w: 800, h: 1067 });
  expect((await exifr.parse(b)).DateTimeOriginal).toBeDefined();
  await page.keyboard.press("Escape");
  await page.getByTestId("viewer-edit").click();
  await expect(page.getByTestId("editor-canvas")).toHaveAttribute("data-drawn", /\d/);
  await page.getByTestId("tone-exposure").fill("30");
  await page.waitForTimeout(500);
  await page.getByTestId("editor-save").click();
  await page.getByTestId("save-copy").click();
  wait = page.waitForEvent("download");
  await page.getByTestId("save-download").click();
  b = readFileSync(await (await wait).path());
  expect(readHead(b)).toEqual({ w: 800, h: 1067 });
});

test("a zip with a password", async ({ page }) => {
  await open(page, [join(PICTURES, "wood.jpg")]);
  await settled(page);
  await page.locator(".tile").click();
  await page.getByTestId("viewer-more").click();
  await page.getByTestId("act-zip").click();
  await page.getByTestId("zip-password").fill("rain");
  await page.getByTestId("go").click();
  await expect(page.getByTestId("done")).toBeVisible();
  const wait = page.waitForEvent("download");
  await page.getByTestId("done-save").click();
  const p = await (await wait).path();
  const { execFileSync } = await import("node:child_process");
  expect(execFileSync("7z", ["t", "-prain", p], { encoding: "utf8" })).toContain("Everything is Ok");
});

test("a kept copy is there after a reload", async ({ page }) => {
  await open(page, [join(PICTURES, "wood.jpg"), join(PICTURES, "city.jpg")]);
  await settled(page);
  if (await page.getByTestId("open-rail").isVisible()) await page.getByTestId("open-rail").click();
  await page.getByTestId("rail-library").click();
  test.skip(!(await page.getByTestId("keep").count()), "this build of WebKit has no storage of its own");
  page.on("console", (m) => { if (m.type() === "error") console.log("page:", m.text()); });
  await page.getByTestId("keep").click();
  await page.waitForTimeout(2500);
  console.log("kept copy says:", await page.getByTestId("toast").allTextContents());
  await expect(page.getByTestId("library")).toHaveCount(0);
  await page.reload();
  await expect.poll(() => shownCount(page).catch(() => 0)).toBe(2);
  await settled(page);
});
