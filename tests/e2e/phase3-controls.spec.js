/**
 * Phase 3 panel controls (B-031b slider/number, B-032b, B-033b, B-034b–B-036b)
 * through the real right-panel inputs.
 *
 * INDEX
 *   savedState       the current scene file's state (sprites and bg)
 *   activeSaved      the saved record of the active sprite
 *   Tests: Quick edit blend + rotation (lock refuses, reload shows values, edit box
 *     turns); Scene look grade, haze and shadow; auto-match button; backdrop image
 *     adjustments and stage drag.
 */
import { test } from "playwright/test";
import { bootEditor, expect, showBackgroundPanel } from "./helpers.js";

/** In: page. Out: promise of the scene file's state. Why: check what is saved. */
const savedState = (page) => page.evaluate(async () => (await window.__spineViewer.scenes.fileObject()).state);

/** In: page. Out: promise of the active sprite's saved record.
 * Why: the scene file stores sprites in stage order; match the active one by position. */
async function activeSaved(page) {
  return page.evaluate(async () => {
    const v = window.__spineViewer;
    const index = v.sprites().findIndex((s) => s.id === v.activeId);
    return (await v.scenes.fileObject()).state.sprites[index];
  });
}

test("Quick edit: blend mode and rotation slider/number save; a locked sprite refuses rotation", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#blend-select").selectOption("multiply");
  await expect.poll(async () => (await activeSaved(page)).blendMode).toBe("multiply");

  await page.locator("#rotation-range").fill("30");
  await expect.poll(async () => (await activeSaved(page)).rotation).toBe(30);
  await expect(page.locator("#rotation-number")).toHaveValue("30");
  await page.locator("#rotation-number").fill("-45");
  await page.locator("#rotation-number").press("Enter");
  await expect.poll(async () => (await activeSaved(page)).rotation).toBe(-45);
  await expect(page.locator("#rotation-range")).toHaveValue("-45");

  // Locked: the runtime refuses; the inputs show the real angle again.
  const id = await page.evaluate(() => window.__spineViewer.activeId);
  await page.evaluate((sid) => window.__spineViewer.elements.setLocked(sid, true), id);
  await page.locator("#rotation-range").fill("90");
  await expect(page.locator("#rotation-range")).toHaveValue("-45");
  expect((await activeSaved(page)).rotation).toBe(-45);
  await page.evaluate((sid) => window.__spineViewer.elements.setLocked(sid, false), id);

  // Reload: the controls show the saved values.
  await page.reload();
  await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);
  await expect(page.locator("#blend-select")).toHaveValue("multiply");
  await expect(page.locator("#rotation-range")).toHaveValue("-45");
  await expect(page.locator("#rotation-number")).toHaveValue("-45");
});

test("Scene look: light, haze and shadow controls save per sprite and switch off", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#look-grade-color").evaluate((el) => { el.value = "#ff8000"; el.dispatchEvent(new Event("input")); });
  await page.locator("#look-grade-range").fill("40");
  await expect.poll(async () => (await activeSaved(page)).grade).toEqual({ color: "#ff8000", strength: 0.4 });
  await expect(page.locator("#look-grade-value")).toHaveText("40%");

  await page.locator("#look-haze-color").evaluate((el) => { el.value = "#8090a0"; el.dispatchEvent(new Event("input")); });
  await page.locator("#look-haze-range").fill("25");
  await expect.poll(async () => (await activeSaved(page)).haze).toEqual({ color: "#8090a0", strength: 0.25 });

  await expect(page.locator("#look-shadow-options")).toBeHidden();
  await page.locator("#look-shadow-check").check();
  await expect(page.locator("#look-shadow-options")).toBeVisible();
  await expect.poll(async () => (await activeSaved(page)).shadow).toEqual({ size: 1, softness: 0.5, darkness: 0.5, offset: 0, direction: 0 });
  await page.locator("#look-shadow-size-range").fill("150");
  await page.locator("#look-shadow-direction-range").fill("90");
  await expect.poll(async () => (await activeSaved(page)).shadow).toEqual({ size: 1.5, softness: 0.5, darkness: 0.5, offset: 0, direction: 90 });

  // Reload shows the values; strength 0 and unchecking switch the effects off.
  await page.reload();
  await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);
  await expect(page.locator("#look-grade-range")).toHaveValue("40");
  await expect(page.locator("#look-grade-color")).toHaveValue("#ff8000");
  await expect(page.locator("#look-shadow-check")).toBeChecked();
  await expect(page.locator("#look-shadow-size-range")).toHaveValue("150");
  await page.locator("#look-grade-range").fill("0");
  await page.locator("#look-shadow-check").uncheck();
  await expect.poll(async () => {
    const s = await activeSaved(page);
    return [s.grade ?? null, s.shadow ?? null];
  }).toEqual([null, null]);
  await expect(page.locator("#look-shadow-options")).toBeHidden();
  // The colour input keeps the last colour for the next time.
  await expect(page.locator("#look-grade-color")).toHaveValue("#ff8000");
});

test("Background mode: backdrop image adjustments, stage drag, hidden for solid colours", async ({ page }) => {
  await bootEditor(page);
  await showBackgroundPanel(page);
  const section = page.locator("#backdrop-adjust-section");
  await expect(section).toBeHidden();
  await page.locator("#background-select").selectOption("anime:bg-street.jpg");
  await expect(section).toBeVisible();

  await page.locator("#bg-brightness-range").fill("150");
  await page.locator("#bg-scale-range").fill("200");
  await page.locator("#bg-rotation-range").fill("10");
  await expect.poll(async () => (await savedState(page)).bg.adjust).toMatchObject({ brightness: 1.5, scale: 2, rotation: 10, x: 0, y: 0 });
  await expect(page.locator("#bg-scale-value")).toHaveText("200%");

  // Edit mode + background mode: a drag on the stage moves the backdrop, not the sprite.
  const spriteBefore = await activeSaved(page);
  await page.locator("#edit-btn").click();
  const box = await page.locator("#stage-canvas").boundingBox();
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + box.width * 0.05, from.y + box.height * 0.05, { steps: 2 });
  await page.mouse.move(from.x + box.width * 0.1, from.y + box.height * 0.1, { steps: 2 });
  await page.mouse.up();
  const adjust = (await savedState(page)).bg.adjust;
  expect(adjust.x).toBeCloseTo(0.1, 1);
  expect(adjust.y).toBeCloseTo(0.1, 1);
  expect((await activeSaved(page)).x).toBe(spriteBefore.x);
  await expect(page.locator("#bg-x-range")).toHaveValue(String(Math.round(adjust.x * 100)));

  // Asset mode again: the same drag moves the sprite and leaves the backdrop.
  await page.locator("#mode-asset").click();
  const spriteAt = await page.evaluate(() => window.__spineViewer.activeCenter);
  const start = { x: box.x + spriteAt.x, y: box.y + spriteAt.y };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 20, start.y, { steps: 2 });
  await page.mouse.move(start.x + 40, start.y, { steps: 2 });
  await page.mouse.up();
  expect((await savedState(page)).bg.adjust).toEqual(adjust);
  expect((await activeSaved(page)).x).not.toBe(spriteBefore.x);

  // Nothing selected: the panel shows the background, but only the Background switch
  // unlocks the backdrop (owner 2026-12-15), so a drag on the empty stage moves nothing.
  await page.locator("#reset-btn").click();
  await expect(page.locator("#appearance-mode")).toBeHidden();
  await expect(section).toBeVisible();
  if ((await page.locator("#edit-btn").getAttribute("aria-pressed")) === "false") await page.locator("#edit-btn").click();
  const cleared = (await savedState(page)).bg.adjust;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + box.width * 0.1, from.y + box.height * 0.1, { steps: 4 });
  await page.mouse.up();
  expect((await savedState(page)).bg.adjust).toEqual(cleared);

  // A solid colour has nothing to adjust.
  await page.locator("#background-select").selectOption("#ffffff");
  await expect(section).toBeHidden();
});

test("Scene look: the auto-match button sets tint and light from a solid backdrop, once", async ({ page }) => {
  await bootEditor(page);
  await showBackgroundPanel(page);
  await page.locator("#background-color").evaluate((el) => { el.value = "#336699"; el.dispatchEvent(new Event("input")); });
  await expect.poll(() => page.evaluate(() => window.__spineViewer.background.state.color)).toBe("#336699");
  await page.locator("#mode-asset").click();
  await page.locator("#look-auto-match").click();
  await expect(page.locator("#tint-color")).toHaveValue("#ccd9e6");
  await expect(page.locator("#look-grade-color")).toHaveValue("#55aaff");
  await expect(page.locator("#look-grade-range")).toHaveValue("35");
  expect((await activeSaved(page)).grade).toEqual({ color: "#55aaff", strength: 0.35 });
  // Nothing stays live: a manual edit afterwards is kept.
  await page.locator("#look-grade-range").fill("10");
  await expect.poll(async () => (await activeSaved(page)).grade?.strength).toBe(0.1);
});

test("rotation from the panel turns the edit box", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#edit-btn").click();
  await page.locator("#rotation-range").fill("20");
  const id = await page.evaluate(() => window.__spineViewer.activeId);
  await expect(page.locator(`.edit-overlay[data-sprite-id="${id}"]`)).toHaveCSS("transform", /matrix\(0\.93/);
});
