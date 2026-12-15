/**
 * Element rows of the docked layers list (B-007, owner D3), through real
 * clicks: rows under their layer (type icon and name left; eye, lock, edit
 * right), select on name click, eye hides, lock blocks a drag, rows follow
 * layer moves and removals, and Edit targets the row without selecting it.
 *
 * INDEX
 *   spriteIds        sprite ids in scene order
 *   listRows         the list's rows in DOM order: layer names and element sprite ids
 *   elementRow       locator of one sprite's element row
 *   addImageSprite   add the sample image sprite and wait until it is loaded
 *   frame            render one frame; drawn pixel count
 *   layoutOf         a sprite's layout fractions { x, y, fw, fh }
 *   centreOnPage     a sprite's rendered centre in page px
 *   realDrag         a real mouse drag (down, two moves, up)
 *   reloadEditor     reload and wait for every sprite to load
 */
import { test, expect } from "playwright/test";
import { bootEditor, evalIn, waitTruthy } from "./helpers.js";

const IMAGE = "samples/sample.png";

/** In: page. Out: sprite ids in scene order.
 * Why: ids change on reload; tests re-read them. */
const spriteIds = (page) => page.evaluate(() => window.__spineViewer.sprites().map((s) => s.id));

/** In: page. Out: [{ layer: name } | { sprite: id, layer: data-layer-id }] in DOM order.
 * Why: "under its layer" means after that layer's row and before the next one. */
const listRows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("#layers-list > .layer-item")].map((row) =>
      row.classList.contains("element-item")
        ? { sprite: row.dataset.spriteId, layer: row.dataset.layerId }
        : { layer: row.querySelector(".layer-name").textContent }
    )
  );

/** In: page, sprite id. Out: locator of that sprite's element row.
 * Why: every test clicks buttons inside one row. */
const elementRow = (page, id) => page.locator(`#layers-list .element-item[data-sprite-id="${id}"]`);

/** In: page. Out: id of the new sample image sprite, once every sprite is loaded.
 * Why: a second element (another kind) next to the default Spine sprite. */
async function addImageSprite(page) {
  const before = await spriteIds(page);
  await evalIn(page, `window.__spineViewer.addSprite(${JSON.stringify(IMAGE)}); true`);
  await waitTruthy(page, `window.__spineViewer.sprites().length === ${before.length + 1}`);
  await waitTruthy(page, `window.__spineViewer.players.every((p) => !!p.skeleton)`);
  return (await spriteIds(page)).find((id) => !before.includes(id));
}

/** In: page. Out: drawn pixel count of one synchronously rendered frame.
 * Why: a hidden sprite is not drawn in the editor (applyHidden). */
const frame = (page) =>
  evalIn(page, `(() => { const st = window.__spineViewer.stage; st.resize(); st.renderOnce(); return st.canvasPixels().drawn; })()`);

/** In: page, sprite id. Out: { x, y, fw, fh } of the sprite's layout config.
 * Why: a move shows up as a change in these canvas fractions. */
const layoutOf = (page, id) =>
  page.evaluate((spriteId) => {
    const v = window.__spineViewer;
    const c = v.players[v.sprites().findIndex((s) => s.id === spriteId)].layoutConfig;
    return { x: c.x, y: c.y, fw: c.fw, fh: c.fh };
  }, id);

/** In: page, sprite id. Out: { x, y } centre of the sprite's rendered rect, in page px.
 * Why: real drags need page coordinates. */
const centreOnPage = (page, id) =>
  page.evaluate((spriteId) => {
    const v = window.__spineViewer;
    const c = v.activeCanvas;
    const r = v.players[v.sprites().findIndex((s) => s.id === spriteId)].modelRect(c.clientWidth, c.clientHeight);
    const box = c.getBoundingClientRect();
    return { x: box.left + (r.left + r.right) / 2, y: box.top + (r.top + r.bottom) / 2 };
  }, id);

/** In: page, from { x, y } (page px), dx, dy. Out: promise resolved after mouse up.
 * Why: drags must go through the real pointer path. */
async function realDrag(page, from, dx, dy) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2);
  await page.mouse.move(from.x + dx, from.y + dy);
  await page.mouse.up();
}

/** In: page, expected sprite count. Out: promise resolved once every sprite is loaded again.
 * Why: flags must survive a reload; the rows are rebuilt from the restored scene. */
async function reloadEditor(page, count) {
  await page.reload();
  await waitTruthy(page, `window.__spineViewer?.sprites().length === ${count} && window.__spineViewer.players.every((p) => !!p.skeleton)`);
}

test("element rows sit under their layer: type icon and name left, eye / lock / edit right", async ({ page }) => {
  await bootEditor(page);
  const [spine] = await spriteIds(page);
  const image = await addImageSprite(page);
  await page.locator("#layers-new-name").fill("Top");
  await page.locator("#layers-add").click();

  // Layer 1 holds both elements, in stage draw order (bottom to top); "Top" holds none.
  const order = await page.evaluate(() => window.__spineViewer.perspective.drawOrder());
  expect(order).toEqual([spine, image]);
  expect(await listRows(page)).toEqual([
    { layer: "Layer 1" },
    { sprite: spine, layer: "layer-1" },
    { sprite: image, layer: "layer-1" },
    { layer: "Top" },
  ]);
  // The layer row's name is still the first .layer-name (layers.spec.js relies on it).
  await expect(page.locator("#layers-list .layer-name").first()).toHaveText("Layer 1");

  for (const id of [spine, image]) {
    const row = elementRow(page, id);
    // DOM order: type icon, name, then the button group with eye, lock, edit.
    expect(await row.evaluate((r) => [...r.children].map((c) => c.className))).toEqual([
      "layers-icon element-kind",
      "element-name",
      "element-actions",
    ]);
    expect(await row.locator(".element-actions > button").evaluateAll((bs) => bs.map((b) => b.className)))
      .toEqual(["element-eye", "element-lock", "element-edit"]);
    // On screen: mark left of the name; the buttons to the right of the name, left to right.
    const [kind, name, eye, lock, edit] = await Promise.all(
      [".element-kind", ".element-name", ".element-eye", ".element-lock", ".element-edit"].map((s) =>
        row.locator(s).boundingBox()
      )
    );
    expect(kind.x + kind.width).toBeLessThanOrEqual(name.x + 1);
    expect(eye.x).toBeGreaterThanOrEqual(name.x + name.width - 1);
    expect(lock.x).toBeGreaterThan(eye.x);
    expect(edit.x).toBeGreaterThan(lock.x);
    await expect(row.locator(".element-eye")).toHaveAttribute("aria-pressed", "false");
    await expect(row.locator(".element-lock")).toHaveAttribute("aria-pressed", "false");
  }
  // B-057: type icons (Pixelarticons, no text) with an accessible name.
  await expect(elementRow(page, spine).getByRole("img", { name: "Spine model" })).toBeVisible();
  await expect(elementRow(page, image).getByRole("img", { name: "Image" })).toBeVisible();
  await expect(elementRow(page, image).locator(".element-kind")).toHaveText("");
  await expect(elementRow(page, image).locator(".element-name")).not.toHaveText("");

  // The newly added image is active, and only its row is marked current.
  expect(await page.evaluate(() => window.__spineViewer.activeId)).toBe(image);
  await expect(elementRow(page, image)).toHaveAttribute("aria-current", "true");
  await expect(elementRow(page, spine)).not.toHaveAttribute("aria-current", /.*/);
});

test("clicking an element's name selects that sprite", async ({ page }) => {
  await bootEditor(page);
  const [spine] = await spriteIds(page);
  const image = await addImageSprite(page);
  const active = () => page.evaluate(() => window.__spineViewer.activeId);
  await expect.poll(active).toBe(image);

  await elementRow(page, spine).locator(".element-name").click();
  await expect.poll(active).toBe(spine);
  await expect(elementRow(page, spine)).toHaveAttribute("aria-current", "true");
  await expect(elementRow(page, image)).not.toHaveAttribute("aria-current", /.*/);

  await elementRow(page, image).locator(".element-name").click();
  await expect.poll(active).toBe(image);
  await expect(elementRow(page, image)).toHaveAttribute("aria-current", "true");
});

test("the eye hides an element (not drawn) and the hidden state survives a reload", async ({ page }) => {
  await bootEditor(page);
  const spine = (await spriteIds(page))[0];
  const visible = await frame(page);
  expect(visible).toBeGreaterThan(500);

  const eye = elementRow(page, spine).locator(".element-eye");
  await eye.click();
  await expect(eye).toHaveAttribute("aria-pressed", "true");
  await expect(eye).toBeFocused(); // updated in place, not rebuilt
  expect((await page.evaluate((id) => window.__spineViewer.elements.flags(id), spine)).hidden).toBe(true);
  expect(await frame(page)).toBe(0);

  await reloadEditor(page, 1);
  const again = (await spriteIds(page))[0];
  expect((await page.evaluate((id) => window.__spineViewer.elements.flags(id), again)).hidden).toBe(true);
  const eyeAgain = elementRow(page, again).locator(".element-eye");
  await expect(eyeAgain).toHaveAttribute("aria-pressed", "true");
  expect(await frame(page)).toBe(0);

  // Pressing it again shows the element.
  await eyeAgain.click();
  await expect(eyeAgain).toHaveAttribute("aria-pressed", "false");
  expect((await page.evaluate((id) => window.__spineViewer.elements.flags(id), again)).hidden).toBe(false);
  expect(await frame(page)).toBeGreaterThan(500);
});

test("the lock blocks a real drag in edit mode and survives a reload", async ({ page }) => {
  await bootEditor(page);
  const spine = (await spriteIds(page))[0];
  await page.locator("#edit-btn").click();

  const lock = elementRow(page, spine).locator(".element-lock");
  await lock.click();
  await expect(lock).toHaveAttribute("aria-pressed", "true");
  expect((await page.evaluate((id) => window.__spineViewer.elements.flags(id), spine)).locked).toBe(true);
  const locked = await layoutOf(page, spine);
  await realDrag(page, await centreOnPage(page, spine), 60, -30);
  expect(await layoutOf(page, spine)).toEqual(locked);

  await reloadEditor(page, 1);
  const again = (await spriteIds(page))[0];
  const lockAgain = elementRow(page, again).locator(".element-lock");
  await expect(lockAgain).toHaveAttribute("aria-pressed", "true");
  await page.locator("#edit-btn").click(); // edit mode starts off after a reload
  const restored = await layoutOf(page, again);
  await realDrag(page, await centreOnPage(page, again), 60, -30);
  expect(await layoutOf(page, again)).toEqual(restored);

  // Unlocked through the same button, the drag moves it.
  await lockAgain.click();
  await expect(lockAgain).toHaveAttribute("aria-pressed", "false");
  await realDrag(page, await centreOnPage(page, again), 60, -30);
  expect((await layoutOf(page, again)).x).not.toBe(restored.x);
});

test("moving an element to another layer moves its row; removing it removes its row", async ({ page }) => {
  await bootEditor(page);
  const [spine] = await spriteIds(page);
  const image = await addImageSprite(page);
  await page.locator("#layers-new-name").fill("Top");
  await page.locator("#layers-add").click();
  const top = await page.evaluate(() => window.__spineViewer.layers.list().find((l) => l.name === "Top").id);

  // The image is active; the inspector's layer select moves it to "Top".
  expect(await page.evaluate(() => window.__spineViewer.activeId)).toBe(image);
  await page.locator("#layer-select").selectOption(top);
  await expect.poll(() => listRows(page)).toEqual([
    { layer: "Layer 1" },
    { sprite: spine, layer: "layer-1" },
    { layer: "Top" },
    { sprite: image, layer: top },
  ]);

  // Selected through its row, then removed with the Delete key: its row goes too.
  await elementRow(page, image).locator(".element-name").click();
  await expect.poll(() => page.evaluate(() => window.__spineViewer.activeId)).toBe(image);
  await page.keyboard.press("Delete");
  await expect.poll(() => spriteIds(page)).toEqual([spine]);
  await expect(elementRow(page, image)).toHaveCount(0);
  expect(await listRows(page)).toEqual([
    { layer: "Layer 1" },
    { sprite: spine, layer: "layer-1" },
    { layer: "Top" },
  ]);
});

test("the layer-row Edit previews that element without selecting it", async ({ page }) => {
  await bootEditor(page);
  const spine = (await spriteIds(page))[0];
  const image = await addImageSprite(page);
  const open = elementRow(page, spine).locator(".element-edit");
  const dialog = page.locator("#asset-configurer-dialog");
  await open.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  await expect(dialog.locator("[data-viewer-animation]")).toBeVisible();
  await page.locator("#asset-configurer-close").click();
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  expect(await page.evaluate(() => window.__spineViewer.activeId)).toBe(image);
});
