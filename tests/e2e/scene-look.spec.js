/**
 * Scene look effects in the runtime (B-034a colour grade; later shadow and haze).
 *
 * INDEX
 *   openWhiteSprite   one opaque white PNG sprite on a transparent stage
 *   rgbaAt            premultiplied WebGL pixel at stage fractions
 */
import { test, expect } from "playwright/test";
import { bootEditor } from "./helpers.js";
import { normaliseGrade, gradeFactors } from "../../src/runtime/scene-look.js";

const SPRITE = { characterId: "samples/sample.png", x: 0.5, y: 0.5, fw: 0.3, fh: 0.3, tint: "#80c040" };

/** In: page, extra sprite settings. Out: resolves once the sprite is loaded.
 * Why: a white texture makes the multiplied colour exact. */
async function openWhiteSprite(page, settings = {}) {
  await page.route("**/sample.png", async (route) => {
    const png = await page.evaluate(() => {
      const c = document.createElement("canvas");
      const ctx = c.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, c.height);
      return c.toDataURL().split(",")[1];
    });
    await route.fulfill({ contentType: "image/png", body: Buffer.from(png, "base64") });
  });
  await bootEditor(page);
  await page.evaluate(async (sprite) => {
    const { scenes } = window.__spineViewer;
    const file = await scenes.fileObject();
    await scenes.addFromFile({ ...file, name: "Scene look", background: null, state: { sprites: [sprite], bg: { mode: "transparent", color: "#000000" } } });
  }, { ...SPRITE, ...settings });
  await page.waitForFunction(() => window.__spineViewer.players[0]?.skeleton);
}

/** In: page, x, y stage fractions. Out: [r, g, b, a]. */
function rgbaAt(page, x, y) {
  return page.evaluate(({ x, y }) => {
    const { stage, activeCanvas } = window.__spineViewer;
    stage.renderOnce();
    const gl = activeCanvas.getContext("webgl");
    const px = new Uint8Array(4);
    gl.readPixels(Math.floor(x * gl.drawingBufferWidth), gl.drawingBufferHeight - 1 - Math.floor(y * gl.drawingBufferHeight), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return [...px];
  }, { x, y });
}

const near = (a, b, tol = 1) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

test("normaliseGrade: off when strength is 0 or the colour is junk; clamps strength", () => {
  expect(normaliseGrade({ color: "#FF0000", strength: 0 })).toBeNull();
  expect(normaliseGrade({ color: "red", strength: 1 })).toBeNull();
  expect(normaliseGrade({ color: "#FF0000", strength: 3 })).toEqual({ color: "#ff0000", strength: 1 });
  expect(gradeFactors({ color: "#ff0000", strength: 0.5 })).toEqual([1, 0.5, 0.5]);
  expect(gradeFactors(null)).toEqual([1, 1, 1]);
});

test("colour grade multiplies on top of the tint, saves, reloads and resets", async ({ page }) => {
  await openWhiteSprite(page);
  await expect.poll(async () => near(await rgbaAt(page, 0.5, 0.5), [128, 192, 64, 255])).toBe(true);
  expect(await page.evaluate(() => {
    const v = window.__spineViewer;
    return v.elements.setGrade(v.activeId, { color: "#ff0000", strength: 0.5 });
  })).toBe(true);
  // tint × (1 − 0.5 + 0.5 × light): green and blue halve, red stays.
  expect(near(await rgbaAt(page, 0.5, 0.5), [128, 96, 32, 255])).toBe(true);
  const saved = () => page.evaluate(async () => (await window.__spineViewer.scenes.fileObject()).state.sprites[0]);
  expect((await saved()).grade).toEqual({ color: "#ff0000", strength: 0.5 });
  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.players[0]?.skeleton);
  await expect.poll(async () => near(await rgbaAt(page, 0.5, 0.5), [128, 96, 32, 255])).toBe(true);
  await page.locator("#reset-edits-btn").click();
  expect((await saved()).grade).toBeUndefined();
});
