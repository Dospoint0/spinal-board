/**
 * B-021: saved PNG edits replay from source in the editor.
 *
 * INDEX
 *   editorGeometry    read aspect and center of each loaded sprite
 *   savedSprites      read sprite snapshots from the current scene file
 *   Editor tests: per-sprite replay on import/reload, invalid lists/non-PNG,
 *                 unavailable canvas replay
 */
import { test, expect } from "playwright/test";
import { bootEditor, importSceneSprites, renderedPixels } from "./helpers.js";

const PNG = "samples/sample.png";

/** In: editor page.
 * Out: array of [aspect, relative x, relative y], or null for an unloaded sprite.
 * Why: use projected bounds to detect replay without depending on its pixel buffer. */
function editorGeometry(page) {
  return page.evaluate(() => {
    const viewer = window.__spineViewer;
    if (!viewer) return [];
    const { clientWidth: w, clientHeight: h } = viewer.activeCanvas;
    return viewer.players.map((model) => {
      const r = model.modelRect(w, h);
      if (!r) return null;
      return [(r.right - r.left) / (r.bottom - r.top), (r.left + r.right) / (2 * w), (r.top + r.bottom) / (2 * h)]
        .map((n) => Number(n.toFixed(4)));
    });
  });
}

/** In: editor page after importing a scene or reloading it.
 * Out: the saved sprite snapshots.
 * Why: check the persisted edit-list format, not the raw imported settings. */
function savedSprites(page) {
  return page.evaluate(async () => (await window.__spineViewer.scenes.fileObject()).state.sprites);
}

/** In: editor page with its standard library.
 * Out: assertions for independent replay and saved scene layout on both loads.
 * Why: cropping output again, or sharing it by asset URL, must not change either sprite. */
test("B-021: scene import and reload replay PNG edits independently from source", async ({ page }) => {
  await bootEditor(page);
  const wide = { op: "crop", x: 8, y: 12, w: 48, h: 24 };
  const tall = { op: "crop", x: 32, y: 24, w: 20, h: 40 };
  const unsupported = { op: "resize", w: 20, h: 20, method: "pica" };
  const frame = { characterId: PNG, y: 0.4, fw: 0.22, fh: 0.32, scale: 0.8 };
  const sceneId = await importSceneSprites(page, "PNG replay", [
    { ...frame, x: 0.2, imageEdits: { v: 1, ops: [null, wide, { op: "rotate", quarterTurns: 0 }, unsupported] } },
    { ...frame, x: 0.5, imageEdits: { v: 1, ops: [tall] } },
    { ...frame, x: 0.8 },
  ]);

  for (const load of ["import", "reload"]) {
    if (load === "reload") await page.reload();
    await page.waitForFunction((id) => window.__spineViewer?.scenes.current() === id, sceneId);
    await expect.poll(() => editorGeometry(page), { message: `${load}: projected aspect and center` })
      .toEqual([[2, 0.2, 0.4], [0.5, 0.5, 0.4], [1, 0.8, 0.4]]);
    const sprites = await savedSprites(page);
    expect(sprites).toMatchObject([
      { ...frame, x: 0.2, imageEdits: { v: 1, ops: [wide, unsupported] } },
      { ...frame, x: 0.5, imageEdits: { v: 1, ops: [tall] } },
      { ...frame, x: 0.8 },
    ]);
    expect(sprites[2]).not.toHaveProperty("imageEdits");
  }
});

/** In: editor page with one JPEG added to the fixture manifest.
 * Out: assertions that unsupported edit inputs do not affect playback or saves.
 * Why: a JPEG uses the same image adapter as a PNG but must not accept PNG edits. */
test("B-021: empty, malformed, and non-PNG edits load source and are not persisted", async ({ page }) => {
  const jpeg = "samples/replay-fixture.jpg";
  await page.route("**/api/manifest", async (route) => {
    const manifest = await (await route.fetch()).json();
    const example = manifest.characters.find((c) => c.id === PNG);
    manifest.characters.push({ ...example, id: jpeg, name: "JPEG fixture", url: "assets/img/backgrounds/bg-street.jpg" });
    await route.fulfill({ json: manifest });
  });
  await bootEditor(page);
  const ops = [{ op: "crop", x: 0, y: 0, w: 40, h: 20 }];
  await importSceneSprites(page, "Invalid PNG edits", [
    { characterId: PNG, imageEdits: { v: 1, ops: [] } },
    { characterId: PNG, imageEdits: { v: 9, ops } },
    { characterId: jpeg, imageEdits: { v: 1, ops } },
  ]);
  await expect.poll(() => editorGeometry(page)).toEqual([[1, 0.5, 0.5], [1, 0.5, 0.5], [1.7778, 0.5, 0.5]]);
  for (const sprite of await savedSprites(page)) expect(sprite).not.toHaveProperty("imageEdits");
});

/** In: editor page that can render with WebGL but cannot acquire a 2D context.
 * Out: assertions for unedited PNG playback and retention of the valid edit list.
 * Why: a canvas capability failure must neither fail the sprite nor discard its edits. */
test("B-021: unavailable canvas replay still draws the original PNG", async ({ page }) => {
  await bootEditor(page);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.evaluate(() => {
    for (const Canvas of [window.HTMLCanvasElement, window.OffscreenCanvas]) {
      if (!Canvas) continue;
      const getContext = Canvas.prototype.getContext;
      Canvas.prototype.getContext = function (kind, ...args) {
        return kind === "2d" ? null : getContext.call(this, kind, ...args);
      };
    }
  });
  const imageEdits = { v: 1, ops: [{ op: "crop", x: 24, y: 24, w: 48, h: 24 }] };
  await importSceneSprites(page, "Unavailable PNG replay", [{ characterId: PNG, imageEdits }]);
  await expect.poll(() => editorGeometry(page)).toEqual([[1, 0.5, 0.5]]);
  expect(await renderedPixels(page)).toBeGreaterThan(500);
  expect((await savedSprites(page))[0].imageEdits).toEqual(imageEdits);
  expect(errors).toEqual([]);
});
