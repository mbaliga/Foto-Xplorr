import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { all, FIXTURES, open, PICTURES, SAMPLES, settled, shownCount, tile, watch } from "./helpers";

test("the pickers don't narrow what can be chosen, and nothing leaves the browser", async ({ page }) => {
  const away = watch(page);
  await page.goto("./");
  await expect(page.getByTestId("welcome")).toBeVisible();
  for (const id of ["file-input", "folder-input"]) expect(await page.getByTestId(id).getAttribute("accept")).toBeNull();
  await page.getByTestId("file-input").setInputFiles([...all(), join(FIXTURES, "../util.ts")]);
  await expect(page.getByTestId("toast")).toContainText("1 other file left out");
  await settled(page);
  expect(await shownCount(page)).toBe(28);
  expect(away).toEqual([]);
});

test("a folder of photos: by day, the right way up, with the days in order", async ({ page }) => {
  await open(page);
  await settled(page);
  expect(await shownCount(page)).toBe(28);
  const heads = await page.locator(".day-head").allTextContents();
  expect(heads.length).toBeGreaterThan(4);
  const t = tile(page, "daisy"), pines = tile(page, "pines");
  const b = (await t.boundingBox())!;
  expect(b.height).toBeGreaterThan(b.width);
  // Kept on its side in the file, with a note that says how it is turned.
  await page.getByTestId("grid").evaluate((e) => (e.scrollTop = 1e6));
  await page.getByTestId("grid").evaluate((e) => (e.scrollTop = 0));
  await pines.scrollIntoViewIfNeeded().catch(() => {});
  for (let y = 0; !(await pines.count()) && y < 6000; y += 400) await page.getByTestId("grid").evaluate((e, y) => (e.scrollTop = y), y);
  await expect(pines.locator("img")).toBeVisible();
  const p = (await pines.boundingBox())!;
  expect(p.height).toBeGreaterThan(p.width);
  expect(await pines.locator("img").evaluate((i: HTMLImageElement) => i.naturalHeight > i.naturalWidth)).toBe(true);
});

test("rows are filled from edge to edge", async ({ page }) => {
  await open(page);
  await settled(page);
  const right = await page.locator(".scroller > .field").evaluate((f) => { const by = new Map<number, number>(), box = f.getBoundingClientRect(); for (const t of f.querySelectorAll(".tile")) { const r = t.getBoundingClientRect(); by.set(Math.round(r.top), Math.max(by.get(Math.round(r.top)) ?? 0, r.right)); } return [...by.values()].map((x) => box.right - x); });
  expect(right.slice(0, 3).every((x) => Math.abs(x) < 2)).toBe(true);
});

test("the ladder: buttons, keys, Ctrl and wheel, down to years and back into a month", async ({ page }) => {
  await open(page);
  await settled(page);
  const g = page.getByTestId("grid"), rung = () => g.getAttribute("data-rung");
  expect(await rung()).toBe("Medium");
  await page.getByLabel("Larger").click();
  expect(await rung()).toBe("Large");
  await page.keyboard.press("+");
  await expect.poll(rung).toBe("One by one");
  await g.hover();
  await page.keyboard.down("Control");
  for (const want of ["Large", "Medium", "Small", "Tiny", "Stamps", "Years"]) { await page.mouse.wheel(0, 60); await expect.poll(rung).toBe(want); await page.waitForTimeout(190); }
  await page.keyboard.up("Control");
  await expect(page.locator(".years h2").first()).toContainText("2026");
  await page.getByRole("button", { name: /March 2025/ }).click();
  await expect.poll(rung).toBe("Medium");
  await expect(tile(page, "salt")).toBeInViewport();
});

test("the ladder keeps your place", async ({ page }) => {
  await open(page);
  await settled(page);
  const g = page.getByTestId("grid");
  await g.evaluate((e) => (e.scrollTop = 900));
  await page.waitForTimeout(100);
  const at = () => page.getByRole("slider", { name: "Timeline" }).getAttribute("aria-valuetext");
  const before = await at();
  await page.getByLabel("Larger").click();
  await page.waitForTimeout(400);
  expect(await at()).toBe(before);
  await page.getByLabel("Smaller").click();
  await page.waitForTimeout(400);
  expect(await at()).toBe(before);
});

test("the edge timeline goes anywhere", async ({ page }) => {
  await open(page);
  await settled(page);
  const line = page.getByRole("slider", { name: "Timeline" }), b = (await line.boundingBox())!;
  await page.mouse.move(b.x + b.width - 14, b.y + 60);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width - 14, b.y + b.height - 30, { steps: 8 });
  await expect(page.locator(".timeline-bubble")).toHaveText("March 2025");
  await page.mouse.up();
  await expect(tile(page, "salt")).toBeInViewport();
  await line.focus();
  await page.keyboard.press("Home");
  await expect(line).not.toHaveAttribute("aria-valuetext", "March 2025");
  await expect(page.locator('.tile[data-i="0"]')).toBeInViewport();
});

test("ten thousand photos stay quick", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("./");
  await expect(page.getByTestId("welcome")).toBeVisible();
  const { readFileSync } = await import("node:fs");
  const base = ["dahlia.jpg", "Goa/sunset.jpg", "daisy.jpg", "Hills/ridge.jpg"].map((f) => readFileSync(join(PICTURES, f)).toString("base64"));
  await page.evaluate(async (list) => {
    // The camera's facts are cut off, so the dates come from the names, as with photos sent through a chat app.
    const bodies = list.map((b) => { const u = Uint8Array.from(atob(b), (c) => c.charCodeAt(0)); let p = 2; while (u[p + 1] === 0xe1 || u[p + 1] === 0xe0) p += 2 + ((u[p + 2]! << 8) | u[p + 3]!); return new Blob([u.slice(0, 2), u.slice(p)], { type: "image/jpeg" }); });
    const d = new DataTransfer(), two = (n: number) => String(n).padStart(2, "0");
    for (let i = 0; i < 10000; i++) { const t = new Date(2026, 11, 20, 12, 0, -i * 5400); d.items.add(new File([bodies[i % 4]!, String(i)], `IMG_${t.getFullYear()}${two(t.getMonth() + 1)}${two(t.getDate())}_${two(t.getHours())}${two(t.getMinutes())}${two(t.getSeconds())}.jpg`, { type: "image/jpeg" })); }
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: d, bubbles: true, cancelable: true }));
  }, base);
  await expect.poll(() => shownCount(page), { timeout: 30_000 }).toBe(10000);
  const began = Date.now();
  await settled(page, 60_000);
  console.log(`reading what 10,000 photos say about themselves: ${((Date.now() - began) / 1000).toFixed(1)} s`);
  expect(await page.locator(".tile").count()).toBeLessThan(400);
  const slow = await page.getByTestId("grid").evaluate(async (e) => {
    const gaps: number[] = [];
    let last = performance.now();
    for (let i = 0; i < 90; i++) { e.scrollTop += 260; await new Promise((r) => requestAnimationFrame(r)); const n = performance.now(); gaps.push(n - last); last = n; }
    gaps.sort((a, b) => a - b);
    return { middle: gaps[45]!, most: gaps[85]! };
  });
  console.log(`scrolling 10,000 photos: middle frame ${slow.middle.toFixed(1)} ms, 95th in 100 ${slow.most.toFixed(1)} ms`);
  expect(slow.middle).toBeLessThan(60);
  await page.getByTestId("grid").evaluate((e) => (e.scrollTop = e.scrollHeight));
  await settled(page);
  expect(await page.locator(".tile").last().getAttribute("data-i")).toBe("9999");
  for (let i = 0; i < 4; i++) await page.keyboard.press("-");
  await expect(page.getByTestId("grid")).toHaveAttribute("data-rung", "Years");
  await expect(page.locator(".month").first()).toBeVisible();
  await page.getByTestId("open-search").click();
  const t = Date.now();
  await page.getByTestId("search").fill("march 2026");
  await expect.poll(() => shownCount(page)).toBeLessThan(600);
  expect(Date.now() - t).toBeLessThan(3000);
});

test("search understands names, dates, cameras, tags and not", async ({ page }) => {
  await open(page);
  await settled(page);
  await page.keyboard.press("/");
  const box = page.getByTestId("search");
  const find = async (q: string, n: number) => { await box.fill(q); await expect.poll(() => shownCount(page), { message: q }).toBe(n); };
  await find("sunset", 1);
  await find("camera:kestrel -goa", 8);
  await expect(page.locator(".terms .chip")).toHaveText(["camera kestrel", "not goa"]);
  await find("is:video", 2);
  await find("october 2026 or 2025", 7);
  await find("zzz", 0);
  await expect(page.getByText("Nothing matches")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect.poll(() => shownCount(page)).toBe(28);
});

test("albums, favourites and tags, which are still there after a reload", async ({ page }) => {
  await open(page);
  await settled(page);
  await page.locator('[data-album="folder:Goa"]').click();
  await expect.poll(() => shownCount(page)).toBe(8);
  await page.locator('[data-album="panoramas"]').click();
  await expect.poll(() => shownCount(page)).toBe(2);
  await expect(page.locator('[data-album^="place:"]')).toHaveCount(3);
  await page.locator('[data-album="all"]').click();
  await tile(page, "poppy").hover();
  await tile(page, "poppy").locator("[data-pick]").click();
  await tile(page, "dahlia").click();
  await expect(page.getByTestId("selection")).toContainText("2 chosen");
  await page.getByTestId("selection").getByLabel("Favourite").click();
  await page.getByTestId("more").click();
  await page.getByTestId("act-tags").click();
  await page.getByTestId("new-tag").fill("garden");
  await page.getByTestId("new-tag").press("Enter");
  await expect(page.getByRole("button", { name: "#garden", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => new Promise<string>((done) => { const o = indexedDB.open("fotoz"); o.onsuccess = () => { const r = o.result.transaction("marks").objectStore("marks").getAll(); r.onsuccess = () => { o.result.close(); done(JSON.stringify(r.result)); }; }; }))).toContain("garden");
  await page.reload();
  await page.getByTestId("folder-input").setInputFiles(PICTURES);
  await expect(page.locator('[data-album="tag:garden"]')).toBeVisible();
  await page.locator('[data-album="favourites"]').click();
  await expect.poll(() => shownCount(page)).toBe(2);
});

test("choosing: shift, everything, and by keyboard", async ({ page }) => {
  await open(page);
  await settled(page);
  await page.locator('.tile[data-i="1"]').hover();
  await page.locator('.tile[data-i="1"] [data-pick]').click();
  await page.locator('.tile[data-i="4"]').click({ modifiers: ["Shift"] });
  await expect(page.locator(".tile.chosen")).toHaveCount(4);
  await page.keyboard.press("Control+a");
  await expect(page.getByTestId("selection")).toContainText("28 chosen");
  await page.keyboard.press("Escape");
  await expect(page.locator(".tile.chosen")).toHaveCount(0);
  await page.locator('.tile[data-i="0"]').focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('.tile[data-i="1"]')).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.locator(".tile.chosen")).toHaveCount(1);
});

test("every kind of picture the browser can open, HEIC and RAW too", async ({ page }) => {
  await page.goto("./");
  await page.getByTestId("file-input").setInputFiles([
    ...["jpeg-exif-rot6.jpg", "png-rgba8.png", "gif-animated.gif", "apng-2frames.png", "webp-lossy.webp", "webp-animated.webp", "bmp-24.bmp", "svg-quad.svg"].map((f) => join(SAMPLES, f)),
    join(FIXTURES, "photo.heic"), join(FIXTURES, "shot.dng"),
  ]);
  await expect.poll(() => shownCount(page)).toBe(10);
  await settled(page);
  expect(await page.locator(".tile-bad").count()).toBe(0);
  await tile(page, "photo.heic").click();
  await expect(page.getByTestId("photo")).toBeVisible();
  await expect.poll(() => page.getByTestId("photo").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await page.getByTestId("close-viewer").click();
  await page.locator('[data-album="raw"]').click();
  await expect.poll(() => shownCount(page)).toBe(1);
  await page.locator('[data-album="animated"]').click();
  await expect.poll(() => shownCount(page)).toBe(3);
});

test("a RAW beside its JPEG, and a photo with its short video, are one tile each", async ({ page }) => {
  await page.goto("./");
  const { readFileSync } = await import("node:fs");
  await page.getByTestId("file-input").setInputFiles([
    { name: "IMG_1.jpg", mimeType: "image/jpeg", buffer: readFileSync(join(PICTURES, "wood.jpg")) }, { name: "IMG_1.DNG", mimeType: "", buffer: readFileSync(join(FIXTURES, "shot.dng")) },
    { name: "IMG_2.jpg", mimeType: "image/jpeg", buffer: readFileSync(join(PICTURES, "Goa/sunset.jpg")) }, { name: "IMG_2.MOV", mimeType: "video/quicktime", buffer: readFileSync(join(PICTURES, "Goa/waves.mp4")) },
  ]);
  await expect.poll(() => shownCount(page)).toBe(2);
  await page.locator('[data-album="live"]').click();
  await expect.poll(() => shownCount(page)).toBe(1);
  await settled(page);
  await page.locator(".tile").first().hover();
  await expect(page.locator(".tile video")).toHaveCount(1);
  await page.locator(".tile").first().click();
  await page.getByRole("button", { name: "Live", exact: true }).click();
  await expect(page.locator(".photo video")).toBeVisible();
});
