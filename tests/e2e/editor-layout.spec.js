/**
 * B-039: editor layout per the owner's D1/D2 answers (desktop layout).
 *
 * INDEX
 *   boxOf          bounding box of one element
 *   orderOf        left-to-right x positions of the given ids
 *   Tests: top bar groups and order; bottom strip (guides button, zoom, read-outs,
 *     shortcut help on the right, one row); appearance panel asset/background modes and the empty message;
 *     docked layers list; aspect-ratio field inside the guides panel; read-outs follow
 *     the selection, layer, aspect, sprite count and edit mode; B-045 sound toggle (♪).
 *
 * NOTES
 *   Wording in the read-outs is PLACEHOLDER (src/editor/status-strip/); the tests
 *   check that the data appears, not the exact phrasing.
 */
import { test } from "playwright/test";
import { bootEditor, expect, waitTruthy } from "./helpers.js";

/** In: page, CSS selector. Out: promise of its bounding box. Why: geometry checks. */
const boxOf = (page, sel) => page.locator(sel).boundingBox();

/** In: page, list of element ids. Out: promise of their left x values, in the given order.
 * Why: the owner specified left-to-right orders for both bars. */
const orderOf = (page, ids) => page.evaluate((list) => list.map((id) => document.getElementById(id).getBoundingClientRect().left), ids);

const isAscending = (xs) => xs.every((x, i) => i === 0 || x > xs[i - 1]);

test("top bar: scenes and stage actions on the left, output and site controls on the right", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await bootEditor(page);
  await expect(page.locator("body")).toHaveAttribute("data-layout", "desktop");
  const left = ["scenes-btn", "add-char-btn", "edit-btn", "reset-edits-btn", "reset-btn"];
  const right = ["preview-btn", "export-btn", "open-folder-btn", "theme-toggle", "sfx-toggle", "credits-btn"];
  for (const id of [...left, ...right]) await expect(page.locator(`#top-bar #${id}`)).toBeVisible();
  const xs = await orderOf(page, [...left, ...right]);
  expect(isAscending(xs)).toBe(true);
  // The two groups are pushed apart: the right group ends at the bar's right edge.
  const bar = await boxOf(page, "#top-bar");
  const credits = await boxOf(page, "#credits-btn");
  expect(bar.x + bar.width - (credits.x + credits.width)).toBeLessThan(20);
  const clear = await boxOf(page, "#reset-btn");
  const preview = await boxOf(page, "#preview-btn");
  expect(preview.x - (clear.x + clear.width)).toBeGreaterThan(100);
  await expect(page.locator("#reset-btn")).toHaveText("Clear");

  // The scenes popover opens downwards from its button in the top bar.
  const scenesBtn = await boxOf(page, "#scenes-btn");
  await page.locator("#scenes-btn").click();
  const pop = await boxOf(page, "#scenes-panel");
  expect(pop.y).toBeGreaterThanOrEqual(scenesBtn.y + scenesBtn.height);
  expect(pop.y + pop.height).toBeGreaterThan(bar.y + bar.height);
  expect(pop.y + pop.height).toBeLessThanOrEqual(1080);
});

test("bottom strip: guides button first, then zoom and the read-outs, in one row", async ({ page }) => {
  await bootEditor(page);
  const strip = page.locator("#bottom-bar");
  await expect(strip.locator("#perspective-btn")).toBeVisible();
  await expect(strip.locator("#zoom-input")).toBeVisible();
  const xs = await orderOf(page, ["perspective-btn", "zoom-input", "zoom-fit", "strip-selected", "character-count", "strip-hints"]);
  expect(isAscending(xs)).toBe(true);
  // The aspect-ratio field is not in the strip any more (it is in the guides panel).
  await expect(strip.locator("#guides-select")).toHaveCount(0);

  // B-055: the shortcut help button is last, at the strip's right end, and adds no height.
  const help = await boxOf(page, "#shortcut-help-btn");
  const stripBox = await boxOf(page, "#bottom-bar");
  expect(help.x).toBeGreaterThan((await boxOf(page, "#strip-hints")).x);
  expect(stripBox.x + stripBox.width - (help.x + help.width)).toBeLessThan(20);
  const withHelp = stripBox.height;
  await page.evaluate(() => (document.getElementById("shortcut-help-wrap").style.display = "none"));
  expect((await boxOf(page, "#bottom-bar")).height).toBe(withHelp);
  await page.evaluate(() => (document.getElementById("shortcut-help-wrap").style.display = ""));

  // A long status message shortens instead of wrapping: the stage keeps its height.
  const before = await boxOf(page, "#stage");
  const height = (await boxOf(page, "#bottom-bar")).height;
  await page.evaluate(() => (document.getElementById("status").textContent = "A very long status message ".repeat(12)));
  expect((await boxOf(page, "#bottom-bar")).height).toBe(height);
  expect((await boxOf(page, "#stage")).height).toBe(before.height);
});

test("appearance panel: asset or background with a selection; background and the empty message without", async ({ page }) => {
  await bootEditor(page);
  const sw = page.locator("#appearance-mode");
  const bg = page.locator("#background-panel");
  const asset = page.locator("#panel-content");
  const empty = page.locator("#panel-empty");

  // A selected asset opens in asset mode.
  await expect(sw).toBeVisible();
  await expect(asset).toBeVisible();
  await expect(bg).toBeHidden();
  await expect(empty).toBeHidden();
  await expect(page.locator("#mode-asset")).toHaveAttribute("aria-pressed", "true");

  // Switch to the background and back while the asset stays selected.
  const selected = await page.evaluate(() => window.__spineViewer.activeId);
  await page.locator("#mode-background").click();
  await expect(bg).toBeVisible();
  await expect(page.locator("#background-select")).toBeVisible();
  await expect(page.locator("#audio-volume")).toBeVisible();
  await expect(asset).toBeHidden();
  await expect(page.locator("#mode-background")).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => window.__spineViewer.activeId)).toBe(selected);
  await page.locator("#mode-asset").click();
  await expect(asset).toBeVisible();
  await expect(bg).toBeHidden();

  // A newly selected asset opens on the asset again.
  await page.locator("#mode-background").click();
  const before = await page.evaluate(() => window.__spineViewer.sprites().length);
  await page.evaluate(() => window.__spineViewer.addSprite("samples/sample.png"));
  await waitTruthy(page, `window.__spineViewer.sprites().length === ${before + 1}`);
  await expect.poll(() => page.evaluate(() => window.__spineViewer.activeId)).not.toBe(selected);
  await expect(asset).toBeVisible();
  await expect(bg).toBeHidden();

  // Nothing selected: the background editor plus "Select an item to begin editing".
  await page.locator("#reset-btn").click();
  await expect(page.locator("#stage-empty")).toBeVisible();
  await expect(sw).toBeHidden();
  await expect(bg).toBeVisible();
  await expect(asset).toBeHidden();
  await expect(empty).toBeVisible();
  await expect(empty).toHaveText("Select an item to begin editing");
});

test("layers list is docked below the settings and the Layers button collapses it", async ({ page }) => {
  await bootEditor(page);
  const list = page.locator("#settings-panel #layers-list");
  await expect(list).toBeVisible();
  await expect(page.locator("#layers-list .layer-name").first()).toBeVisible();
  const settings = await boxOf(page, "#panel-content");
  const dock = await boxOf(page, "#layers-dock");
  expect(dock.y).toBeGreaterThanOrEqual(settings.y + settings.height - 1);
  const panel = await boxOf(page, "#settings-panel");
  expect(dock.y + dock.height).toBeLessThanOrEqual(panel.y + panel.height + 1);

  const button = page.locator("#layers-btn");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await button.click();
  await expect(list).toBeHidden();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  // Clicking elsewhere does not change it (it is no longer a popover).
  await page.locator("#stage-canvas").click({ position: { x: 5, y: 5 } });
  await expect(list).toBeHidden();
  await button.click();
  await expect(list).toBeVisible();
  await page.locator("#stage-canvas").click({ position: { x: 5, y: 5 } });
  await expect(list).toBeVisible();
});

test("guides panel holds the aspect-ratio field under its header", async ({ page }) => {
  await bootEditor(page);
  const panel = page.locator("#perspective-panel");
  await expect(panel).toBeHidden();
  await page.locator("#perspective-btn").click();
  await expect(panel).toBeVisible();
  const field = panel.locator("#guides-select");
  await expect(field).toBeVisible();
  // Right under the header, before the perspective switch.
  const order = await page.evaluate(() => {
    const p = document.getElementById("perspective-panel");
    const kids = [...p.children];
    return { field: kids.indexOf(document.getElementById("guides-select").closest("label")), enable: kids.indexOf(document.getElementById("persp-enabled")) };
  });
  expect(order.field).toBe(1);
  expect(order.field).toBeLessThan(order.enable);

  await field.selectOption("16/9");
  await expect(page.locator("#guides-overlay")).toBeVisible();
  await expect(page.locator("#strip-aspect")).toContainText("16:9");
  // The field survives panel re-renders (perspective switch on and off).
  await page.locator("#persp-enabled").click();
  await page.locator("#persp-enabled").click();
  await expect(panel.locator("#guides-select")).toHaveValue("16/9");
});

test("read-outs follow the selection, its layer, the sprite count and the edit mode", async ({ page }) => {
  await bootEditor(page);
  const name = await page.evaluate(() => {
    const v = window.__spineViewer;
    const id = v.sprites().find((s) => s.id === v.activeId).characterId;
    return v.CHARACTERS.find((c) => c.id === id)?.name ?? id;
  });
  await expect(page.locator("#strip-selected")).toContainText(name);
  const layerName = await page.evaluate(() => window.__spineViewer.layers.list()[0].name);
  await expect(page.locator("#strip-layer")).toContainText(layerName);
  await expect(page.locator("#character-count")).toContainText("1/30");
  await expect(page.locator("#strip-aspect")).toContainText(/\d+×\d+/);

  const hints = await page.locator("#strip-hints").textContent();
  await page.locator("#edit-btn").click();
  await expect(page.locator("#strip-hints")).not.toHaveText(hints);
  await page.locator("#edit-btn").click();
  await expect(page.locator("#strip-hints")).toHaveText(hints);

  await page.evaluate(() => window.__spineViewer.addSprite("samples/sample.png"));
  await expect(page.locator("#character-count")).toContainText("2/30");
  await page.locator("#reset-btn").click();
  await expect(page.locator("#character-count")).toContainText("0/30");
  await expect(page.locator("#strip-layer")).toBeHidden();
});

test("B-045: the sound toggle shows ♪ in Press Start 2P, keeps its name and toggles aria-pressed", async ({ page }) => {
  await bootEditor(page);
  const btn = page.locator("#sfx-toggle");
  await expect(btn).toHaveText("♪");
  await expect(page.getByRole("button", { name: "Sound effects" })).toHaveCount(1);
  await expect(btn).toHaveAttribute("title", /sound effects/i);
  const font = await btn.evaluate((el) => getComputedStyle(el).fontFamily);
  expect(font).toContain("Pixel Head");
  // The glyph is drawn by the bundled font (Press Start 2P has U+266A).
  expect(await page.evaluate(async () => {
    await document.fonts.load('20px "Pixel Head"', "♪");
    return document.fonts.check('20px "Pixel Head"', "♪");
  })).toBe(true);
  const pressed = await btn.getAttribute("aria-pressed");
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", pressed === "true" ? "false" : "true");
  await expect(btn).toHaveText("♪");
  await btn.click();
  await expect(btn).toHaveAttribute("aria-pressed", pressed);
});
