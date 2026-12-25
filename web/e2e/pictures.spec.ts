import { expect, test, type Page } from "@playwright/test";
import { dropMany, open, settled, tile } from "./helpers";

/** Prints screenshots into the log, small enough to be read from there, when PICTURES is set. For looking, not for passing. */
test.skip(!process.env.PICTURES, "only when asked for");
test.describe.configure({ mode: "default" });
const SIZES = { phone: [390, 844], tablet: [820, 1180], laptop: [1440, 900] } as const;

async function snap(page: Page, name: string): Promise<void> {
  if (process.env.PICTURES !== "all" && !name.match(process.env.PICTURES!)) return;
  await page.waitForTimeout(420);
  for (const quality of [72, 58, 44, 30]) { const b = await page.screenshot({ type: "jpeg", quality, scale: "css" }); if (b.length < 60_000 || quality === 30) { console.log(`PICTURE ${name}\n${b.toString("base64")}`); return; } }
}

for (const [size, [width, height]] of Object.entries(SIZES)) for (const colorScheme of ["dark", "light"] as const) {
  test(`${size} ${colorScheme}`, async ({ browser }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({ viewport: { width, height }, colorScheme, hasTouch: size !== "laptop", locale: "en-GB", timezoneId: "Asia/Kolkata" });
    const page = await context.newPage(), n = (x: string) => `${size}-${colorScheme}-${x}`, wide = size === "laptop", most = (size === "phone" && colorScheme === "dark") || (wide && colorScheme === "light");
    await page.goto("http://localhost:4174/");
    await expect(page.getByTestId("welcome")).toBeVisible();
    if (size !== "tablet") await snap(page, n("00-welcome"));
    await open(page, undefined, "http://localhost:4174/");
    await settled(page);
    await page.waitForTimeout(1300);
    await snap(page, n("01-grid"));
    if (!wide) { await page.getByTestId("open-rail").click(); await snap(page, n("02-rail")); await page.getByTestId("shut").click({ position: { x: 10, y: 200 } }); await page.waitForTimeout(350); }
    await page.getByTestId("open-view").click(); await snap(page, n("03-view")); await page.keyboard.press("Escape"); await page.waitForTimeout(350);
    if (most) { await page.getByTestId("readout").click(); await snap(page, n("04-details")); await page.keyboard.press("Escape"); await page.waitForTimeout(350); }
    await page.keyboard.press("-"); await page.waitForTimeout(400); await settled(page); if (most) await snap(page, n("05-small"));
    for (let i = 0; i < 3; i++) await page.keyboard.press("-");
    await page.waitForTimeout(900); await snap(page, n("06-years"));
    for (let i = 0; i < 5; i++) await page.keyboard.press("+");
    await page.waitForTimeout(700); await settled(page); if (most) await snap(page, n("07-large"));
    await page.keyboard.press("-"); await page.waitForTimeout(400);
    if (most) {
      const b = (await page.getByRole("slider", { name: "Timeline" }).boundingBox())!;
      await page.getByTestId("grid").evaluate((e) => (e.scrollTop = 260)); await page.waitForTimeout(80);
      const y = wide ? 300 : (await page.locator(".timeline-now").boundingBox())!.y + 24;
      await page.mouse.move(b.x + b.width - 12, y); await page.mouse.down(); await page.mouse.move(b.x + b.width - 12, y + 160, { steps: 5 }); await snap(page, n("08-timeline")); await page.mouse.up(); await page.mouse.move(300, 300);
      await page.getByTestId("grid").evaluate((e) => (e.scrollTop = 0)); await settled(page);
    }
    await page.locator('.tile[data-i="2"]').focus(); await page.keyboard.press("Space"); await page.keyboard.press("ArrowRight"); await page.keyboard.press("Space"); await page.keyboard.press("ArrowRight"); await page.keyboard.press("Space");
    await snap(page, n("09-chosen"));
    await page.getByTestId("more").click(); await snap(page, n("10-actions"));
    await page.getByTestId("act-convert").click(); await page.waitForTimeout(700); if (most) await snap(page, n("11-convert"));
    await page.locator(".op-back").click(); await page.getByTestId("act-rename").click(); await snap(page, n("12-rename"));
    await page.locator(".op-back").click(); await page.getByTestId("act-zip").click(); await page.getByTestId("zip-password").fill("monsoon"); if (most) await snap(page, n("13-zip"));
    await page.getByTestId("go").click(); await expect(page.getByTestId("done")).toBeVisible(); if (most) await snap(page, n("14-done"));
    await page.keyboard.press("Escape"); await page.waitForTimeout(350); await page.getByTestId("clear").click(); await page.waitForTimeout(350);
    if (most) { await page.keyboard.press("/"); await page.keyboard.type("goa november"); await page.waitForTimeout(300); await snap(page, n("15-search")); await page.keyboard.press("Escape"); await page.waitForTimeout(300); }
    await page.getByTestId("grid").evaluate((e) => (e.scrollTop = 0)); await settled(page);
    await tile(page, "ridge").click(); await expect(page.getByTestId("photo")).toBeVisible(); await page.waitForTimeout(700);
    await snap(page, n("16-viewer"));
    await page.getByTestId("viewer-info").click(); await snap(page, n("17-info")); await page.keyboard.press("Escape"); await page.waitForTimeout(350);
    if (most) { await page.getByTestId("viewer-more").click(); await snap(page, n("18-viewer-actions")); await page.keyboard.press("Escape"); await page.waitForTimeout(350); }
    if (colorScheme === "dark" || most) {
      await page.getByTestId("viewer-edit").click(); await expect(page.getByTestId("editor-canvas")).toHaveAttribute("data-drawn", /\d/);
      await page.getByTestId("tone-exposure").fill("20"); await snap(page, n("19-light"));
      await page.getByTestId("group-crop").click(); await page.getByRole("radio", { name: "3:2" }).click(); await snap(page, n("20-crop"));
      if (size !== "tablet") {
        await page.getByTestId("group-looks").click(); await page.getByTestId("look-warm").click(); await snap(page, n("21-looks"));
        await page.getByTestId("group-draw").click(); const c = (await page.getByTestId("editor-over").boundingBox())!;
        await page.getByTestId("draw-ring").click(); await page.mouse.move(c.x + c.width * 0.3, c.y + c.height * 0.2); await page.mouse.down(); await page.mouse.move(c.x + c.width * 0.7, c.y + c.height * 0.6, { steps: 4 }); await page.mouse.up();
        await snap(page, n("22-draw")); await page.getByTestId("editor-save").click(); await snap(page, n("23-save"));
      }
      await page.waitForTimeout(500); await page.getByTestId("editor-close").click(); await page.getByTestId("throw-away").click();
    }
    await page.getByTestId("close-viewer").click(); await expect(page.getByTestId("viewer")).toHaveCount(0);
    if (size !== "tablet") { if (!wide) { await page.getByTestId("open-rail").click(); await page.waitForTimeout(350); } await page.getByTestId("rail-library").click(); await snap(page, n("24-library")); }
    await context.close();
  });
}

for (const size of ["phone", "laptop"] as const) test(`${size} with ten thousand`, async ({ browser }) => {
  test.setTimeout(150_000);
  const [width, height] = SIZES[size], page = await (await browser.newContext({ viewport: { width, height }, colorScheme: "dark", hasTouch: size === "phone", timezoneId: "Asia/Kolkata" })).newPage();
  await page.goto("http://localhost:4174/");
  await expect(page.getByTestId("welcome")).toBeVisible();
  await dropMany(page, 10000);
  await settled(page, 90_000);
  await snap(page, `${size}-many-grid`);
  for (let i = 0; i < 3; i++) { await page.keyboard.press("-"); await page.waitForTimeout(350); }
  await settled(page); await snap(page, `${size}-many-stamps`);
  await page.keyboard.press("-"); await page.waitForTimeout(1500); await snap(page, `${size}-many-years`);
});
