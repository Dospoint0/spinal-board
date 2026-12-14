/**
 * Layers panel through the real UI (B-014): renaming a layer must work
 * without window.prompt, which Electron's renderer does not implement.
 */
import { test, expect } from "playwright/test";
import { bootEditor, evalIn } from "./helpers.js";

test("layer rename works without a native prompt and persists across reload", async ({ page }) => {
  await page.addInitScript(() => { window.prompt = undefined; });
  await bootEditor(page);
  const firstName = page.locator("#layers-list .layer-name").first();
  // Scoped to the rename dialog: the add-layer input has the placeholder "Layer name" too.
  const field = page.getByRole("dialog").getByRole("textbox", { name: "Layer name" });

  // Rename: surrounding spaces are trimmed.
  await page.locator("#layers-btn").click();
  await firstName.click();
  await field.fill("  Backdrop row  ", { timeout: 2000 });
  await field.press("Enter");
  await expect(firstName).toHaveText("Backdrop row");

  // The new name is saved with the scene.
  await page.reload();
  await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);
  expect(await evalIn(page, `window.__spineViewer.layers.list()[0].name`)).toBe("Backdrop row");
  await page.locator("#layers-btn").click();
  await expect(firstName).toHaveText("Backdrop row");

  // Escape cancels and keeps the old name.
  await firstName.click();
  await field.fill("Discard this");
  await field.press("Escape");
  await expect(field).toHaveCount(0);
  await expect(firstName).toHaveText("Backdrop row");

  // A blank name is ignored and keeps the old name.
  await firstName.click();
  await field.fill("   ");
  await field.press("Enter");
  await expect(field).toHaveCount(0);
  await expect(firstName).toHaveText("Backdrop row");
  expect(await evalIn(page, `window.__spineViewer.layers.list()[0].name`)).toBe("Backdrop row");
});
