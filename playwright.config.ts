import { defineConfig } from "@playwright/test";

/**
 * Not Vite's default port, and --bypass-lock below, so a dev server you
 * already run doesn't clash.
 */
const PORT = 5180;
/** The built site, for the offline test (the dev server never goes offline). */
export const BUILT_PORT = 5181;
const CI = Boolean(process.env["CI"]);
const CHROMIUM_PATH = process.env["CHROMIUM_PATH"];

/** A touch screen of this size, as a phone or tablet. */
function touch(width: number, height: number) {
  return { viewport: { width, height }, hasTouch: true, isMobile: true };
}

/**
 * Browser tests: every screen at phone, tablet and desktop sizes (e2e/).
 * Run with `npm run test:e2e`.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}/`,
    browserName: "chromium",
    deviceScaleFactor: 1,
    // On CI, keep a trace of a failed test to download from the run.
    trace: CI ? "retain-on-failure" : "off",
    // An already installed Chromium, where Playwright can't download its own
    // (some cloud sessions); unset, Playwright uses the one it installed.
    launchOptions: CHROMIUM_PATH ? { executablePath: CHROMIUM_PATH } : {},
  },
  projects: [
    { name: "phone", use: touch(390, 844) },
    { name: "phone sideways", use: touch(844, 390) },
    { name: "small phone", use: touch(320, 568) },
    { name: "small phone sideways", use: touch(568, 320) },
    { name: "tablet", use: touch(820, 1180) },
    { name: "tablet sideways", use: touch(1180, 820) },
    { name: "small window", use: { viewport: { width: 600, height: 520 } } },
    { name: "laptop", use: { viewport: { width: 1280, height: 720 } } },
    { name: "desktop", use: { viewport: { width: 1920, height: 1080 } } },
  ],
  webServer: [
    {
      command: `npx vite --port ${PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${PORT}/`,
      reuseExistingServer: !CI,
    },
    {
      command: `npx vite build --outDir test-results/built-site --emptyOutDir && npx vite preview --outDir test-results/built-site --port ${BUILT_PORT} --strictPort`,
      url: `http://localhost:${BUILT_PORT}/`,
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
  ],
});
