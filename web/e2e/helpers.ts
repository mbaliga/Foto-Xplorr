import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";

export const PICTURES = join(import.meta.dirname, "pictures");
export const FIXTURES = join(import.meta.dirname, "..", "test", "fixtures");
export const SAMPLES = join(import.meta.dirname, "..", "..", "testdata", "formats");

export const all = (d = PICTURES): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? all(p) : /\.(jpg|mp4|webm)$/.test(n) ? [p] : []; });

/** Every address asked for during a test. Fotoz may only ever ask its own. */
export function watch(page: Page): string[] {
  const away: string[] = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (!["blob:", "data:"].includes(u.protocol) && u.origin !== "http://localhost:4174") away.push(r.url()); });
  page.on("pageerror", (e) => { throw e; });
  return away;
}

export async function open(page: Page, files: string[] | string = PICTURES, where = "./"): Promise<void> {
  await page.goto(where);
  await expect(page.getByTestId("welcome")).toBeVisible();
  // Chrome on a computer won't take a folder in a window under 400 wide, so a phone-sized one is opened wider first.
  const size = page.viewportSize(), narrow = typeof files === "string" && size && size.width < 400;
  if (narrow) await page.setViewportSize({ ...size, width: 500 });
  await page.getByTestId(typeof files === "string" ? "folder-input" : "file-input").setInputFiles(files);
  if (narrow) await page.setViewportSize(size);
  await expect(page.getByTestId("grid")).toBeVisible();
}
/** Waits until everything on screen has its picture. */
export async function settled(page: Page, reading = 15_000): Promise<void> {
  await expect.poll(() => page.locator(".tile").count()).toBeGreaterThan(0);
  await expect(page.locator("[data-reading]")).toHaveCount(0, { timeout: reading });
  await expect(page.locator(".tile.empty")).toHaveCount(0);
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>(".tile img")].every((i) => i.complete && i.naturalWidth > 0));
}
export const shownCount = async (page: Page) => Number(await page.getByTestId("grid").getAttribute("data-count"));
export const tile = (page: Page, name: string) => page.locator(`.tile[aria-label*="${name}"]`).first();

/** Drops a large made-up library on the page: a photo every hour and a half, back from December 2026. */
export async function dropMany(page: Page, many: number): Promise<void> {
  const base = ["dahlia.jpg", "Goa/sunset.jpg", "daisy.jpg", "Hills/ridge.jpg"].map((f) => readFileSync(join(PICTURES, f)).toString("base64"));
  await page.evaluate(async ({ list, many }) => {
    // The camera's facts are cut off, so the dates come from the names, as with photos sent through a chat app.
    const bodies = list.map((b) => { const u = Uint8Array.from(atob(b), (c) => c.charCodeAt(0)); let p = 2; while (u[p + 1] === 0xe1 || u[p + 1] === 0xe0) p += 2 + ((u[p + 2]! << 8) | u[p + 3]!); return new Blob([u.slice(0, 2), u.slice(p)], { type: "image/jpeg" }); });
    const d = new DataTransfer(), two = (n: number) => String(n).padStart(2, "0");
    for (let i = 0; i < many; i++) { const t = new Date(2026, 11, 20, 12, 0, -i * 5400); d.items.add(new File([bodies[i % 4]!, String(i)], `IMG_${t.getFullYear()}${two(t.getMonth() + 1)}${two(t.getDate())}_${two(t.getHours())}${two(t.getMinutes())}${two(t.getSeconds())}.jpg`, { type: "image/jpeg" })); }
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: d, bubbles: true, cancelable: true }));
  }, { list: base, many });
}

/** Puts test files into the browser's own storage and makes "Open a folder" hand that folder over. */
export async function fakeFolder(page: Page, files: { path: string; from?: string; text?: string }[]): Promise<void> {
  const data = files.map((f) => ({ path: f.path, b64: f.from ? readFileSync(f.from).toString("base64") : btoa(f.text ?? "") }));
  await page.addInitScript(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Holidays", { create: true }); });
  await page.goto("./");
  await page.evaluate(async (list) => {
    let root = await (await navigator.storage.getDirectory()).getDirectoryHandle("Holidays", { create: true });
    for (const { path, b64 } of list) {
      let d = root; const parts = path.split("/"), name = parts.pop()!;
      for (const p of parts) d = await d.getDirectoryHandle(p, { create: true });
      const w = await (await d.getFileHandle(name, { create: true })).createWritable();
      await w.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))); await w.close();
    }
  }, data);
}
/** Every file in that folder, by path, with a fingerprint of its bytes. */
export const disk = (page: Page): Promise<Record<string, string>> => page.evaluate(async () => {
  const out: Record<string, string> = {};
  const walk = async (d: FileSystemDirectoryHandle, at: string): Promise<void> => { for await (const [n, h] of (d as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) if (h.kind === "directory") await walk(h as FileSystemDirectoryHandle, `${at}${n}/`); else { const b = await (await (h as FileSystemFileHandle).getFile()).arrayBuffer(); out[at + n] = [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].slice(0, 8).map((x) => x.toString(16).padStart(2, "0")).join(""); } };
  await walk(await (await navigator.storage.getDirectory()).getDirectoryHandle("Holidays"), "");
  return out;
});
