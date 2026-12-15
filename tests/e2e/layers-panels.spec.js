/**
 * Category panels and group controls of the docked layers list (B-057–B-060),
 * through real clicks and drags: panel indicators and swipe, category-only
 * element lists, the category eye (only -> hidden -> normal) and lock, layer
 * collapse (not saved), the layer eye (visible -> hidden -> only -> visible,
 * element flags kept) and lock, and the indicators' icon names. The default
 * stage has one Spine sprite ("models"); the sample image is "media".
 *
 * INDEX
 *   addImageSprite   add the sample image; return [spineId, imageId]
 *   ids              wait for two loaded sprites; return [spineId, imageId]
 *   reloadIds        reload; return the new [spineId, imageId]
 *   tab              locator of one panel indicator by accessible name
 *   listedSprites    sprite ids of the element rows, in DOM order
 *   hiddenOf         effective hidden per sprite id (scene.isSpriteHidden)
 *   sceneState       the saved scene state (JSON round trip)
 *   viewOnly         the scene's editor-only view-only target
 *   frame            render one frame; drawn pixel count
 *   drag             a real mouse drag across a locator
 */
import { test, expect } from "playwright/test";
import { bootEditor, waitTruthy } from "./helpers.js";

/** In: page on the booted editor. Out: [spineId, imageId] once both are loaded. */
async function addImageSprite(page) {
  await page.evaluate(() => window.__spineViewer.addSprite("samples/sample.png"));
  return ids(page);
}

/** In: page. Out: [spineId, imageId] once two sprites are loaded. */
async function ids(page) {
  await waitTruthy(page, `window.__spineViewer?.sprites().length === 2 && window.__spineViewer.players.every((p) => !!p.skeleton)`);
  return page.evaluate(() => {
    const s = window.__spineViewer.sprites();
    return [s.find((x) => x.kind !== "image").id, s.find((x) => x.kind === "image").id];
  });
}

/** In: page. Out: [spineId, imageId] after a reload. */
async function reloadIds(page) {
  await page.reload();
  return ids(page);
}

/** In: page, panel name ("All" | "Media" | "Overlays" | "Models"). Out: the indicator button. */
const tab = (page, name) => page.locator(".layers-panel-tab").filter({ has: page.getByRole("img", { name, exact: true }) });

/** In: page. Out: element rows' sprite ids in DOM order (collapsed rows included). */
const listedSprites = (page) =>
  page.evaluate(() => [...document.querySelectorAll("#layers-list .element-item")].map((r) => r.dataset.spriteId));

/** In: page. Out: { [spriteId]: scene.isSpriteHidden(sprite) }. */
const hiddenOf = (page) => page.evaluate(() => {
  const s = window.__spineViewer.scene;
  return Object.fromEntries([...s.sprites.values()].map((x) => [x.id, s.isSpriteHidden(x)]));
});

/** In: page. Out: the current scene file's state (unset keys vanish). */
const sceneState = (page) => page.evaluate(async () =>
  JSON.parse(JSON.stringify(await window.__spineViewer.scenes.fileObject())).state);

/** In: page. Out: scene.viewOnly ({ layerId } | { category } | null). */
const viewOnly = (page) => page.evaluate(() => window.__spineViewer.scene.viewOnly);

/** In: page. Out: drawn pixel count of one synchronously rendered frame. */
const frame = (page) => page.evaluate(() => {
  const st = window.__spineViewer.stage;
  st.resize();
  st.renderOnce();
  return st.canvasPixels().drawn;
});

/** In: page, locator, dx (px; negative = to the left), startAt ("left" | "right" | "centre").
 * Out: promise resolved after the touch pointer is released.
 * Why: only touch swipes switch panels; Playwright's mouse cannot send touch pointers. */
async function swipe(page, locator, dx, startAt = "centre") {
  const b = await locator.boundingBox();
  const x = startAt === "left" ? b.x + 10 : startAt === "right" ? b.x + b.width - 10 : b.x + b.width / 2;
  const y = b.y + Math.min(b.height / 2, 12);
  await page.evaluate(({ x, y, dx }) => {
    const target = document.elementFromPoint(x, y);
    const at = (type, cx, cy) => target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, pointerId: 7, pointerType: "touch", isPrimary: true, clientX: cx, clientY: cy,
    }));
    at("pointerdown", x, y);
    at("pointermove", x + dx / 2, y + 2);
    at("pointerup", x + dx, y + 2);
    // The swipe re-renders the list: the click lands on whatever is under the release point now.
    document.elementFromPoint(x + dx, y + 2)?.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x + dx, clientY: y + 2 }));
  }, { x, y, dx });
}

/** In: page, locator, dx (px). Out: promise resolved after mouse up.
 * Why: checks that a mouse drag does not switch panels (touch only). */
async function mouseDrag(page, locator, dx) {
  const b = await locator.boundingBox();
  const x = b.x + b.width - 10, y = b.y + Math.min(b.height / 2, 12);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + 2);
  await page.mouse.move(x + dx, y + 2);
  await page.mouse.up();
}

test("indicators switch panels; each panel lists every layer and only its elements", async ({ page }) => {
  await bootEditor(page);
  const [spine, image] = await addImageSprite(page);
  await page.locator("#layers-new-name").fill("Top");
  await page.locator("#layers-add").click();
  const layerNames = page.locator("#layers-list .layer-name");

  // Icons with accessible names, All first and pressed.
  for (const name of ["All", "Media", "Overlays", "Models"]) await expect(tab(page, name)).toHaveCount(1);
  await expect(page.locator(".layers-panel-tab")).toHaveCount(4);
  // Each icon is masked with its served SVG (MIT Pixelarticons in assets/icons/).
  const icons = await page.locator("#layers-panel .layers-icon").evaluateAll((els) =>
    Promise.all(els.map(async (el) => {
      const url = getComputedStyle(el).maskImage.match(/url\("?([^")]+)/)?.[1];
      return { url, ok: !!url && (await fetch(url)).ok, w: el.getBoundingClientRect().width };
    })));
  expect(icons.map((i) => i.url.replace(/^.*\/assets\//, "assets/")).slice(0, 4))
    .toEqual(["grid-3x3", "image", "message", "human"].map((n) => `assets/icons/${n}.svg`));
  for (const i of icons) expect(i).toMatchObject({ ok: true, w: 16 });
  await expect(tab(page, "All")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".layers-category")).toBeHidden();
  expect(await listedSprites(page)).toEqual([spine, image]);
  expect(await frame(page)).toBeGreaterThan(500);

  await tab(page, "Media").click();
  await expect(tab(page, "Media")).toHaveAttribute("aria-pressed", "true");
  await expect(tab(page, "All")).toHaveAttribute("aria-pressed", "false");
  await expect(layerNames).toHaveText(["Layer 1", "Top"]);
  expect(await listedSprites(page)).toEqual([image]);
  // Entering a category shows only that category (editor-only, not saved).
  expect(await viewOnly(page)).toEqual({ category: "media" });
  expect(await hiddenOf(page)).toEqual({ [spine]: true, [image]: false });
  await expect(page.locator(".category-eye")).toHaveAttribute("data-state", "only");
  expect((await sceneState(page)).viewOnly).toBeUndefined();

  // Overlays: nothing maps there yet; layers listed with no elements, nothing drawn.
  await tab(page, "Overlays").click();
  await expect(layerNames).toHaveText(["Layer 1", "Top"]);
  expect(await listedSprites(page)).toEqual([]);
  expect(await viewOnly(page)).toEqual({ category: "overlays" });
  expect(await frame(page)).toBe(0);

  await tab(page, "Models").click();
  expect(await listedSprites(page)).toEqual([spine]);
  expect(await viewOnly(page)).toEqual({ category: "models" });
  expect(await hiddenOf(page)).toEqual({ [spine]: false, [image]: true });

  // All clears the category view-only.
  await tab(page, "All").click();
  expect(await viewOnly(page)).toBeNull();
  expect(await listedSprites(page)).toEqual([spine, image]);
  expect(await hiddenOf(page)).toEqual({ [spine]: false, [image]: false });
  expect(await frame(page)).toBeGreaterThan(500); // the Spine sprite animates: no exact count
});

test("touch swipes switch panels, mouse drags do not; a swipe does not press the button it starts on", async ({ page }) => {
  await bootEditor(page);
  const [spine, image] = await addImageSprite(page);
  const list = page.locator("#layers-list");

  // A mouse drag never switches panels (touchscreens only, owner 2026-12-15).
  await mouseDrag(page, list, -150);
  await expect(tab(page, "All")).toHaveAttribute("aria-pressed", "true");

  // Swipe left = next panel, starting on an element's eye; its click is swallowed.
  const eye = page.locator(`#layers-list .element-item[data-sprite-id="${spine}"] .element-eye`);
  await swipe(page, eye, -120);
  await expect(tab(page, "Media")).toHaveAttribute("aria-pressed", "true");
  expect((await page.evaluate((id) => window.__spineViewer.elements.flags(id), spine)).hidden).toBe(false);
  expect(await listedSprites(page)).toEqual([image]);

  await swipe(page, list, -150, "right");
  await expect(tab(page, "Overlays")).toHaveAttribute("aria-pressed", "true");
  await swipe(page, list, -150, "right");
  await expect(tab(page, "Models")).toHaveAttribute("aria-pressed", "true");
  await swipe(page, list, -150, "right"); // no panel after Models
  await expect(tab(page, "Models")).toHaveAttribute("aria-pressed", "true");
  // Swipe right = previous panel; a short swipe does nothing.
  await swipe(page, list, 150, "left");
  await expect(tab(page, "Overlays")).toHaveAttribute("aria-pressed", "true");
  await swipe(page, list, 15, "left");
  await expect(tab(page, "Overlays")).toHaveAttribute("aria-pressed", "true");
  await swipe(page, list, 150, "left");
  await expect(tab(page, "Media")).toHaveAttribute("aria-pressed", "true");
  expect(await viewOnly(page)).toEqual({ category: "media" });
  await swipe(page, list, 150, "left");
  await expect(tab(page, "All")).toHaveAttribute("aria-pressed", "true");
  expect(await viewOnly(page)).toBeNull();
});

test("category eye cycles only -> hidden (saved) -> normal; category lock is saved", async ({ page }) => {
  await bootEditor(page);
  let [spine, image] = await addImageSprite(page);
  const eye = page.locator(".category-eye");
  const lock = page.locator(".category-lock");

  await tab(page, "Media").click();
  await expect(eye).toHaveAttribute("data-state", "only");
  await expect(eye).toHaveAttribute("aria-pressed", "mixed");

  await eye.click();
  await expect(eye).toHaveAttribute("data-state", "hidden");
  await expect(eye).toHaveAttribute("aria-pressed", "true");
  expect(await viewOnly(page)).toBeNull();
  expect(await hiddenOf(page)).toEqual({ [spine]: false, [image]: true });
  expect((await sceneState(page)).categoryFlags).toEqual({ media: { hidden: true } });

  await lock.click();
  await expect(lock).toHaveAttribute("aria-pressed", "true");
  expect((await sceneState(page)).categoryFlags).toEqual({ media: { hidden: true, locked: true } });
  expect(await page.evaluate((id) => {
    const s = window.__spineViewer.scene, x = s.sprites.get(id);
    return [s.isSpriteLocked(x), x.locked];
  }, image)).toEqual([true, false]);

  // Saved: after a reload the list starts on All; Media stays hidden (no view-only over it).
  [spine, image] = await reloadIds(page);
  await expect(tab(page, "All")).toHaveAttribute("aria-pressed", "true");
  expect(await hiddenOf(page)).toEqual({ [spine]: false, [image]: true });
  await tab(page, "Media").click();
  await expect(eye).toHaveAttribute("data-state", "hidden");
  await expect(lock).toHaveAttribute("aria-pressed", "true");
  expect(await viewOnly(page)).toBeNull();

  // Hidden -> normal: nothing hidden, no view-only, flag cleared from the file.
  await eye.click();
  await expect(eye).toHaveAttribute("data-state", "visible");
  await expect(eye).toHaveAttribute("aria-pressed", "false");
  expect(await viewOnly(page)).toBeNull();
  expect(await hiddenOf(page)).toEqual({ [spine]: false, [image]: false });
  // Normal -> only.
  await eye.click();
  await expect(eye).toHaveAttribute("data-state", "only");
  expect(await viewOnly(page)).toEqual({ category: "media" });

  await lock.click();
  await expect(lock).toHaveAttribute("aria-pressed", "false");
  expect((await sceneState(page)).categoryFlags).toBeUndefined();
});

test("layer collapse hides its element rows and is not saved", async ({ page }) => {
  await bootEditor(page);
  const [spine, image] = await addImageSprite(page);
  const arrow = page.locator("#layers-list .layer-collapse").first();
  const rows = page.locator("#layers-list .element-item");
  const before = await sceneState(page);

  await expect(arrow).toHaveAttribute("aria-expanded", "true");
  await expect(rows).toHaveCount(2);
  await arrow.click();
  await expect(arrow).toHaveAttribute("aria-expanded", "false");
  await expect(rows.first()).toBeHidden();
  await expect(rows.last()).toBeHidden();
  // The layer row stays, with its arrow on the left of the name.
  const [a, n] = await Promise.all([arrow, page.locator("#layers-list .layer-name").first()].map((l) => l.boundingBox()));
  expect(a.x + a.width).toBeLessThanOrEqual(n.x + 1);
  expect(await sceneState(page)).toEqual(before);
  // Still collapsed after a flag change and on another panel.
  await page.locator(`#layers-list .element-item[data-sprite-id="${image}"] .element-lock`).evaluate((b) => b.click());
  await expect(rows.last()).toBeHidden();
  await tab(page, "Models").click();
  await expect(page.locator(`#layers-list .element-item[data-sprite-id="${spine}"]`)).toBeHidden();
  await tab(page, "All").click();

  await reloadIds(page);
  await expect(arrow).toHaveAttribute("aria-expanded", "true");
  await expect(rows.first()).toBeVisible();
  await arrow.click();
  await arrow.click();
  await expect(rows.first()).toBeVisible();
});

test("layer eye cycles visible -> hidden (saved) -> only (not saved) -> visible; element flags kept; layer lock saved", async ({ page }) => {
  await bootEditor(page);
  let [spine, image] = await addImageSprite(page);
  const top = await page.evaluate((image) => {
    const s = window.__spineViewer.scene, id = s.addLayer("Top");
    s.setSpriteLayer(image, id);
    return id;
  }, image);
  // An element flag that must survive every group state.
  await page.locator(`#layers-list .element-item[data-sprite-id="${spine}"] .element-lock`).click();
  const row = page.locator('#layers-list .layer-item[data-layer-id="layer-1"]');
  const eye = row.locator(".layer-eye");
  const lock = row.locator(".layer-lock");

  await expect(eye).toHaveAttribute("data-state", "visible");
  await expect(eye).toHaveAttribute("aria-pressed", "false");
  await eye.click();
  await expect(eye).toHaveAttribute("data-state", "hidden");
  await expect(eye).toHaveAttribute("aria-pressed", "true");
  await expect(eye).toBeFocused();
  expect(await hiddenOf(page)).toEqual({ [spine]: true, [image]: false });
  expect((await sceneState(page)).layers).toEqual([{ id: "layer-1", name: "Layer 1", hidden: true }, { id: top, name: "Top" }]);

  [spine, image] = await reloadIds(page);
  await expect(eye).toHaveAttribute("data-state", "hidden");
  expect(await hiddenOf(page)).toEqual({ [spine]: true, [image]: false });

  await eye.click();
  await expect(eye).toHaveAttribute("data-state", "only");
  await expect(eye).toHaveAttribute("aria-pressed", "mixed");
  expect(await viewOnly(page)).toEqual({ layerId: "layer-1" });
  expect(await hiddenOf(page)).toEqual({ [spine]: false, [image]: true });
  let state = await sceneState(page);
  expect(state.layers).toEqual([{ id: "layer-1", name: "Layer 1" }, { id: top, name: "Top" }]);
  expect(state.viewOnly).toBeUndefined();

  await eye.click();
  await expect(eye).toHaveAttribute("data-state", "visible");
  expect(await viewOnly(page)).toBeNull();
  expect(await hiddenOf(page)).toEqual({ [spine]: false, [image]: false });
  expect((await page.evaluate((id) => window.__spineViewer.elements.flags(id), spine)).locked).toBe(true);

  // Layer lock: separate from the element flag, saved.
  await lock.click();
  await expect(lock).toHaveAttribute("aria-pressed", "true");
  state = await sceneState(page);
  expect(state.layers[0]).toEqual({ id: "layer-1", name: "Layer 1", locked: true });
  [spine, image] = await reloadIds(page);
  await expect(lock).toHaveAttribute("aria-pressed", "true");
  await lock.click();
  await expect(lock).toHaveAttribute("aria-pressed", "false");
  expect((await page.evaluate((id) => window.__spineViewer.elements.flags(id), spine)).locked).toBe(true);
  expect((await sceneState(page)).layers[0]).toEqual({ id: "layer-1", name: "Layer 1" });
});
