import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { disk, fakeFolder, FIXTURES, open, PICTURES, settled, shownCount, tile } from "./helpers";

const P = (n: string) => join(PICTURES, n);
const start = async (page: Page) => {
  await fakeFolder(page, [
    { path: "wood.jpg", from: P("wood.jpg") }, { path: "city.jpg", from: P("city.jpg") }, { path: "Goa/sunset.jpg", from: P("Goa/sunset.jpg") }, { path: "Goa/city.jpg", from: P("poppy.jpg") },
    { path: "Goa/IMG_1.jpg", from: P("daisy.jpg") }, { path: "Goa/IMG_1.dng", from: join(FIXTURES, "shot.dng") }, { path: "notes.txt", text: "keep me" },
  ]);
  await page.getByTestId("open-folder").click();
  await expect.poll(() => shownCount(page)).toBe(5);
  await settled(page);
};
const pick = async (page: Page, names: string[]) => { for (const n of names) { await tile(page, n).hover(); await tile(page, n).locator("[data-pick]").click(); } };
const values = (d: Record<string, string>) => Object.values(d).sort();

test("renames in place, RAW and JPEG together, and undoes it", async ({ page }) => {
  await start(page);
  const before = await disk(page);
  await pick(page, ["IMG_1.jpg", "wood"]);
  await page.getByTestId("more").click();
  await page.getByTestId("act-rename").click();
  await page.getByTestId("rename-pattern").fill("Trip");
  await page.getByTestId("go").click();
  await expect(page.getByTestId("toast")).toContainText("3 files renamed");
  const after = await disk(page);
  expect(after["Goa/Trip.jpg"]).toBe(before["Goa/IMG_1.jpg"]);
  expect(after["Goa/Trip.dng"]).toBe(before["Goa/IMG_1.dng"]);
  expect(after["Trip.jpg"]).toBe(before["wood.jpg"]);
  expect(values(after)).toEqual(values(before));
  await page.getByTestId("toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("toast")).toContainText("back as before");
  expect(await disk(page)).toEqual(before);
});

test("moving where a name is taken keeps both", async ({ page }) => {
  await start(page);
  const before = await disk(page);
  await pick(page, ["city"]);
  const which = (await page.locator(".tile.chosen").getAttribute("data-i"))!;
  expect(which).toBeTruthy();
  await page.keyboard.press("Escape");
  await page.getByTestId("open-search").click();
  await page.getByTestId("search").fill("city -goa");
  await expect.poll(() => shownCount(page)).toBe(1);
  await page.locator(".tile").focus(); await page.keyboard.press("Space");
  await page.getByTestId("more").click();
  await page.getByTestId("act-move").click();
  await page.getByRole("button", { name: /^Goa/ }).last().click();
  await expect(page.getByTestId("toast")).toContainText("1 file moved to Goa");
  const after = await disk(page);
  expect(after["Goa/city.jpg"]).toBe(before["Goa/city.jpg"]);
  expect(after["Goa/city (2).jpg"]).toBe(before["city.jpg"]);
  expect(values(after)).toEqual(values(before));
});

test("deleting goes to the bin, and comes back", async ({ page }) => {
  await start(page);
  const before = await disk(page);
  await pick(page, ["sunset", "wood"]);
  await page.keyboard.press("Delete");
  await expect(page.getByTestId("toast")).toContainText("2 files moved to the bin");
  await expect.poll(() => shownCount(page)).toBe(3);
  const binned = await disk(page), kept = Object.keys(binned).filter((k) => k.startsWith("Fotoz bin/"));
  expect(kept.map((k) => k.split("/").slice(2).join("/")).sort()).toEqual(["Goa/sunset.jpg", "wood.jpg"]);
  expect(values(binned)).toEqual(values(before));
  await page.getByTestId("rail-library").click();
  await page.getByRole("button", { name: "Bin", exact: true }).click();
  await expect(page.locator(".bin-tile")).toHaveCount(2);
  await page.getByTestId("put-back").click();
  await expect(page.getByText("Empty.")).toBeVisible();
  expect(await disk(page)).toEqual(before);
});

test("replacing from the editor keeps the photo as it was in the bin", async ({ page }) => {
  await start(page);
  const before = await disk(page);
  await tile(page, "wood").click();
  await page.keyboard.press("e");
  await page.getByTestId("tone-exposure").fill("40");
  await page.waitForTimeout(500);
  await page.getByTestId("editor-save").click();
  await page.getByTestId("save-replace").click();
  await expect(page.getByTestId("toast")).toContainText("as it was is in the bin");
  const after = await disk(page);
  expect(after["wood.jpg"]).toBeDefined();
  expect(after["wood.jpg"]).not.toBe(before["wood.jpg"]);
  expect(Object.entries(after).find(([k]) => k.startsWith("Fotoz bin/") && k.endsWith("wood.jpg"))![1]).toBe(before["wood.jpg"]);
  expect(Object.keys(after).some((k) => k.endsWith(".fotoz"))).toBe(false);
});

test("a copy goes beside the photo; a second one gets a number", async ({ page }) => {
  await start(page);
  const before = await disk(page);
  for (let i = 0; i < 2; i++) {
    await tile(page, "sunset.jpg").click();
    await page.keyboard.press("e");
    await page.getByTestId("group-looks").click(); await page.getByTestId("look-warm").click();
    await page.getByTestId("editor-save").click(); await page.getByTestId("save-copy").click();
    await expect(page.getByTestId("toast")).toContainText("1 file saved in Holidays");
    await page.getByTestId("close-viewer").click();
    await expect(page.getByTestId("viewer")).toHaveCount(0);
  }
  const after = await disk(page);
  expect(Object.keys(after)).toEqual(expect.arrayContaining(["Goa/sunset edited.jpg", "Goa/sunset edited (2).jpg"]));
  for (const [k, v] of Object.entries(before)) expect(after[k]).toBe(v);
});

test("the folder is there again after a reload", async ({ page }) => {
  await start(page);
  await page.reload();
  // The browser's own storage answers "granted"; a real folder may want a tap first, which "Open … again" covers.
  await expect.poll(() => shownCount(page).catch(() => 0)).toBe(5);
});

test("chosen photos are gone after a reload, unless a copy is kept", async ({ page }) => {
  await open(page, [P("wood.jpg"), P("Goa/sunset.jpg")]);
  await settled(page);
  await page.reload();
  await expect(page.getByTestId("welcome")).toBeVisible();
  await page.getByTestId("file-input").setInputFiles([P("wood.jpg"), P("Goa/sunset.jpg")]);
  await page.getByTestId("rail-library").click();
  await expect(page.getByTestId("library")).toContainText("Gone when this tab closes");
  await page.getByTestId("keep").click();
  await expect(page.getByTestId("library")).toHaveCount(0);
  await page.reload();
  await expect.poll(() => shownCount(page).catch(() => 0)).toBe(2);
  await settled(page);
  await page.getByTestId("rail-library").click();
  await page.getByRole("button", { name: "Remove this copy" }).click();
  await page.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByRole("button", { name: "Remove it" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("welcome")).toBeVisible();
});
