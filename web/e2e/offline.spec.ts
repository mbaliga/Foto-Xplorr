import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { FIXTURES, PICTURES, settled, tile } from "./helpers";

test("works with no network after the first visit, HEIC included", async ({ page, context }) => {
  await page.goto("./");
  await page.evaluate(async () => {
    const r = await navigator.serviceWorker.ready;
    r.active!.postMessage("fetch the rest");
    const large = async () => { for (const k of await caches.keys()) if ((await (await caches.open(k)).keys()).some((q) => /wasm-bundle/.test(q.url))) return true; return false; };
    for (let i = 0; i < 100 && !(await large()); i++) await new Promise((f) => setTimeout(f, 100));
  });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await page.getByTestId("file-input").setInputFiles([join(PICTURES, "wood.jpg"), join(FIXTURES, "photo.heic")]);
  await settled(page);
  await tile(page, "wood").click();
  await page.getByTestId("viewer-edit").click();
  await expect(page.getByTestId("editor-canvas")).toHaveAttribute("data-drawn", /\d/);
});
