/**
 * B-056: right-panel sections and the configurer's menus are native <details>
 * (PLACEHOLDER: not designed). Right-panel sections start open and are view-only; configurer
 * menus follow Q3 (owner 2026-12-16): Animations and Parts start open, the rest collapsed, and
 * the open/closed choice is remembered for the browser session.
 *
 * INDEX
 *   menuStates  the visible configurer menus' open state
 *   Tests: right-panel sections collapse and reopen open after a reload; configurer menu
 *     defaults and session memory (view switch, reload, new tab).
 */
import { test, expect } from "playwright/test";
import { bootEditor, showBackgroundPanel, ASSET_VIEW } from "./helpers.js";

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

/** In: the Asset view. Out: { toolId: open } of the visible configurer menus. */
const menuStates = (view) => view.locator("details[data-viewer-tool]").evaluateAll((nodes) =>
  Object.fromEntries(nodes.filter((node) => node.checkVisibility()).map((node) => [node.dataset.viewerTool, node.open])));

test("Q3: Animations and Parts start open, the rest collapsed; the choice is kept for the session", async ({ page, context }) => {
  await bootEditor(page);
  const view = page.locator(ASSET_VIEW);
  await page.locator("#asset-configurer-btn").click();
  await expect(view.locator('[data-viewer-tool="parts"]')).toBeVisible();
  const defaults = await menuStates(view);
  expect(defaults).toMatchObject({ animations: true, parts: true, hitboxes: false, actions: false, colour: false });
  expect(Object.entries(defaults).filter(([, open]) => open).map(([id]) => id).sort()).toEqual(["animations", "parts"]);

  await view.locator('[data-viewer-tool="animations"] > summary').click();
  await view.locator('[data-viewer-tool="hitboxes"] > summary').click();
  await expect(view.locator("[data-viewer-animation]")).toBeHidden();
  await page.locator("#view-scene").click();
  await expect(view).toBeHidden();

  // Back in the Asset view, and after a reload in the same tab (same session), the choice stays.
  await page.locator("#asset-configurer-btn").click();
  expect(await menuStates(view)).toMatchObject({ animations: false, hitboxes: true, parts: true });
  await page.locator("#view-scene").click();
  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton);
  await page.locator("#asset-configurer-btn").click();
  await expect(view.locator('[data-viewer-tool="parts"]')).toBeVisible();
  expect(await menuStates(view)).toMatchObject({ animations: false, hitboxes: true, parts: true });

  // A new tab is a new session: the defaults again.
  const other = await context.newPage();
  await bootEditor(other);
  await other.locator("#asset-configurer-btn").click();
  const otherView = other.locator(ASSET_VIEW);
  await expect(otherView.locator('[data-viewer-tool="parts"]')).toBeVisible();
  expect(await menuStates(otherView)).toMatchObject({ animations: true, hitboxes: false, parts: true });
});
