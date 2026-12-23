import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { open, PICTURES, settled, shownCount, tile, watch } from "./helpers";

const scale = (s: string) => Number(/matrix\(([\d.]+)/.exec(s)?.[1] ?? 1);

test("open, look closer, go on, go back", async ({ page }) => {
  watch(page);
  await open(page);
  await settled(page);
  await page.locator('.tile[data-i="3"]').click();
  const photo = page.getByTestId("photo"), name = () => page.getByTestId("viewer").getAttribute("aria-label");
  await expect(photo).toBeVisible();
  const first = await name();
  await page.keyboard.press("ArrowRight");
  await expect.poll(name).not.toBe(first);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(name).toBe(first);
  await page.waitForTimeout(350);
  const size = () => page.locator(".slide.here .photo").evaluate((e) => getComputedStyle(e).transform);
  await page.getByTestId("viewer").dblclick({ position: { x: 700, y: 380 } });
  await expect.poll(async () => scale(await size())).toBeGreaterThan(1.3);
  await page.mouse.move(700, 380); await page.mouse.down(); await page.mouse.move(500, 300, { steps: 5 }); await page.mouse.up();
  await expect.poll(name).toBe(first); // dragging a photo you are close to moves it, not to the next
  await page.keyboard.press("0");
  await expect.poll(async () => scale(await size())).toBe(1);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => scale(await size())).toBeGreaterThan(1.5);
  await page.keyboard.press("0");
  await page.waitForTimeout(300);
  await page.mouse.move(900, 380); await page.mouse.down(); await page.mouse.move(300, 390, { steps: 6 }); await page.mouse.up();
  await expect.poll(name).not.toBe(first);
  await page.goBack();
  await expect(page.getByTestId("viewer")).toHaveCount(0);
  await expect(page.locator(".tile").first()).toBeVisible();
});

test("the photo comes in at its full size, not as a small copy", async ({ page }) => {
  await open(page);
  await settled(page);
  await tile(page, "lake").click();
  await expect.poll(() => page.getByTestId("photo").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1600);
});

test("details: camera, exposure, place, brightness, tags and a note", async ({ page }) => {
  await open(page);
  await settled(page);
  await tile(page, "sunset").click();
  await page.keyboard.press("i");
  const info = page.getByTestId("photo-info");
  await expect(info).toContainText("sunset.jpg");
  await expect(info).toContainText("Panorma Seven");
  await expect(info).toContainText("f/1.8");
  await expect(info).toContainText("1/125 s");
  await expect(info).toContainText("ISO 200");
  await expect(info).toContainText("1200 × 800");
  await expect(info).toContainText("15.3030° N, 74.1420° E");
  await expect(info.locator(".histogram path")).toHaveCount(3);
  // The photo makes room instead of hiding behind the details.
  await page.waitForTimeout(450);
  const a = (await info.boundingBox())!, b = (await page.getByTestId("photo").boundingBox())!;
  expect(b.y).toBeGreaterThan(a.y + 40);
  expect(b.y + b.height).toBeLessThanOrEqual(801);
  await page.getByTestId("tag-input").fill("sea");
  await page.getByTestId("tag-input").press("Enter");
  await expect(info.getByLabel("Remove the tag sea")).toBeVisible();
  await page.getByTestId("note-input").fill("Last evening");
  await page.getByTestId("note-input").blur();
  await info.getByRole("button", { name: /taken near here/ }).click();
  await expect(page.getByTestId("viewer")).toHaveCount(0);
  await expect.poll(() => shownCount(page)).toBe(7);
  await page.getByTestId("open-search").click();
  await page.getByTestId("search").fill("evening");
  await expect.poll(() => shownCount(page)).toBe(1);
});

test("videos play, with a line to drag along", async ({ page }) => {
  await open(page);
  await settled(page);
  await page.locator('.tile[aria-label*="waves.mp4"]').click();
  const film = page.getByTestId("film");
  await expect.poll(() => film.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.2);
  await page.getByTestId("play").click();
  expect(await film.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await page.getByLabel("Position").fill("2.5");
  await expect.poll(() => film.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(2.5, 0);
});

test("videos show their length, and play under the pointer", async ({ page }) => {
  await open(page);
  await settled(page);
  const t = page.locator('.tile[aria-label*="waves.mp4"]');
  await expect(t).toContainText("0:04");
  await t.hover();
  await expect(t.locator("video")).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(t.locator("video")).toHaveCount(0);
});

test("the slideshow moves by itself and stops at a tap", async ({ page }) => {
  await open(page);
  await settled(page);
  await tile(page, "wood").click();
  const name = () => page.getByTestId("viewer").getAttribute("aria-label");
  await page.getByRole("button", { name: "View options" }).click();
  await page.getByRole("radio", { name: "2", exact: true }).click();
  await page.keyboard.press("Escape");
  const first = await name();
  await page.getByTestId("viewer-slides").click();
  await expect(page.locator(".viewer.bare")).toBeVisible();
  await expect.poll(name, { timeout: 8000 }).not.toBe(first);
  await page.mouse.click(600, 400);
  await expect(page.locator(".viewer.playing")).toHaveCount(0);
});

test("a 360 degree picture can be looked around in", async ({ page }) => {
  await open(page);
  await settled(page);
  await tile(page, "around").click();
  await page.getByRole("button", { name: "Look around" }).click();
  const c = page.getByTestId("sphere");
  await expect(c).toBeVisible();
  const mean = () => c.evaluate((e: HTMLCanvasElement) => { const o = document.createElement("canvas"); o.width = o.height = 24; const g = o.getContext("2d")!; g.drawImage(e, 0, 0, 24, 24); return [...g.getImageData(0, 0, 24, 24).data].filter((_, i) => i % 4 !== 3).join(); });
  await expect.poll(async () => new Set((await mean()).split(",")).size).toBeGreaterThan(10);
  const before = await mean();
  await page.mouse.move(700, 400); await page.mouse.down(); await page.mouse.move(400, 330, { steps: 6 }); await page.mouse.up();
  await expect.poll(mean).not.toBe(before);
});

test("scripts inside an SVG never run", async ({ page }) => {
  await page.goto("./");
  await page.getByTestId("file-input").setInputFiles([{ name: "bad.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" onload="top.hacked=1"><script>top.hacked=1;parent.hacked=1</script><rect width="300" height="200" fill="teal"/><image href="http://example.com/x.png"/></svg>') }]);
  await settled(page);
  await page.locator(".tile").click();
  await expect(page.getByTestId("photo")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { hacked?: number }).hacked)).toBeUndefined();
});

test("a file that isn't what it says is shown as such, and the rest go on", async ({ page }) => {
  await page.goto("./");
  await page.getByTestId("file-input").setInputFiles([{ name: "broken.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a picture") }, { name: "fine.jpg", mimeType: "image/jpeg", buffer: (await import("node:fs")).readFileSync(join(PICTURES, "wood.jpg")) }]);
  await expect(page.locator(".tile-bad")).toHaveText("JPG");
  await tile(page, "broken").click();
  await expect(page.getByText("This browser can't show this one.")).toBeVisible();
});
