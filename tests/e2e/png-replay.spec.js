/**
 * B-021: saved PNG edits replay from source in the editor.
 *
 * INDEX
 *   editorGeometry    read aspect and center of each loaded sprite
 *   savedSprites      read sprite snapshots from the current scene file
 *   drawnSizes        read the drawn pixel size of each loaded sprite
 *   pickCharacter     swap the active sprite through the Character button
 *   applyPngTool      submit native tool inputs in the shared configurer
 *   Editor tests: per-sprite replay on import/reload, invalid lists/non-PNG,
 *                 unavailable canvas replay, edits bound to the character
 *                 across Character swaps (B-028)
 */
import { test, expect } from "playwright/test";
import { bootEditor, importSceneSprites, renderedPixels, ASSET_VIEW, openMenus } from "./helpers.js";

const PNG = "samples/sample.png";
/** Pixel size of tests/fixtures/media/sample.png; the stress/imgNN.png fixtures are copies of it. */
const SOURCE_SIZE = [96, 96];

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

/** In: editor page.
 * Out: array of [width, height] in whole image pixels (bounds carry float noise), or null without bounds.
 * Why: a still image's bounds are its (replayed or source) pixel size, independent of fit and zoom. */
function drawnSizes(page) {
  return page.evaluate(() => window.__spineViewer.players.map((model) => {
    const { w, h } = model.bounds ?? {};
    return w && h ? [Math.round(w), Math.round(h)] : null;
  }));
}

/** In: editor page with an active sprite, a picker search query, and a predicate on card ids.
 * Out: promise of the id of the one matching card that was clicked, once the picker closed.
 * Why: B-028 must swap through the Character button and picker search, not automation hooks. */
async function pickCharacter(page, query, matches) {
  await page.locator("#character-btn").click();
  await expect(page.locator("#picker")).toHaveClass(/change-mode/);
  await page.locator("#picker-search").fill(query);
  const visible = page.locator('.picker-cell:not([style*="display: none"])');
  await expect(visible.first()).toBeVisible();
  const ids = (await visible.evaluateAll((cells) => cells.map((cell) => cell.dataset.id))).filter(matches);
  expect(ids, `one card for "${query}"`).toHaveLength(1);
  await page.locator(`.picker-cell[data-id=${JSON.stringify(ids[0])}]`).click();
  await expect(page.locator("#picker")).toBeHidden();
  return ids[0];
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

/** In: configurer dialog, D4 tool identifier and values by form field name.
 * Out: resolves after submitting the tool.
 * Why: author edit-list entries using the same controls as a person. */
async function applyPngTool(dialog, id, fields) {
  await openMenus(dialog, id); // Q3: tool menus start collapsed
  const form = dialog.locator(`form[data-viewer-png-tool="${id}"]`);
  for (const [name, value] of Object.entries(fields)) await form.locator(`[name="${name}"]`).fill(String(value));
  await form.getByRole("button", { name: "Apply", exact: true }).click();
}

test("B-021: configurer tools replay in edit order, persist to only their sprite, and reject an oversized result", async ({ page }) => {
  await bootEditor(page);
  const first = { characterId: PNG, x: 0.23, y: 0.4, rotation: 19, scale: 0.8, fw: 0.18, fh: 0.21, tint: "#647898", opacity: 0.65 };
  const sceneId = await importSceneSprites(page, "Author PNG", [first, { characterId: PNG, x: 0.7 }]);
  await expect.poll(() => drawnSizes(page)).toEqual([SOURCE_SIZE, SOURCE_SIZE]);
  const rows = page.locator("#layers-list .element-item");
  const dialog = page.locator(ASSET_VIEW);
  const status = dialog.locator("[data-viewer-png-status]");
  const crop = dialog.locator('form[data-viewer-png-tool="crop"]');
  const readOps = async () => (await savedSprites(page))[0].imageEdits?.ops ?? [];
  const readColour = () => page.evaluate(() => {
    const { r, g, b, a } = window.__spineViewer.players[0].skeleton.color;
    return [r, g, b, a];
  });
  const originalColour = await readColour();
  expect(originalColour[3]).toBeCloseTo(0.65);

  await rows.nth(1).locator(".element-name").click();
  const sibling = await page.evaluate(() => window.__spineViewer.activeId);
  await rows.first().locator(".element-edit").click();
  await expect(crop.locator('[name="w"]')).toHaveValue("96");
  await applyPngTool(dialog, "crop", { x: 4, y: 8, w: 48, h: 24 });
  await expect(crop.locator('[name="w"]')).toHaveValue("48");
  await expect(dialog.locator('form[data-viewer-png-tool="resize"] select')).toHaveValue("smooth");
  await applyPngTool(dialog, "resize", { w: 32, h: 16 });
  await openMenus(dialog, "rotate-flip");
  await dialog.locator('[data-viewer-png-action="rotate-right"]').click();
  await dialog.locator('[data-viewer-png-action="flip-horizontal"]').click();
  await applyPngTool(dialog, "colour-adjust", { brightness: "0.3", hue: "-0.2" });
  await applyPngTool(dialog, "colour-key", { tolerance: "0.1", softness: "0.2" });
  await applyPngTool(dialog, "fill", { x: 1, y: 2, a: 128 });
  await expect.poll(async () => (await readOps()).map((op) => op.op))
    .toEqual(["crop", "resize", "rotate", "flip", "adjust", "colourKey", "fill"]);
  const ops = await readOps();
  await expect.poll(() => drawnSizes(page)).toEqual([[16, 32], SOURCE_SIZE]);
  expect(await readColour()).toEqual(originalColour);

  await applyPngTool(dialog, "resize", { w: 4096, h: 4096 });
  await expect(status).toHaveText("Edit not applied");
  expect(await readOps()).toEqual(ops);
  await expect(crop.locator('[name="w"]')).toHaveValue("16");
  await page.locator("#view-scene").click();
  expect(await page.evaluate(() => window.__spineViewer.activeId)).toBe(sibling);
  let sprites = await savedSprites(page);
  expect(sprites[0]).toMatchObject(first);
  expect(sprites[1]).not.toHaveProperty("imageEdits");

  await page.reload();
  await page.waitForFunction((id) => window.__spineViewer?.scenes.current() === id, sceneId);
  await expect.poll(() => drawnSizes(page)).toEqual([[16, 32], SOURCE_SIZE]);
  await rows.first().locator(".element-edit").click();
  await expect(crop.locator('[name="w"]')).toHaveValue("16");
  await dialog.locator("[data-viewer-png-reset]").click();
  await expect.poll(() => drawnSizes(page)).toEqual([SOURCE_SIZE, SOURCE_SIZE]);
  sprites = await savedSprites(page);
  expect(sprites[0]).toMatchObject(first);
  expect(sprites[0]).not.toHaveProperty("imageEdits");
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

/** In: editor page with one cropped PNG sprite imported from a scene file.
 * Out: assertions on drawn size and saved scene data after swapping to another PNG and back.
 * Why: B-028: restored edits belong to the character they were loaded with; the
 *   Character button must not crop a replacement asset or save the edits under its id. */
test("B-028: Character swap neither replays nor saves PNG edits on another PNG; swapping back restores them", async ({ page }) => {
  await bootEditor(page);
  const imageEdits = { v: 1, ops: [{ op: "crop", x: 8, y: 12, w: 48, h: 24 }] };
  const sceneId = await importSceneSprites(page, "PNG swap", [{ characterId: PNG, imageEdits }]);
  await page.waitForFunction((id) => window.__spineViewer?.scenes.current() === id, sceneId);
  await expect.poll(() => drawnSizes(page), { message: "edited original" }).toEqual([[48, 24]]);

  const swapped = await pickCharacter(page, "img01", (id) => id !== PNG && /(^|\/)img01\.png$/.test(id));
  await expect.poll(() => drawnSizes(page), { message: "replacement draws at source size" }).toEqual([SOURCE_SIZE]);
  await expect.poll(() => savedSprites(page), { message: "replacement saved without edits" })
    .toEqual([expect.not.objectContaining({ imageEdits: expect.anything() })]);
  expect((await savedSprites(page))[0].characterId).toBe(swapped);
  expect(await renderedPixels(page)).toBeGreaterThan(500);

  await page.locator("#asset-configurer-btn").click();
  const dialog = page.locator(ASSET_VIEW);
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  await applyPngTool(dialog, "crop", { w: 22, h: 50 });
  await expect.poll(() => drawnSizes(page)).toEqual([[22, 50]]);
  await page.locator("#view-scene").click();

  expect(await pickCharacter(page, "sample", (id) => id === PNG)).toBe(PNG);
  await expect.poll(() => drawnSizes(page), { message: "original replays its edits again" }).toEqual([[48, 24]]);
  await expect.poll(() => savedSprites(page), { message: "original saved with its edits" })
    .toEqual([expect.objectContaining({ characterId: PNG, imageEdits })]);
  expect(await pickCharacter(page, "img01", (id) => id === swapped)).toBe(swapped);
  await expect.poll(() => drawnSizes(page), { message: "replacement still has its separate crop" }).toEqual([[22, 50]]);
});
