import { readdirSync, statSync } from "node:fs";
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

/** Puts test files into the browser's own storage and makes "Open a folder" hand that folder over. */
export async function fakeFolder(page: Page, files: { path: string; from?: string; text?: string }[]): Promise<void> {
  const { readFileSync } = await import("node:fs");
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
