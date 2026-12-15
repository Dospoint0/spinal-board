/**
 * "No AI-generated assets" disclaimer dialog (src/editor/chrome/site-chrome.js).
 *
 * The suite-wide storageState (playwright.config.mjs) marks the dialog as
 * seen so it never blocks the other specs; here it starts from an empty
 * storage state, like a first-time visitor, at a wide viewport.
 */
import { test, expect } from "playwright/test";
import { bootEditor } from "./helpers.js";

// Wide viewport: Credits and Theme stay in the top bar (at 1280 px they are in the
// B-067 "More" menu, covered by editor-layout.spec.js).
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1920, height: 1080 } });

test("disclaimer shows once, closes, and reopens from Credits", async ({ page }) => {
  await bootEditor(page);
  const dialog = page.locator("#disclaimer-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("No AI-generated assets");
  await expect(page.locator("#disclaimer-ok")).toBeFocused();

  await page.click("#disclaimer-ok");
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("spinalBoard.disclaimerSeen"))).toBe("1");

  // Second visit: not shown again.
  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton);
  await expect(dialog).toBeHidden();

  // Reopen from the Credits dialog; Esc closes it again.
  await page.click("#credits-btn");
  await expect(page.locator("#credits-dialog")).toBeVisible();
  await page.click("#credits-disclaimer-btn");
  await expect(dialog).toBeVisible();
  await expect(page.locator("#credits-dialog")).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // "See full credits" swaps back to the Credits dialog.
  await page.click("#credits-btn");
  await page.click("#credits-disclaimer-btn");
  await page.click("#disclaimer-credits");
  await expect(dialog).toBeHidden();
  await expect(page.locator("#credits-dialog")).toBeVisible();
});

test("theme toggle switches crimson <-> pastel and persists", async ({ page }) => {
  await bootEditor(page);
  await page.click("#disclaimer-ok");
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  expect(await theme()).toBe("crimson");
  await expect(page.locator("#theme-toggle")).toHaveText("Theme: crimson");
  await page.click("#theme-toggle");
  expect(await theme()).toBe("pastel");
  await expect(page.locator("#theme-toggle")).toHaveText("Theme: pastel");
  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton);
  expect(await theme()).toBe("pastel");
});
