/**
 * Scene look effects in the runtime (B-034a colour grade; later shadow and haze).
 *
 * INDEX
 *   openWhiteSprite   one opaque white PNG sprite on a transparent stage
 *   rgbaAt            premultiplied WebGL pixel at stage fractions
 */
import { test, expect } from "playwright/test";
import { bootEditor } from "./helpers.js";
import { normaliseGrade, gradeFactors, hazeUniform } from "../../src/runtime/scene-look.js";
import { hazeDepth } from "../../src/guides/depth-order.js";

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

test("haze maths: depth from the ground scale, amount = strength × depth", () => {
  expect(hazeDepth(100, 100)).toBe(0);
  expect(hazeDepth(25, 100)).toBe(0.75);
  expect(hazeDepth(-Infinity, 100)).toBe(1); // above the horizon
  expect(hazeDepth(50, 0)).toBeNull();
  expect(hazeUniform({ color: "#ff0000", strength: 0.5 }, null)).toEqual([1, 0, 0, 0.5]);
  expect(hazeUniform({ color: "#ff0000", strength: 0.5 }, 0.5)).toEqual([1, 0, 0, 0.25]);
  expect(hazeUniform({ color: "#ff0000", strength: 0.5 }, 0)).toBeNull();
});

test("depth haze fades toward its colour without moving the backdrop into WebGL", async ({ page }) => {
  // The saved depth is from another perspective; the editor has no solved guides here,
  // so it clears the depth and the haze uses its strength alone (amount 0.5).
  await openWhiteSprite(page, { haze: { color: "#ffffff", strength: 0.5 }, hazeDepth: 0.5 });
  await expect.poll(async () => near(await rgbaAt(page, 0.5, 0.5), [192, 224, 160, 255])).toBe(true);
  expect(await rgbaAt(page, 0.05, 0.05)).toEqual([0, 0, 0, 0]);
  expect(await page.evaluate(() => {
    const v = window.__spineViewer;
    return v.elements.setHaze(v.activeId, { color: "#000000", strength: 0.75 });
  })).toBe(true);
  // amount 0.75 toward black: a quarter of the tint.
  expect(near(await rgbaAt(page, 0.5, 0.5), [32, 48, 16, 255])).toBe(true);
  const saved = await page.evaluate(async () => (await window.__spineViewer.scenes.fileObject()).state.sprites[0]);
  expect(saved.haze).toEqual({ color: "#000000", strength: 0.75 });
  expect(saved.hazeDepth).toBeUndefined();
  await page.evaluate(() => {
    const v = window.__spineViewer;
    v.elements.setHaze(v.activeId, null);
  });
  expect(near(await rgbaAt(page, 0.5, 0.5), [128, 192, 64, 255])).toBe(true);
});

test("the perspective tool gives farther sprites a larger haze depth", async ({ page }) => {
  await bootEditor(page);
  const ids = await page.evaluate(() => {
    const v = window.__spineViewer;
    for (const s of v.sprites()) v.removeSprite(s.id);
    return [v.addSprite("samples/sample.png").id, v.addSprite("samples/sample.png").id];
  });
  await page.waitForFunction(() => window.__spineViewer.players.every((p) => p.skeleton && p.layoutConfig?.fw != null));
  await page.evaluate(() => window.__spineViewer.perspective.setGuides({ elements: [
    { id: "near", type: "post", foot: { u: .4, v: .8 }, head: { u: .4, v: .5 }, heightCm: 182.88 },
    { id: "far", type: "post", foot: { u: .6, v: .58 }, head: { u: .6, v: .46 }, heightCm: 182.88 },
  ] }));
  await expect.poll(() => page.evaluate(() => window.__spineViewer.perspective.solved?.status)).toBe("absolute");
  await page.evaluate((ids) => {
    const v = window.__spineViewer, c = v.activeCanvas;
    for (const id of ids) v.elements.setHaze(id, { color: "#ffffff", strength: 1 });
    v.perspective.placeSpriteFeet(ids[0], c.clientWidth * 0.4, c.clientHeight * 0.95);
    v.perspective.placeSpriteFeet(ids[1], c.clientWidth * 0.6, c.clientHeight * 0.7);
  }, ids);
  const depths = await page.evaluate(async () => (await window.__spineViewer.scenes.fileObject()).state.sprites.map((s) => s.hazeDepth));
  expect(depths[0]).toBeGreaterThanOrEqual(0);
  expect(depths[1]).toBeGreaterThan(depths[0]);
  expect(depths[1]).toBeLessThan(1);
});

test("an offline wallpaper uses the saved haze depth", async ({ page, request }, info) => {
  const name = `B-036a haze ${info.retry}`;
  const sprite = { ...SPRITE, haze: { color: "#ffffff", strength: 0.5 }, hazeDepth: 0.5 };
  await page.goto("/");
  const res = await request.post("/api/export", { data: { name, scene: { sprites: [sprite], bg: { mode: "transparent", color: "#000000" } } } });
  expect(res.ok()).toBe(true);
  const dir = `/.fixtures/exports/${encodeURIComponent(name)}/`;
  await page.route("**/*", (route) => new URL(route.request().url()).pathname.startsWith(dir) ? route.continue() : route.abort());
  await page.goto(`${dir}index.html`);
  await page.waitForFunction(() => window.__lwpg?.ready);
  expect(await page.evaluate(() => window.__lwpg.stage.drawOrder()[0].haze)).toEqual([1, 1, 1, 0.25]);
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
