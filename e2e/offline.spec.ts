import { expect, test } from "@playwright/test";
import { BUILT_PORT } from "../playwright.config";

const SITE = `http://localhost:${String(BUILT_PORT)}/`;

test("after one visit, the built app opens and plays with no network", async ({
  page,
  context,
}, info) => {
  test.skip(info.project.name !== "desktop", "The service worker is the same at every size.");
  await page.goto(SITE);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("button", { name: "Jump", exact: true })).toBeVisible();
  await page.goto(`${SITE}#play`);
  await page.reload();
  await expect(page.locator("canvas").first()).toBeVisible();
});
