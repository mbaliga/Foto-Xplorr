import { expect, test, type CDPSession, type Page } from "@playwright/test";
import { open, PICTURES, settled, shownCount, tile } from "./helpers";

/** Real touch events, as a finger makes them. */
const finger = async (page: Page) => {
  const c: CDPSession = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", p: [number, number][]) => c.send("Input.dispatchTouchEvent", { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
  return {
    async drag(from: [number, number], to: [number, number], steps = 8) { await send("touchStart", [from]); for (let i = 1; i <= steps; i++) { await send("touchMove", [[from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps]]); await page.waitForTimeout(16); } await send("touchEnd", []); },
    async pinch(mid: [number, number], a: number, b: number) { const at = (g: number): [number, number][] => [[mid[0] - g / 2, mid[1]], [mid[0] + g / 2, mid[1]]]; await send("touchStart", at(a)); for (let i = 1; i <= 10; i++) { await send("touchMove", at(a + ((b - a) * i) / 10)); await page.waitForTimeout(20); } await send("touchEnd", []); },
    async hold(at: [number, number], ms = 600) { await send("touchStart", [at]); await page.waitForTimeout(ms); await send("touchEnd", []); },
  };
};

test("pinch climbs the ladder", async ({ page }) => {
  await open(page); await settled(page);
  const f = await finger(page), g = page.getByTestId("grid");
  await f.pinch([200, 400], 240, 130);
  await expect.poll(() => g.getAttribute("data-rung")).not.toBe("Medium");
  await f.pinch([200, 400], 60, 300);
  await expect.poll(() => g.getAttribute("data-rung")).toMatch(/Large|One/);
});

test("drag the photos aside for the albums, and back; and for the view options", async ({ page }) => {
  await open(page); await settled(page);
  const f = await finger(page), room = () => page.locator(".shell").getAttribute("data-room");
  await f.drag([60, 420], [340, 425]);
  await expect.poll(room).toBe("left");
  await page.locator('[data-album="folder:Goa"]').click();
  await expect.poll(room).toBe("home");
  await expect.poll(() => shownCount(page)).toBe(8);
  await page.waitForTimeout(400);
  await f.drag([360, 420], [70, 425]);
  await expect.poll(room).toBe("right");
  await page.waitForTimeout(400); // a tap right after a drag only stops the drag
  await page.touchscreen.tap(20, 300); // what still shows of the photos
  await expect.poll(room).toBe("home");
});

test("hold to choose, then tap for more", async ({ page }) => {
  await open(page); await settled(page);
  const f = await finger(page), b = (await page.locator('.tile[data-i="1"]').boundingBox())!;
  await f.hold([b.x + b.width / 2, b.y + b.height / 2]);
  await expect(page.getByTestId("selection")).toContainText("1 chosen");
  await page.locator('.tile[data-i="2"]').tap();
  await expect(page.getByTestId("selection")).toContainText("2 chosen");
  await expect(page.getByTestId("viewer")).toHaveCount(0);
});

test("in the viewer: swipe on, pinch closer, pull down for details, up for actions", async ({ page }) => {
  await open(page, PICTURES); await settled(page);
  await tile(page, "ridge").tap().catch(() => page.locator('.tile[data-i="1"]').tap());
  await expect(page.getByTestId("photo")).toBeVisible();
  const f = await finger(page), name = () => page.getByTestId("viewer").getAttribute("aria-label"), first = await name(), room = () => page.locator(".shell").getAttribute("data-room");
  await page.waitForTimeout(350);
  await f.drag([330, 400], [60, 405]);
  await expect.poll(name).not.toBe(first);
  await page.waitForTimeout(350);
  await f.pinch([200, 400], 80, 300);
  await expect.poll(() => page.locator(".slide.here .photo").evaluate((e) => getComputedStyle(e).transform)).toMatch(/matrix\([2-9]/);
  await f.pinch([200, 400], 300, 40);
  await page.waitForTimeout(350);
  await f.drag([200, 300], [205, 480]);
  await expect.poll(room).toBe("top");
  await page.waitForTimeout(400); // nobody is quicker, and Chrome hears of a new step back a moment later than the page
  await page.goBack();
  await expect.poll(room).toBe("home");
  await page.waitForTimeout(400);
  await expect(page.getByTestId("viewer")).toBeVisible();
  await expect(page.getByTestId("photo-info")).not.toBeInViewport();
  await f.drag([200, 460], [205, 260]);
  await expect.poll(room).toBe("bottom");
});
