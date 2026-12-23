import { defineConfig, devices } from "@playwright/test";

/**
 * Chrome is the one the machine has (it plays MP4, which Playwright's own Chromium doesn't); WebKit is Playwright's
 * build of the engine in Safari. Neither is a real iPhone or iPad.
 */
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  retries: 0,
  workers: process.env.CI ? 3 : 2,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:4174", trace: "off", locale: "en-GB", timezoneId: "Asia/Kolkata" },
  webServer: { command: "npm run preview", url: "http://localhost:4174", reuseExistingServer: !process.env.CI, timeout: 60_000 },
  projects: [
    { name: "chrome", testMatch: /(gallery|viewer|editor|operations|folder|offline)\.spec\.ts/, use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1280, height: 800 } } },
    { name: "webkit", testMatch: /webkit\.spec\.ts/, use: { ...devices["Desktop Safari"], viewport: { width: 1280, height: 800 } } },
    { name: "ipad", testMatch: /webkit\.spec\.ts/, use: { ...devices["iPad (gen 7)"] } },
    { name: "phone", testMatch: /touch\.spec\.ts/, use: { ...devices["Pixel 7"], channel: "chrome" } },
    { name: "zdiag", testMatch: /zdiag\.spec\.ts/, use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1280, height: 800 } } },
    { name: "pictures", testMatch: /pictures\.spec\.ts/, use: { ...devices["Desktop Chrome"], channel: "chrome" } },
  ],
});
