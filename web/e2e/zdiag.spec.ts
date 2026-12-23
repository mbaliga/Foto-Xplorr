import { test } from "@playwright/test";
import { PICTURES } from "./helpers";

const cases: [string, { w: number; h: number; touch: boolean }, string][] = [
  ["base 390 touch", { w: 390, h: 844, touch: true }, ""], ["390 mouse", { w: 390, h: 844, touch: false }, ""], ["412 touch", { w: 412, h: 839, touch: true }, ""], ["390x800", { w: 390, h: 800, touch: true }, ""], ["820", { w: 820, h: 1180, touch: true }, ""],
  ["no timeline", { w: 390, h: 844, touch: true }, ".timeline{display:none!important}"], ["no rail", { w: 390, h: 844, touch: true }, ".room.left{display:none!important}"], ["no top/bottom", { w: 390, h: 844, touch: true }, ".room.top,.room.bottom{display:none!important}"],
  ["no controls", { w: 390, h: 844, touch: true }, ".controls{display:none!important}"], ["no contain", { w: 390, h: 844, touch: true }, ".tile{contain:none!important}"], ["no heads", { w: 390, h: 844, touch: true }, ".day-head{display:none!important}"], ["no right", { w: 390, h: 844, touch: true }, ".room.right{display:none!important}"],
];
for (const [name, c, css] of cases) test(name, async ({ browser }) => {
  test.setTimeout(40_000);
  const ctx = await browser.newContext({ viewport: { width: c.w, height: c.h }, hasTouch: c.touch, colorScheme: "dark" }), page = await ctx.newPage();
  page.on("console", (m) => console.log("page:", m.text().slice(0, 300)));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Debugger.enable");
  const urls = new Map<string, string>();
  cdp.on("Debugger.scriptParsed", (e) => urls.set(e.scriptId, e.url));
  await page.goto("http://localhost:4174/");
  if (css) await page.addStyleTag({ content: css });
  await page.getByTestId("folder-input").setInputFiles(PICTURES);
  const ok = await Promise.race([page.evaluate(async () => { for (let i = 0; i < 25; i++) await new Promise((r) => setTimeout(r, 100)); return document.querySelectorAll(".tile").length; }), new Promise<null>((r) => setTimeout(() => r(null), 9000))]);
  if (ok === null) {
    const paused = new Promise<string>((r) => { cdp.on("Debugger.paused", (e) => r(e.callFrames.slice(0, 14).map((f) => `${f.functionName}@${(urls.get(f.location.scriptId) ?? "").split("/").pop()}:${f.location.lineNumber}:${f.location.columnNumber}`).join(" < "))); setTimeout(() => r("no pause: stuck outside script"), 5000); });
    void cdp.send("Debugger.pause").catch(() => {});
    console.log(`DIAG ${name}: STUCK ${await paused}`);
  } else console.log(`DIAG ${name}: fine, ${ok} tiles`);
  void ctx.close().catch(() => {});
});
