/**
 * B-056 bubble elements in the editor: the bubble panel in the context-based right
 * panel (placement, size, fill colour with Theme colour, opacity, eye, lock), bubble
 * rows in the layers list (Overlays and All), and Edit-mode stage selection, drag and
 * corner-handle resize; everything saved with the scene.
 *
 * INDEX
 *   addBubble       give the active sprite a two-line speech bubble (runtime setter)
 *   bubbleOf        the saved bubble settings of a sprite
 *   reloadEditor    reload and wait for the default skeleton
 */
import { test, expect } from "playwright/test";
import { bootEditor } from "./helpers.js";

/** In: editor page. Out: the active sprite id; it has a two-line speech bubble.
 * Why: bubble content comes from the configurer (bubbles.spec.js); here only the element matters. */
const addBubble = (page) =>
  page.evaluate(() => {
    const v = window.__spineViewer;
    v.scene.setSpriteBubble(v.activeId, { shape: "speech", theme: "comic", lines: ["One", "Two"] });
    return v.activeId;
  });

/** In: editor page, sprite id. Out: that sprite's saved bubble settings (or null). */
const bubbleOf = (page, id) => page.evaluate((key) => window.__spineViewer.scene.sprites.get(key)?.bubble ?? null, id);

/** In: editor page. Out: none; the editor is reloaded with its saved scene. */
async function reloadEditor(page) {
  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton);
}

test("selecting a bubble shows the bubble panel; its controls edit look, eye and lock and are saved", async ({ page }) => {
  await bootEditor(page);
  const id = await addBubble(page);
  await expect(page.locator("#panel-content")).toBeVisible();
  await expect(page.locator("#bubble-panel")).toBeHidden();

  expect(await page.evaluate((key) => window.__spineViewer.bubbles.select(key), id)).toBe(true);
  await expect(page.locator("#bubble-panel")).toBeVisible();
  await expect(page.locator("#panel-content")).toBeHidden();
  await expect(page.locator("#background-panel")).toBeHidden();
  await expect(page.locator("#appearance-mode")).toBeHidden();
  await expect(page.locator("#panel-empty")).toBeHidden();
  // Defaults: visible, unlocked, 1×, theme colour (reset disabled), 100 %.
  await expect(page.locator("#bubble-visible")).toBeChecked();
  await expect(page.locator("#bubble-locked")).not.toBeChecked();
  await expect(page.locator("#bubble-scale-number")).toHaveValue("1.00");
  await expect(page.locator("#bubble-colour-reset")).toBeDisabled();
  await expect(page.locator("#bubble-opacity-value")).toHaveText("100%");
  // Sections collapse like the others (native <details>).
  for (const section of ["#bubble-section", "#bubble-look-section"]) {
    await expect(page.locator(section)).toHaveAttribute("open", "");
    await page.locator(`${section} > summary`).click();
    await expect(page.locator(section)).not.toHaveAttribute("open", "");
    await page.locator(`${section} > summary`).click();
  }

  await page.locator("#bubble-scale-number").fill("2.5");
  await page.locator("#bubble-scale-number").press("Enter");
  await page.locator("#bubble-colour").fill("#3366cc");
  await page.locator("#bubble-opacity-range").fill("40");
  await expect(page.locator("#bubble-opacity-value")).toHaveText("40%");
  await page.locator("#bubble-visible").uncheck();
  await page.locator("#bubble-locked").check();
  expect(await bubbleOf(page, id)).toMatchObject({ scale: 2.5, colour: "#3366cc", opacity: 0.4, hidden: true, locked: true });
  await expect(page.locator("#bubble-colour-reset")).toBeEnabled();
  await expect(page.locator("#bubble-scale-range")).toHaveValue("2.5");
  // A locked bubble cannot be positioned or reset.
  await expect(page.locator("#bubble-place")).toBeDisabled();
  await expect(page.locator("#bubble-place-reset")).toBeDisabled();

  await reloadEditor(page);
  expect(await bubbleOf(page, id)).toMatchObject({ scale: 2.5, colour: "#3366cc", opacity: 0.4, hidden: true, locked: true });
  await page.evaluate((key) => window.__spineViewer.bubbles.select(key), id);
  await expect(page.locator("#bubble-scale-number")).toHaveValue("2.50");
  await expect(page.locator("#bubble-colour")).toHaveValue("#3366cc");
  await expect(page.locator("#bubble-visible")).not.toBeChecked();
  await expect(page.locator("#bubble-locked")).toBeChecked();

  // Theme colour goes back to the theme fill; the size slider writes the scale too.
  await page.locator("#bubble-colour-reset").click();
  await page.locator("#bubble-scale-range").fill("0.5");
  await page.locator("#bubble-locked").uncheck();
  await page.locator("#bubble-visible").check();
  const saved = await bubbleOf(page, id);
  expect(saved).not.toHaveProperty("colour");
  expect(saved).not.toHaveProperty("locked");
  expect(saved).not.toHaveProperty("hidden");
  expect(saved.scale).toBe(0.5);
  await expect(page.locator("#bubble-colour-reset")).toBeDisabled();
  await expect(page.locator("#bubble-place")).toBeEnabled();
});

test("bubble rows: one per bubble element under its sprite's layer on All and Overlays; select, eye and lock", async ({ page }) => {
  await bootEditor(page);
  const bubbleRow = (key) => page.locator(`#layers-list .bubble-item[data-bubble-id="${key}"]`);
  await expect(page.locator("#layers-list .bubble-item")).toHaveCount(0);
  const id = await addBubble(page);
  const row = bubbleRow(id);
  await expect(row).toHaveCount(1);
  // On All the row follows its sprite's row, in the sprite's layer.
  const order = await page.evaluate(() => [...document.querySelectorAll("#layers-list > .layer-item")]
    .map((r) => r.dataset.bubbleId ? `b:${r.dataset.bubbleId}` : r.dataset.spriteId ? `s:${r.dataset.spriteId}` : "layer"));
  expect(order.indexOf(`b:${id}`)).toBe(order.indexOf(`s:${id}`) + 1);
  const layer = await page.evaluate((key) => window.__spineViewer.scene.sprites.get(key).layer, id);
  await expect(row).toHaveAttribute("data-layer-id", layer);
  await expect(row.locator(".element-kind")).toHaveAttribute("aria-label", "Speech bubble");

  // Overlays lists the bubble only; Models lists the sprite only.
  await page.locator('.layers-panel-tab[data-panel="overlays"]').click();
  await expect(row).toHaveCount(1);
  await expect(page.locator(`#layers-list .element-item[data-sprite-id="${id}"]`)).toHaveCount(0);
  await page.locator('.layers-panel-tab[data-panel="models"]').click();
  await expect(row).toHaveCount(0);
  await expect(page.locator(`#layers-list .element-item[data-sprite-id="${id}"]`)).toHaveCount(1);
  await page.locator('.layers-panel-tab[data-panel="all"]').click();

  // The name selects the bubble (bubble panel); the sprite's name selects the sprite again.
  await row.locator(".element-name").click();
  await expect(page.locator("#bubble-panel")).toBeVisible();
  await expect(row).toHaveAttribute("aria-current", "true");
  await expect(page.locator(`#layers-list .element-item[data-sprite-id="${id}"]`)).not.toHaveAttribute("aria-current", "true");
  await page.locator(`#layers-list .element-item[data-sprite-id="${id}"] .element-name`).click();
  await expect(page.locator("#panel-content")).toBeVisible();
  await expect(row).not.toHaveAttribute("aria-current", "true");

  // Eye and lock set the bubble's own flags (saved); the sprite's flags stay.
  await row.locator(".element-eye").click();
  await row.locator(".element-lock").click();
  await expect(row.locator(".element-eye")).toHaveAttribute("aria-pressed", "true");
  await expect(row.locator(".element-lock")).toHaveAttribute("aria-pressed", "true");
  expect(await bubbleOf(page, id)).toMatchObject({ hidden: true, locked: true });
  expect(await page.evaluate((key) => window.__spineViewer.scene.sprites.get(key).hidden, id)).toBe(false);
  await reloadEditor(page);
  await expect(bubbleRow(id).locator(".element-eye")).toHaveAttribute("aria-pressed", "true");
  await expect(bubbleRow(id).locator(".element-lock")).toHaveAttribute("aria-pressed", "true");
  await bubbleRow(id).locator(".element-eye").click();
  await expect(bubbleRow(id)).toHaveAttribute("data-shown", "true");

  // Hidden with its sprite: the row stays, marked as not shown.
  await page.locator(`#layers-list .element-item[data-sprite-id="${id}"] .element-eye`).click();
  await expect(bubbleRow(id)).toHaveAttribute("data-shown", "false");
  await page.locator(`#layers-list .element-item[data-sprite-id="${id}"] .element-eye`).click();

  // The row moves with its sprite to another layer and goes with the bubble.
  const other = await page.evaluate((key) => {
    const s = window.__spineViewer.scene;
    s.addLayer("Second");
    const target = s.layers.find((l) => l.name === "Second").id;
    s.setSpriteLayer(key, target);
    return target;
  }, id);
  await expect(bubbleRow(id)).toHaveAttribute("data-layer-id", other);
  await page.evaluate((key) => window.__spineViewer.scene.setSpriteBubble(key, null), id);
  await expect(bubbleRow(id)).toHaveCount(0);
});

test("the bubble panel leaves for the asset panel when the sprite is selected or loses its bubble", async ({ page }) => {
  await bootEditor(page);
  const id = await addBubble(page);
  await page.evaluate((key) => window.__spineViewer.bubbles.select(key), id);
  await expect(page.locator("#bubble-panel")).toBeVisible();
  // Clicking the sprite on the stage selects the sprite itself.
  const c = await page.evaluate(() => window.__spineViewer.activeCenter);
  const box = await page.locator("#stage-canvas").boundingBox();
  await page.mouse.click(box.x + c.x, box.y + c.y);
  await expect(page.locator("#panel-content")).toBeVisible();
  await expect(page.locator("#bubble-panel")).toBeHidden();
  expect(await page.evaluate(() => window.__spineViewer.bubbles.selected)).toBeNull();

  // Positioning stops when the bubble goes away; no bubble element, no selection.
  await page.evaluate((key) => window.__spineViewer.bubbles.select(key), id);
  await page.locator("#bubble-place").click();
  await expect(page.locator(".sb-handle-body")).toBeVisible();
  await page.evaluate((key) => window.__spineViewer.scene.setSpriteBubble(key, null), id);
  await expect(page.locator("#panel-content")).toBeVisible();
  await expect(page.locator(".sb-handle-body")).toHaveCount(0);
  expect(await page.evaluate((key) => window.__spineViewer.bubbles.select(key), id)).toBe(false);
});
