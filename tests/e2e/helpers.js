/**
 * Shared helpers for the Playwright specs.
 *
 * The editor exposes a small automation handle (window.__spineViewer — the
 * same handle the interim BiDi harness drives). The exported wallpaper
 * exposes window.__lwpg.
 *
 * INDEX
 *   bootEditor                 open the editor and wait for the default skeleton
 *   showBackgroundPanel        switch the appearance panel to background mode (B-039)
 *   selectBackground           pick a Background option, then return to the asset (B-039)
 *   evalIn / waitTruthy        evaluate / poll an expression in the page
 *   renderedPixels             drawn pixels on the editor stage
 *   pickerClick / waitLoad / spriteCount   picker click, active load wait, sprite count
 *   importSceneSprites         load a scene file with given sprite records
 *   expectEditedPngWallpaper   check an exported edited-PNG wallpaper draws
 *   serveStatic                serve only allowed files of a simulated static site
 *   ASSET_VIEW                 selector of the editor while the Asset view (configurer) shows
 *   openMenus                  open collapsed configurer menus by clicking their headings
 *   openAllMenus               open every visible collapsed configurer menu
 */
import { expect } from "playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

/** Selector: the editor while the Asset view (the asset configurer, B-092) shows. Its preview,
 * menus (right panel) and bar (bottom strip) are all inside; nothing matches in the Scene view. */
export const ASSET_VIEW = '#app[data-view="asset"]';

/** In: page or locator scope, menu tool ids (e.g. "actions", "hitboxes").
 * Out: resolves once each configurer menu is open (clicks its heading, as a user would).
 * Why: Q3 (2026-12-16): only Animations and Parts start open; the rest start collapsed. */
export async function openMenus(scope, ...ids) {
  for (const id of ids) {
    const menus = scope.locator(`details[data-viewer-tool="${id}"]`);
    for (const menu of await menus.all()) {
      if (!(await menu.isVisible())) continue; // e.g. the PNG crop menu on a Spine asset
      if (!(await menu.evaluate((node) => node.open))) await menu.locator("summary").click();
    }
  }
}

/** In: page or locator scope. Out: resolves once every visible configurer menu is open.
 * Why: specs that exercise many menus open them all up front, as a user working through
 *   them would; the open state is remembered for the session (menu-open-state.js). */
export async function openAllMenus(scope) {
  const ids = await scope.locator("details[data-viewer-tool]").evaluateAll((nodes) =>
    [...new Set(nodes.map((node) => node.dataset.viewerTool))]);
  await openMenus(scope, ...ids);
}

/** Boot the editor and wait until the default sprite's skeleton exists. */
export async function bootEditor(page) {
  await page.goto("/");
  await page.waitForFunction(() => !!window.__spineViewer);
  await page.waitForFunction(() => {
    const p = window.__spineViewer?.player;
    return !!p && !!p.skeleton;
  });
  await page.waitForTimeout(200);
}

/** In: editor page. Out: none; the background controls are visible afterwards.
 * Why: with an asset selected the appearance panel shows the asset (B-039), so
 *   background controls need the Background switch first. */
export async function showBackgroundPanel(page) {
  const toBackground = page.locator("#mode-background");
  if (await toBackground.isVisible()) await toBackground.click();
  await expect(page.locator("#background-select")).toBeVisible();
}

/** In: editor page, a #background-select option value.
 * Out: none; the backdrop is chosen and the panel shows the selected asset again.
 * Why: most specs change the backdrop and then keep editing the selected sprite. */
export async function selectBackground(page, value) {
  await showBackgroundPanel(page);
  await page.locator("#background-select").selectOption(value);
  const toAsset = page.locator("#mode-asset");
  if (await toAsset.isVisible()) await toAsset.click();
}

/** Evaluate in the page; result is awaited when it is a promise. */
export const evalIn = (page, expression) =>
  page.evaluate(expression);

/** Count non-transparent pixels drawn on the shared stage canvas. */
export const renderedPixels = (page) =>
  evalIn(page, `(() => { const st = window.__spineViewer.stage; st.renderOnce(); return st.canvasPixels().drawn; })()`);

/** Wait until `expr` (an expression string, evaluated in the page) is truthy.
 *  Evaluation errors (e.g. right after a reload before the module boots) are
 *  treated as "not yet" and polling continues. */
export async function waitTruthy(page, expression, { timeout = 30000, interval = 100 } = {}) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try {
      last = await page.evaluate(expression);
      if (last) return last;
    } catch (err) {
      last = err;
    }
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error(
    `Timed out waiting for: ${expression} (last: ${last instanceof Error ? last.message : JSON.stringify(last)})`
  );
}

/** Click a picker cell by data-id (any tab; the picker stays open). */
export const pickerClick = (page, id) =>
  evalIn(page, `document.querySelector('.picker-cell[data-id=${JSON.stringify(id)}]')?.click()`);

/** Wait for the active player's loadId to bump (a sprite finished loading). */
export async function waitLoad(page, timeout = 30000) {
  const base = await evalIn(page, `window.__spineViewer.player.loadId`);
  await waitTruthy(page, `window.__spineViewer.player.loadId > ${base}`, { timeout });
}

/** Give the shared canvas a visible spine sprite to inspect. */
export const spriteCount = (page) => evalIn(page, `window.__spineViewer.sprites().length`);

/** In: page, the scene name, and the saved sprite records to load.
 * Out: promise of the imported scene id.
 * Why: exercise scene-file loading without needing an authoring UI for the fields. */
export async function importSceneSprites(page, name, sprites) {
  await page.waitForFunction(async () => !!(await window.__spineViewer?.scenes.fileObject()));
  return page.evaluate(async ({ name, sprites }) => {
    const scenes = window.__spineViewer.scenes;
    const template = await scenes.fileObject();
    return scenes.addFromFile({ ...template, name, background: null, state: { sprites } });
  }, { name, sprites });
}

/** In: an exported wallpaper page, expected edit list, and expected width/height.
 * Out: resolves once the only sprite renders with the replayed geometry.
 * Why: baked metadata alone cannot prove the packaged runtime draws the edited PNG. */
export async function expectEditedPngWallpaper(page, imageEdits, aspect) {
  await page.waitForFunction(() => window.__lwpg?.ready === true);
  await expect.poll(() => page.evaluate(() => {
    const stage = window.__lwpg.stage;
    stage.renderOnce();
    return stage.canvasPixels()?.drawn ?? 0;
  })).toBeGreaterThan(500);
  const baked = await page.locator("#lwpg-scene").textContent();
  const sprites = JSON.parse(baked).state.sprites;
  expect(sprites).toHaveLength(1);
  expect(sprites[0].imageEdits).toEqual(imageEdits);
  await expect.poll(() => page.evaluate(() => {
    const [model] = window.__lwpg.stage.drawOrder();
    const { clientWidth, clientHeight } = document.getElementById("stage-canvas");
    const rect = model?.modelRect(clientWidth, clientHeight);
    return rect ? (rect.right - rect.left) / (rect.bottom - rect.top) : null;
  })).toBeCloseTo(aspect, 3);
}

const STATIC_TYPES = { html: "text/html", css: "text/css", js: "text/javascript", json: "application/json", png: "image/png", jpg: "image/jpeg", ogg: "audio/ogg", woff2: "font/woff2", md: "text/markdown" };

/** In: page, site base URL, filesystem root, allow(path) filter, requests log array.
 * Out: resolves once the route is installed; logs [method, path] per request.
 * Why: emulate a static site (project Pages under a subpath, or an unzipped
 *   wallpaper) with no API and no access to anything not allowed. */
export async function serveStatic(page, base, root, allow, requests) {
  await page.route(`${base}**`, async (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname.slice(new URL(base).pathname.length)) || "index.html";
    requests.push([route.request().method(), path]);
    if (!allow(path)) return route.fulfill({ status: 404 });
    try {
      const body = await readFile(resolve(root, path));
      await route.fulfill({ body, contentType: STATIC_TYPES[path.split(".").at(-1)] || "application/octet-stream" });
    } catch {
      await route.fulfill({ status: 404 });
    }
  });
}

export { expect };
