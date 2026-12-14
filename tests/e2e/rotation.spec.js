/**
 * B-031a: test runtime sprite rotation before wiring editor controls.
 * INDEX
 *   pixelBox   alpha bounds of the editor or wallpaper's model pixels
 *   pngSprite  scene settings for a wide, opaque crop
 */
import { test, expect } from "playwright/test";
import { bootEditor, importSceneSprites } from "./helpers.js";

/** In: editor or wallpaper page with one media sprite.
 * Out: alpha bounds in fractions of the WebGL canvas, or null before drawing.
 * Why: inspecting model settings alone doesn't test the renderer. */
function pixelBox(page) {
  return page.evaluate(() => {
    const stage = (window.__spineViewer || window.__lwpg).stage;
    stage.renderOnce();
    const gl = document.querySelector("#stage-canvas").getContext("webgl");
    if (!gl) return null;
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let left = w, right = -1, top = h, bottom = -1;
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] < 230) continue;
      const p = (i - 3) / 4, x = p % w, y = h - 1 - Math.floor(p / w);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return right < 0 ? null : { x: (left + right + 1) / (2 * w), y: (top + bottom + 1) / (2 * h), aspect: (right - left + 1) / (bottom - top + 1) };
  });
}

/** In: saved rotation degrees and whether to mirror. Out: saved PNG sprite settings.
 * Why: a wide, solid crop makes transposed pixel bounds and hit-testing easy to distinguish. */
const pngSprite = (rotation, mirror = false) => ({
  characterId: "samples/sample.png", x: mirror ? 0.7 : 0.3, y: 0.4,
  fw: 0.28, fh: 0.20, rotation, mirror,
  imageEdits: { v: 1, ops: [{ op: "crop", x: 23, y: 38, w: 50, h: 20 }] },
});

for (const mirror of [false, true]) {
  test(`a quarter turn swaps the PNG pixel and hit-test extents without moving its centre (mirror: ${mirror})`, async ({ page }) => {
    await bootEditor(page);
    await importSceneSprites(page, "Rotated PNG", [pngSprite(90, mirror)]);
    await expect.poll(() => pixelBox(page)).not.toBeNull();
    const box = await pixelBox(page);
    expect(box.aspect).toBeCloseTo(0.4, 1);
    expect(box.x).toBeCloseTo(0.3, 2);
    expect(box.y).toBeCloseTo(0.4, 2);
    const hits = await page.evaluate(() => {
      const { player, activeCanvas } = window.__spineViewer;
      const w = activeCanvas.clientWidth, h = activeCanvas.clientHeight;
      const r = player.modelRect(w, h);
      const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2, arm = (r.right - r.left) * 0.38;
      return [player.hitTest(x, y + arm, w, h), player.hitTest(x + arm, y, w, h)];
    });
    expect(hits).toEqual([true, false]);
    const saved = () => page.evaluate(async () => (await window.__spineViewer.scenes.fileObject()).state.sprites[0]);
    expect(await saved()).toMatchObject({ rotation: 90, mirror });
    await page.reload();
    await expect.poll(async () => (await pixelBox(page))?.aspect ?? 99).toBeCloseTo(0.4, 1);
    expect(await saved()).toMatchObject({ rotation: 90, mirror });
  });
}

test("rotation is clockwise after mirroring, rejects locked edits, and resets to an omitted zero", async ({ page }) => {
  await bootEditor(page);
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 80;
    canvas.height = 20;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(0, 0, 40, 20);
    ctx.fillStyle = "#00ff00";
    ctx.fillRect(40, 0, 40, 20);
    return canvas.toDataURL().split(",")[1];
  });
  await page.route("**/sample.png", (route) => route.fulfill({ contentType: "image/png", body: Buffer.from(png, "base64") }));
  await importSceneSprites(page, "Rotation direction", [{ ...pngSprite(0, true), imageEdits: undefined }]);
  await expect.poll(() => pixelBox(page)).not.toBeNull();
  const result = await page.evaluate(() => {
    const { activeCanvas: canvas, activeId, stage, player, elements } = window.__spineViewer;
    elements.setLocked(activeId, true);
    const refused = elements.setRotation(activeId, 45);
    elements.setLocked(activeId, false);
    const changed = elements.setRotation(activeId, 450);
    const rejected = elements.setRotation(activeId, "-90");
    stage.renderOnce();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const { x, y, w: bw, h: bh } = player.bounds;
    const source = { x: x + bw * 0.25, y: y + bh / 2 };
    const projected = player.worldToScreen(source.x, source.y, w, h);
    const inverse = player.screenToWorld(projected.x, projected.y, w, h);
    const gl = canvas.getContext("webgl"), rgba = new Uint8Array(4);
    const sample = (px, py) => {
      gl.readPixels(Math.floor(px * gl.drawingBufferWidth / w), gl.drawingBufferHeight - 1 - Math.floor(py * gl.drawingBufferHeight / h), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      return [...rgba];
    };
    return { refused, changed, rejected, angle: player.rotation, inverse, source,
      below: projected.y > h * 0.4, red: sample(projected.x, projected.y), green: sample(projected.x, h * 0.8 - projected.y) };
  });
  expect(result).toMatchObject({ refused: false, changed: true, rejected: false, angle: 90, below: true,
    red: [255, 0, 0, 255], green: [0, 255, 0, 255] });
  expect(result.inverse.x).toBeCloseTo(result.source.x);
  expect(result.inverse.y).toBeCloseTo(result.source.y);
  await page.locator("#reset-edits-btn").click();
  const saved = await page.evaluate(async () => (await window.__spineViewer.scenes.fileObject()).state.sprites[0]);
  expect(saved).not.toHaveProperty("rotation");
});

test("rotation changes the pixels of paused Spine 3.x and 4.x models", async ({ page }) => {
  await bootEditor(page);
  for (const characterId of ["boy37", "boy38", "hero40", "hero41", "hero42"]) {
    await importSceneSprites(page, `Rotate ${characterId}`, [{ characterId, paused: true }]);
    await page.waitForFunction(() => window.__spineViewer.player?.skeleton);
    const signatures = await page.evaluate(() => {
      const { activeId, stage, elements } = window.__spineViewer;
      stage.renderOnce();
      const original = stage.pixelSignature();
      elements.setRotation(activeId, 30);
      stage.renderOnce();
      return [original, stage.pixelSignature()];
    });
    expect(signatures[0], characterId).toBeGreaterThan(0);
    expect(signatures[1], characterId).toBeGreaterThan(0);
    expect(signatures[1], characterId).not.toBe(signatures[0]);
  }
});

test("offline wallpaper draws a rotated media sprite", async ({ page, request }, info) => {
  const name = `B-031a rotation ${info.retry}`;
  const res = await request.post("/api/export", { data: { name, scene: { sprites: [pngSprite(90)] } } });
  expect(res.ok()).toBe(true);
  const base = `/.fixtures/exports/${encodeURIComponent(name)}/`;
  await page.route("**/*", (route) => new URL(route.request().url()).pathname.startsWith(base) ? route.continue() : route.abort());
  await page.goto(`${base}index.html`);
  await page.waitForFunction(() => window.__lwpg?.ready);
  await expect.poll(async () => (await pixelBox(page))?.aspect ?? 99).toBeCloseTo(0.4, 1);
  expect((await pixelBox(page)).x).toBeCloseTo(0.3, 2);
});
