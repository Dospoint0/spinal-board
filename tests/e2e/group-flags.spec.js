/**
 * B-057/B-059/B-060 runtime group flags: layer and category hidden/locked
 * (saved, separate from element flags), the editor-only view-only target
 * (never saved, only with applyHidden) and the effective lock refusing a
 * rotation. Driven through `window.__spineViewer.scene` on the default editor
 * stage (one Spine sprite = "models") plus the sample image ("media").
 *
 * INDEX
 *   addImageSprite   add the sample image and return [spineId, imageId]
 *   hiddenModels     model.hidden per sprite id (the cached effective-hidden draw flag)
 *   sceneState       the current scene file's state after a JSON round trip
 *   reloadIds        reload and return the new [spineId, imageId]
 */
import { test, expect } from "playwright/test";
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { bootEditor, waitTruthy } from "./helpers.js";

const EXPORTS = join(process.cwd(), ".fixtures", "exports");

/** In: page on the booted editor. Out: [spineId, imageId] once both are loaded. */
async function addImageSprite(page) {
  await page.evaluate(() => window.__spineViewer.addSprite("samples/sample.png"));
  await waitTruthy(page, `window.__spineViewer.sprites().length === 2 && window.__spineViewer.players.every((p) => !!p.skeleton)`);
  return page.evaluate(() => {
    const s = window.__spineViewer.sprites();
    return [s.find((x) => x.kind !== "image").id, s.find((x) => x.kind === "image").id];
  });
}

/** In: page. Out: { [spriteId]: model.hidden }. */
const hiddenModels = (page) => page.evaluate(() =>
  Object.fromEntries([...window.__spineViewer.scene.sprites.values()].map((s) => [s.id, s.model.hidden])));

/** In: page. Out: the current scene file's state (JSON round trip, so unset keys vanish). */
const sceneState = (page) => page.evaluate(async () =>
  JSON.parse(JSON.stringify(await window.__spineViewer.scenes.fileObject())).state);

/** In: page. Out: [spineId, imageId] after a reload with both sprites loaded. */
async function reloadIds(page) {
  await page.reload();
  await waitTruthy(page, `window.__spineViewer?.sprites().length === 2 && window.__spineViewer.players.every((p) => !!p.skeleton)`);
  return page.evaluate(() => {
    const s = window.__spineViewer.sprites();
    return [s.find((x) => x.kind !== "image").id, s.find((x) => x.kind === "image").id];
  });
}

test("layer hidden/locked: saved, separate from element flags, element flags come back", async ({ page }) => {
  await bootEditor(page);
  let [spine, image] = await addImageSprite(page);
  const layer = await page.evaluate((image) => {
    const s = window.__spineViewer.scene, id = s.addLayer("Top");
    s.setSpriteLayer(image, id);
    return id;
  }, image);

  // Hiding the layer hides its element without touching the element's own flag.
  const events = await page.evaluate(([layer, image]) => {
    const s = window.__spineViewer.scene, seen = [];
    const off = s.on("elementFlagsChanged", (sprite) => seen.push(sprite));
    const r = [s.setLayerHidden(layer, true), s.setLayerHidden(layer, true), s.setLayerLocked(layer, true)];
    off();
    const img = s.sprites.get(image);
    return { r, seen, own: [img.hidden, img.locked], eff: [s.isSpriteHidden(img), s.isSpriteLocked(img)] };
  }, [layer, image]);
  expect(events).toEqual({ r: [true, false, true], seen: [null, null], own: [false, false], eff: [true, true] });
  expect(await hiddenModels(page)).toEqual({ [spine]: false, [image]: true });
  // Effective lock refuses a rotation of an element that is not locked itself.
  expect(await page.evaluate((id) => window.__spineViewer.elements.setRotation(id, 30), image)).toBe(false);

  // Saved on the layer record (false flags omitted), restored after reload.
  let state = await sceneState(page);
  expect(state.layers).toEqual([{ id: "layer-1", name: "Layer 1" }, { id: layer, name: "Top", hidden: true, locked: true }]);
  [spine, image] = await reloadIds(page);
  expect(await hiddenModels(page)).toEqual({ [spine]: false, [image]: true });
  expect(await page.evaluate(() => window.__spineViewer.layers.list())).toEqual([
    { id: "layer-1", name: "Layer 1", hidden: false, locked: false },
    { id: layer, name: "Top", hidden: true, locked: true },
  ]);

  // Element hidden while the group is hidden: turning the group back on keeps the element hidden.
  await page.evaluate(([layer, image]) => {
    const s = window.__spineViewer.scene;
    s.setSpriteHidden(image, true);
    s.setLayerHidden(layer, false);
    s.setLayerLocked(layer, false);
  }, [layer, image]);
  expect(await hiddenModels(page)).toEqual({ [spine]: false, [image]: true });
  expect(await page.evaluate((id) => window.__spineViewer.elements.setRotation(id, 30), image)).toBe(true);
  await page.evaluate((image) => window.__spineViewer.scene.setSpriteHidden(image, false), image);
  expect(await hiddenModels(page)).toEqual({ [spine]: false, [image]: false });
  state = await sceneState(page);
  expect(state.layers).toEqual([{ id: "layer-1", name: "Layer 1" }, { id: layer, name: "Top" }]);

  // Moving a sprite into a hidden layer hides it; removing that layer drops the group flag.
  await page.evaluate(([layer, spine]) => {
    const s = window.__spineViewer.scene;
    s.setLayerHidden(layer, true);
    s.setSpriteLayer(spine, layer);
  }, [layer, spine]);
  expect(await hiddenModels(page)).toEqual({ [spine]: true, [image]: true });
  await page.evaluate((layer) => window.__spineViewer.scene.removeLayer(layer), layer);
  expect(await hiddenModels(page)).toEqual({ [spine]: false, [image]: false });
});

test("category hidden/locked: by sprite kind, saved, omitted when off", async ({ page }) => {
  await bootEditor(page);
  let [spine, image] = await addImageSprite(page);
  const info = await page.evaluate(([spine, image]) => {
    const s = window.__spineViewer.scene;
    return {
      bad: [s.setCategoryHidden("nope", true), s.setCategoryLocked("nope", true)],
      set: [s.setCategoryHidden("models", true), s.setCategoryLocked("media", true)],
      locked: [s.isSpriteLocked(s.sprites.get(spine)), s.isSpriteLocked(s.sprites.get(image))],
    };
  }, [spine, image]);
  expect(info.bad).toEqual([false, false]);
  expect(info.set).toEqual([true, true]);
  expect(info.locked).toEqual([false, true]);
  expect(await hiddenModels(page)).toEqual({ [spine]: true, [image]: false });
  expect(await page.evaluate((id) => window.__spineViewer.elements.setRotation(id, 15), image)).toBe(false);
  expect(await page.evaluate((id) => window.__spineViewer.elements.setRotation(id, 15), spine)).toBe(true);
  expect((await sceneState(page)).categoryFlags).toEqual({ media: { locked: true }, models: { hidden: true } });

  [spine, image] = await reloadIds(page);
  expect(await hiddenModels(page)).toEqual({ [spine]: true, [image]: false });
  // A hidden category is not hit by the editor's artwork hit test.
  const hit = await page.evaluate(() => {
    const s = window.__spineViewer.scene, c = window.__spineViewer.activeCanvas;
    const m = [...s.sprites.values()].find((x) => x.kind !== "image").model, r = m.modelRect(c.clientWidth, c.clientHeight);
    return s.spriteAtPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)?.kind ?? null;
  });
  expect(hit).not.toBe("spine");

  await page.evaluate(() => {
    const s = window.__spineViewer.scene;
    s.setCategoryHidden("models", false);
    s.setCategoryLocked("media", false);
  });
  expect(await hiddenModels(page)).toEqual({ [spine]: false, [image]: false });
  expect(await sceneState(page)).not.toHaveProperty("categoryFlags");
});

test("viewOnly hides other groups in the editor only and is never saved", async ({ page }) => {
  await bootEditor(page);
  const [spine, image] = await addImageSprite(page);
  const r = await page.evaluate(() => {
    const s = window.__spineViewer.scene, seen = [];
    const off = s.on("elementFlagsChanged", (sprite) => seen.push(sprite));
    const out = [s.setViewOnly({ layerId: "nope" }), s.setViewOnly({ category: "nope" }), s.setViewOnly({ category: "media" })];
    off();
    return { out, seen, view: s.viewOnly };
  });
  expect(r).toEqual({ out: [false, false, true], seen: [null], view: { category: "media" } });
  expect(await hiddenModels(page)).toEqual({ [spine]: true, [image]: false });
  const flags = await page.evaluate((id) => window.__spineViewer.elements.flags(id), spine);
  expect(flags.hidden).toBe(false);

  // Not in the scene state; saving while it is on changes nothing about the file.
  const state = await sceneState(page);
  expect(JSON.stringify(state)).not.toContain("viewOnly");
  expect(state).not.toHaveProperty("categoryFlags");
  expect(state.sprites.some((s) => s.hidden)).toBe(false);

  // A layer target: only that layer's sprites show.
  await page.evaluate((image) => {
    const s = window.__spineViewer.scene, id = s.addLayer("Solo");
    s.setSpriteLayer(image, id);
    s.setViewOnly({ layerId: id });
  }, image);
  expect(await hiddenModels(page)).toEqual({ [spine]: true, [image]: false });
  await page.evaluate(() => window.__spineViewer.scene.setViewOnly(null));
  expect(await hiddenModels(page)).toEqual({ [spine]: false, [image]: false });
});

test("an exported wallpaper still draws sprites of hidden groups (no applyHidden)", async ({ page }) => {
  await bootEditor(page);
  await page.evaluate(() => {
    const s = window.__spineViewer.scene;
    s.setCategoryHidden("models", true);
    s.setLayerHidden("layer-1", true);
  });
  const before = new Set(existsSync(EXPORTS) ? readdirSync(EXPORTS) : []);
  const exporting = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/export");
  await page.locator("#export-btn").click();
  expect((await exporting).ok()).toBe(true);
  // This test's package: new since the click and carrying the group flag (other specs may export concurrently).
  const folder = readdirSync(EXPORTS)
    .filter((n) => !before.has(n) && existsSync(join(EXPORTS, n, "index.html")))
    .filter((n) => /"categoryFlags"/.test(readFileSync(join(EXPORTS, n, "index.html"), "utf8")))
    .sort((a, b) => statSync(join(EXPORTS, b)).mtimeMs - statSync(join(EXPORTS, a)).mtimeMs)[0];
  expect(folder).toBeTruthy();
  try {
    await page.goto(`/.fixtures/exports/${encodeURIComponent(folder)}/index.html`);
    await page.waitForFunction(() => window.__lwpg?.ready === true, undefined, { timeout: 40000 });
    const baked = await page.evaluate(() => JSON.parse(document.getElementById("lwpg-scene").textContent).state);
    expect(baked.categoryFlags).toEqual({ models: { hidden: true } });
    expect(baked.layers[0].hidden).toBe(true);
    await expect.poll(() => page.evaluate(() => {
      const st = window.__lwpg.stage, models = st.drawOrder();
      if (!models.length || !models.every((m) => m.skeleton)) return null;
      st.renderOnce();
      return { hidden: models.map((m) => m.hidden), drawn: st.canvasPixels().drawn > 500 };
    }), { timeout: 40000 }).toEqual({ hidden: [false], drawn: true });
  } finally {
    rmSync(join(EXPORTS, folder), { recursive: true, force: true });
    rmSync(join(EXPORTS, `${folder}.zip`), { force: true });
  }
});
