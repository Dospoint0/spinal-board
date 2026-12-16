/**
 * B-056: right-panel sections and the configurer's right-side menus are native
 * <details> (PLACEHOLDER: not designed): open by default, collapsible, view-only.
 *
 * INDEX
 *   Tests: right-panel sections collapse and reopen open after a reload;
 *     configurer menus collapse, stay collapsed while the configurer is mounted, and start
 *     open again after a reload (nothing is saved).
 */
import { test, expect } from "playwright/test";
import { bootEditor, showBackgroundPanel } from "./helpers.js";

test("right-panel sections start open, collapse from their heading and are not saved", async ({ page }) => {
  await bootEditor(page);
  const assetSections = page.locator("#panel-content > details.panel-section");
  expect(await assetSections.count()).toBeGreaterThan(5);
  expect(await assetSections.evaluateAll((nodes) => nodes.every((node) => node.open))).toBe(true);

  const quickEdit = page.locator("#quick-edit-section");
  await expect(page.locator("#scale-range")).toBeVisible();
  await quickEdit.locator("summary").click();
  await expect(quickEdit).not.toHaveAttribute("open", "");
  await expect(page.locator("#scale-range")).toBeHidden();

  await showBackgroundPanel(page);
  const background = page.locator("#background-panel > details.panel-section").first();
  await background.locator("summary").click();
  await expect(page.locator("#background-select")).toBeHidden();

  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton);
  await expect(page.locator("#scale-range")).toBeVisible();
  await expect(page.locator("#quick-edit-section")).toHaveAttribute("open", "");
});

test("configurer menus start open, collapse from their heading and are not saved", async ({ page }) => {
  await bootEditor(page);
  const dialog = page.locator("#asset-configurer-dialog");
  await page.locator("#asset-configurer-btn").click();
  await expect(dialog).toBeVisible();
  const menus = dialog.locator("[data-viewer-tools] > details[data-viewer-tool]");
  await expect(menus.first()).toBeVisible();
  expect(await menus.evaluateAll((nodes) => nodes.every((node) => node.open))).toBe(true);

  const animations = dialog.locator('[data-viewer-tool="animations"]');
  await animations.locator("summary").click();
  await expect(dialog.locator("[data-viewer-animation]")).toBeHidden();
  await page.locator("#asset-configurer-close").click();
  await expect(dialog).toBeHidden();

  // The menus are reused while the configurer is mounted, so the view state stays.
  await page.locator("#asset-configurer-btn").click();
  await expect(dialog.locator("[data-viewer-animation]")).toBeHidden();
  await page.locator("#asset-configurer-close").click();

  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton);
  await page.locator("#asset-configurer-btn").click();
  await expect(dialog.locator("[data-viewer-animation]")).toBeVisible();
});
