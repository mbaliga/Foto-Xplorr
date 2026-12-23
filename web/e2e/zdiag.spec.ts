import { test, type Page } from "@playwright/test";
import { open, settled, tile } from "./helpers";

const base = "http://localhost:4174/";
async function look(page: Page, name: string, run: (step: (n: string) => void) => Promise<void>) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Debugger.enable");
  const urls = new Map<string, string>(); cdp.on("Debugger.scriptParsed", (e) => urls.set(e.scriptId, e.url));
  page.on("console", (m) => console.log("page:", m.text().slice(0, 300))); page.on("pageerror", (e) => console.log("pageerror:", e.message));
  let at = "";
  const r = await Promise.race([run((n) => { at = n; console.log(`DIAG ${name}: ${n}`); }).then(() => "done", (e) => `failed ${String(e).slice(0, 300)}`), new Promise<string>((r) => setTimeout(() => r("slow"), 20000))]);
  console.log(`DIAG ${name}: ${r} at ${at}`);
  const alive = await Promise.race([page.evaluate(() => { const v = document.querySelector(".viewer,[data-testid=viewer]"); return JSON.stringify({ room: document.querySelector(".shell")?.getAttribute("data-room"), controls: document.querySelector(".controls")?.outerHTML.replace(/<svg.*?<\/svg>/g, "").slice(0, 900), sw: document.querySelector("[role=switch]")?.matches(":checked"), v: v?.getAttribute("aria-label"), at: document.elementFromPoint(200, 460)?.outerHTML.slice(0, 200) }); }), new Promise<string>((r) => setTimeout(() => r("NO ANSWER"), 4000))]);
  console.log(`DIAG ${name}: ${alive}`);
  if (alive === "NO ANSWER") {
    const paused = new Promise<string>((r) => { cdp.on("Debugger.paused", (e) => r(e.callFrames.slice(0, 14).map((f) => `${f.functionName}@${(urls.get(f.location.scriptId) ?? "").split("/").pop()}:${f.location.lineNumber}:${f.location.columnNumber}`).join(" < "))); setTimeout(() => r("no pause"), 5000); });
    void cdp.send("Debugger.pause").catch(() => {});
    console.log(`DIAG ${name}: STUCK ${await paused}`);
  }
}
test("aside", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 412, height: 839 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2.6 })).newPage();
  await open(page, undefined, base); await settled(page);
  const c = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", p: [number, number][]) => c.send("Input.dispatchTouchEvent", { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
  const drag = async (a: [number, number], b: [number, number]) => { await send("touchStart", [a]); for (let i = 1; i <= 8; i++) { await send("touchMove", [[a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8]]); await page.waitForTimeout(16); } await send("touchEnd", []); };
  const room = async (n: string) => console.log(`DIAG viewer: ${n} ${await page.evaluate(() => { const w = window as unknown as { log?: string[] }; if (!w.log) { w.log = []; for (const t of ["pointerdown", "pointerup", "pointercancel", "popstate"]) addEventListener(t, (e) => w.log!.push(`${t}:${(e as PointerEvent).pointerId ?? ""}`), true); } const s = document.querySelector(".shell")!, r = s.querySelector(".card")!.getBoundingClientRect(); return `${s.getAttribute("data-room")} ${s.getAttribute("style")} card ${r.top}-${r.bottom} at ${document.elementFromPoint(200, 460)?.className} ${w.log.splice(0).join(",")}`; })}`);
  await look(page, "aside", async (step) => {
    const what = async (n: string) => console.log(`DIAG ${n} ${await page.evaluate(() => { const w = window as unknown as { log?: string[] }; if (!w.log) { w.log = []; for (const t of ["pointerdown", "pointerup", "pointercancel", "click", "touchstart"]) addEventListener(t, (e) => w.log!.push(`${t}:${(e.target as Element)?.className}@${(e as PointerEvent).clientX}`), true); } const r = document.querySelector(".card")!.getBoundingClientRect(); return `${document.querySelector(".shell")!.getAttribute("data-room")} card ${r.left}-${r.right} at20 ${document.elementFromPoint(20, 300)?.className} at50 ${document.elementFromPoint(50, 300)?.className} vv ${visualViewport!.scale} ${innerWidth} ${w.log.splice(0).join(",")}`; })}`);
    await what("home"); await drag([360, 420], [70, 425]); step("dragged"); await what("now"); await page.waitForTimeout(500); await what("later");
    await page.touchscreen.tap(20, 300); await page.waitForTimeout(500); await what("tapped 20");
    await page.touchscreen.tap(50, 300); await page.waitForTimeout(500); await what("tapped 50");
  });
});
