/**
 * B-040: native smooth PNG resize replays in the editor and in an offline export.
 *
 * INDEX
 *   editorGeometry   read aspect and center of each loaded sprite
 *   signatureOf      load one edited PNG sprite alone and read the stage signature
 *   Browser tests: native resize preserves transparent edges; bundled editor
 *     draws smooth and legacy edits; work budget
 *   Export test:  server export of a smooth-resized PNG alone replays offline
 */
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test, expect } from "playwright/test";
import { bootEditor, importSceneSprites, renderedPixels, expectEditedPngWallpaper } from "./helpers.js";

const PNG = "samples/sample.png"; // 96x96 disc on a transparent background
const EXPORTS = join(process.cwd(), ".fixtures", "exports");

/** In: editor page.
 * Out: array of [aspect, relative x, relative y], or null for an unloaded sprite.
 * Why: the projected aspect shows that replay produced the resized image. */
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

/** In: editor page, scene name and an edit list for one PNG sprite.
 * Out: stage pixel signature once that sprite draws with aspect 3.
 * Why: the same geometry with different filters must give different pixels. */
async function signatureOf(page, name, imageEdits) {
  const sceneId = await importSceneSprites(page, name, [{ characterId: PNG, imageEdits }]);
  await page.waitForFunction((id) => window.__spineViewer?.scenes.current() === id, sceneId);
  await expect.poll(() => editorGeometry(page), { message: name }).toEqual([[3, 0.5, 0.5]]);
  expect(await renderedPixels(page)).toBeGreaterThan(500);
  return page.evaluate(() => {
    const stage = window.__spineViewer.stage;
    stage.renderOnce();
    return stage.pixelSignature();
  });
}

test("native smooth resize keeps transparent pixels from darkening visible edges", async ({ page }) => {
  await page.goto("/");
  const { alphas, darkening, hiddenColourIgnored } = await page.evaluate(async () => {
    const { resizeSmooth } = await import("/src/runtime/png-replay.js");
    const edge = (hidden) => ({ width: 2, height: 1, data: new Uint8ClampedArray([200, 120, 40, 255, hidden, hidden, hidden, 0]) });
    const { data } = await resizeSmooth(edge(0), 16, 1);
    const white = (await resizeSmooth(edge(255), 16, 1)).data;
    const alphas = new Set();
    let darkening = 0;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      alphas.add(alpha);
      for (const [channel, expected] of [200, 120, 40].entries()) {
        darkening = Math.max(darkening, (expected - data[i + channel]) * alpha / 255);
      }
    }
    return { alphas: [...alphas], darkening, hiddenColourIgnored: data.every((value, i) => value === white[i]) };
  });
  expect(alphas).toEqual(expect.arrayContaining([0, 255]));
  expect(alphas.length).toBeGreaterThan(2);
  expect(darkening).toBeLessThanOrEqual(2);
  expect(hiddenColourIgnored).toBe(true);
});

/** In: editor page with the fixture library.
 * Out: assertions for filtered pixels and migration of old saved method names.
 * Why: both native smooth edits and legacy scene files must replay in the bundle. */
test("B-040: native smooth resize differs from nearest; legacy methods replay as smooth", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await bootEditor(page);
  const resize = (method) => ({ v: 1, ops: [{ op: "resize", w: 75, h: 25, method }] });
  const nearest = await signatureOf(page, "B-040 nearest", resize("nearest"));
  const smooth = await signatureOf(page, "B-040 smooth", resize("smooth"));
  expect(smooth).not.toBe(nearest);
  expect(await signatureOf(page, "B-040 legacy", resize("lanczos3"))).toBe(smooth);
  const saved = await page.evaluate(async () => (await window.__spineViewer.scenes.fileObject()).state.sprites);
  expect(saved[0].imageEdits).toEqual(resize("smooth"));
  expect(errors).toEqual([]);
});

/** In: editor page with the fixture library.
 * Out: assertions that a smooth resize over the replay budget loads the original
 *   while the same nearest resize replays, and the list stays saved.
 * Why: a smooth resize costs far more than a nearest copy; the budget must see that. */
test("B-040: smooth resize counts against the replay work budget", async ({ page }) => {
  await bootEditor(page);
  const big = (method) => ({ v: 1, ops: [{ op: "resize", w: 2400, h: 1600, method }] });
  await importSceneSprites(page, "B-040 budget", [
    { characterId: PNG, x: 0.3, imageEdits: big("nearest") },
    { characterId: PNG, x: 0.7, imageEdits: big("smooth") },
  ]);
  await expect.poll(() => editorGeometry(page)).toEqual([[1.5, 0.3, 0.5], [1, 0.7, 0.5]]);
  const saved = await page.evaluate(async () => (await window.__spineViewer.scenes.fileObject()).state.sprites);
  expect(saved.map((s) => s.imageEdits)).toEqual([big("nearest"), big("smooth")]);
});

/** In: editor page and its server export fixture directory.
 * Out: assertions that the exported package replays the smooth resize offline.
 * Why: exported wallpapers bundle their own runtime; the browser hook must work
 *   with no network, editor or API. */
test("B-040: server export of a smooth-resized PNG replays offline", async ({ page }) => {
  await bootEditor(page);
  const name = "B-040 server PNG resize";
  const characterId = PNG;
  const source = readFileSync(join(".fixtures/library/custom_assets", characterId));
  const imageEdits = { v: 1, ops: [
    { op: "crop", x: 0, y: 24, w: 96, h: 48 },
    { op: "resize", w: 150, h: 50, method: "smooth" },
  ] };
  await importSceneSprites(page, name, [{ characterId, imageEdits }]);
  await expect.poll(() => editorGeometry(page)).toEqual([[3, 0.5, 0.5]]);

  const exporting = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/export");
  await page.locator("#export-btn").click();
  expect((await exporting).ok()).toBe(true);
  const root = join(EXPORTS, name);
  expect(readFileSync(join(root, "assets", "custom_assets", characterId)).equals(source)).toBe(true);

  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const packageUrl = new URL(`/.fixtures/exports/${encodeURIComponent(name)}/`, page.url()).href;
  await page.route("**/*", (route) => route.request().url().startsWith(packageUrl) ? route.continue() : route.abort());
  await page.goto(`${packageUrl}index.html`);
  await expectEditedPngWallpaper(page, imageEdits, 3);
  expect(errors).toEqual([]);

  rmSync(root, { recursive: true, force: true });
  rmSync(join(EXPORTS, `${name}.zip`), { force: true });
});
