import { test } from "@playwright/test";
import { open, settled } from "./helpers";
for (const wait of [400, 1200]) for (const mouse of [true, false]) test(`aside ${wait} ${mouse}`, async ({ page }) => {
  await open(page); await settled(page);
  const c = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", p: [number, number][]) => c.send("Input.dispatchTouchEvent", { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
  const drag = async (a: [number, number], b: [number, number]) => { await send("touchStart", [a]); for (let i = 1; i <= 8; i++) { await send("touchMove", [[a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8]]); await page.waitForTimeout(16); } await send("touchEnd", []); };
  const what = async (n: string) => console.log(`DIAG ${wait} ${mouse} ${n} ${await page.evaluate(() => { const w = window as unknown as { log?: string[] }; const t0 = Math.round(performance.now()); if (!w.log) { w.log = []; for (const t of ["pointerdown", "pointerup", "pointercancel", "click", "touchstart", "touchend", "popstate", "contextmenu"]) addEventListener(t, (e) => w.log!.push(`${t}:${(e.target as Element)?.className}@${(e as PointerEvent).clientX} ${Math.round(performance.now())}`), true); new MutationObserver(() => w.log!.push(`ROOM ${document.querySelector(".shell")!.getAttribute("data-room")} ${Math.round(performance.now())}`)).observe(document.querySelector(".shell")!, { attributeFilter: ["data-room"] }); } const r = document.querySelector(".card")!.getBoundingClientRect(); return `${t0} ${document.querySelector(".shell")!.getAttribute("data-room")} card ${r.left}-${r.right} at20 ${document.elementFromPoint(20, 300)?.className} vv ${visualViewport!.scale} ${history.length} ${w.log.splice(0).join(" | ")}`; })}`);
  await what("home"); await drag([60, 420], [340, 425]); await page.waitForTimeout(wait);
  const goa = page.locator('[data-album="folder:Goa"]'); if (mouse) await goa.click(); else await goa.tap(); await page.waitForTimeout(wait); await what("goa");
  await drag([360, 420], [70, 425]); await page.waitForTimeout(wait); await what("right");
  await page.touchscreen.tap(20, 300); await page.waitForTimeout(700); await what("tapped");
  await page.touchscreen.tap(20, 300); await page.waitForTimeout(700); await what("again");
});
