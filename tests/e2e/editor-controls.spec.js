import { test, expect } from "playwright/test";
import { bootEditor, selectBackground } from "./helpers.js";

/** In: editor page with a loaded active sprite.
 * Out: active sprite center in viewport pixels.
 * Why: drag tests should use real pointer input on the shared canvas. */
function activeCenterOnPage(page) {
  return page.evaluate(() => {
    const r = document.querySelector("#stage-canvas").getBoundingClientRect();
    const center = window.__spineViewer.activeCenter;
    return { x: r.left + center.x, y: r.top + center.y };
  });
}

/** In: editor page with an active sprite.
 * Out: height of the rendered sprite bounds, in CSS pixels, or null while the sprite has no box yet.
 * Why: a stable control value must also keep the rendered size unchanged; null (not a throw)
 *   lets `expect.poll` retry right after a reload, before the model is laid out. */
function activeHeight(page) {
  return page.evaluate(() => {
    const c = document.querySelector("#stage-canvas");
    const r = window.__spineViewer.player?.modelRect(c.clientWidth, c.clientHeight);
    return r ? r.bottom - r.top : null;
  });
}

/** In: page and numeric scale text.
 * Out: promise resolving after committing the typed value.
 * Why: exercise the same keyboard path as the editor user. */
async function enterScale(page, text) {
  const field = page.locator("#scale-number");
  await field.fill(text, { timeout: 2000 });
  await field.press("Enter");
}

test("a scaled sprite keeps its scale and rendered height after drag and reload", async ({ page }) => {
  await bootEditor(page);
  const slider = page.locator("#scale-range");
  await slider.fill("1.35");
  await page.locator("#edit-btn").click();
  const before = await activeHeight(page);
  const { x, y } = await activeCenterOnPage(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 35, y + 20);
  await page.mouse.up();
  await expect(slider).toHaveValue("1.35", { timeout: 2000 });
  expect(await activeHeight(page)).toBeCloseTo(before, 1);

  await page.reload();
  await expect(slider).toHaveValue("1.35");
  await expect.poll(() => activeHeight(page)).toBeCloseTo(before, 1);
});

/** In: page. Out: the active sprite's layoutConfig scale.
 * Why: B-044 checks the applied scale, not only what the inputs show. */
const activeScale = (page) => page.evaluate(() => window.__spineViewer.player.layoutConfig.scale);

test("scale accepts numeric input, clamps below 0.1 and restores blank input", async ({ page }) => {
  await bootEditor(page);
  const slider = page.locator("#scale-range");
  const field = page.locator("#scale-number");
  await enterScale(page, "1.37");
  await expect(slider).toHaveValue("1.37");
  await enterScale(page, "8");
  await expect(slider).toHaveValue("8");
  await enterScale(page, "0.01");
  await expect(field).toHaveValue("0.10");
  await expect(slider).toHaveValue("0.1");
  await enterScale(page, "3");
  await enterScale(page, "");
  await expect(field).toHaveValue("3.00");
});

test("B-044: the slider goes to 10×, the field has no upper limit, and the scale survives reload", async ({ page }) => {
  await bootEditor(page);
  const slider = page.locator("#scale-range");
  const field = page.locator("#scale-number");
  await expect(slider).toHaveAttribute("max", "10");
  expect(await field.getAttribute("max")).toBeNull();
  await slider.fill("10");
  await expect(field).toHaveValue("10.00");
  expect(await activeScale(page)).toBe(10);

  // Typed values above the slider: the field keeps them, the slider shows its max.
  await enterScale(page, "25");
  await expect(field).toHaveValue("25.00");
  await expect(slider).toHaveValue("10");
  expect(await activeScale(page)).toBe(25);
  await enterScale(page, "");
  await expect(field).toHaveValue("25.00");

  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton);
  await expect.poll(() => activeScale(page)).toBe(25);
  await expect(field).toHaveValue("25.00");
  await expect(slider).toHaveValue("10");

  // A saved scale of 7 (above the old 5× cap) also loads unchanged.
  await enterScale(page, "7");
  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton);
  await expect.poll(() => activeScale(page)).toBe(7);
  await expect(slider).toHaveValue("7");
});

/** In: page. Out: the active sprite's on-screen box size as multiples of the canvas
 *   ({ w, h }: fw/fh × scale).
 * Why: the + key and the resize handle change fw/fh; the old caps stopped the box at 5×. */
const boxMultiple = (page) => page.evaluate(() => {
  const cfg = window.__spineViewer.player.layoutConfig;
  return { w: cfg.fw * (cfg.scale || 1), h: cfg.fh * (cfg.scale || 1) };
});

test("B-044: the + key and the resize handle grow a sprite past 5× (and 10×) the canvas", async ({ page }) => {
  await bootEditor(page);
  // + key: at scale 25 the box is already beyond the old 5× cap; + must still grow it.
  await enterScale(page, "25"); // Enter blurs the field, so keys reach the stage
  const before = await boxMultiple(page);
  expect(before.h).toBeGreaterThan(5);
  await page.keyboard.press("+");
  const after = await boxMultiple(page);
  expect(after.h).toBeCloseTo(before.h * 1.1, 3);
  expect(after.h).toBeGreaterThan(10);

  // Resize handle at scale 1: one long outward drag from a small box grows it more than 5×.
  await enterScale(page, "1");
  for (let i = 0; i < 16; i++) await page.keyboard.press("-");
  await page.locator("#edit-btn").click();
  const id = await page.evaluate(() => window.__spineViewer.activeId);
  const handle = page.locator(`.edit-overlay[data-sprite-id="${id}"] .edit-resize`);
  const start = await boxMultiple(page);
  const hb = await handle.boundingBox();
  const { x: cx, y: cy } = await activeCenterOnPage(page);
  const hx = hb.x + hb.width / 2;
  const hy = hb.y + hb.height / 2;
  await page.mouse.move(hx, hy);
  await page.mouse.down();
  // 8× the centre-to-handle distance (stays inside the viewport for a small box).
  await page.mouse.move(cx + (hx - cx) * 8, cy + (hy - cy) * 8, { steps: 6 });
  await page.mouse.up();
  const grown = await boxMultiple(page);
  expect(grown.h / start.h).toBeGreaterThan(5);
});

test("perspective pose changes do not resize the scale track", async ({ page }) => {
  await bootEditor(page);
  await selectBackground(page, "anime:bg-street.jpg");
  await page.waitForFunction(() => window.__spineViewer.perspective.frame.kind === "image");
  await page.locator("#perspective-btn").click();
  await page.getByRole("button", { name: "Two 6 ft posts" }).click();
  const c = await page.locator("#stage-canvas").boundingBox();
  for (const [x, y] of [[.57, .79], [.57, .49], [.78, .57], [.78, .45]]) {
    await page.mouse.click(c.x + c.width * x, c.y + c.height * y);
  }
  await expect(page.locator("#persp-status")).toContainText("Solved");
  const slider = page.locator("#scale-range");
  const standing = await slider.boundingBox();
  await slider.fill("1.35");
  await expect(page.locator("#scale-value")).toContainText("midair");
  const midair = await slider.boundingBox();
  expect(midair.width).toBeCloseTo(standing.width, 1);
  expect(midair.x).toBeCloseTo(standing.x, 1);
  await enterScale(page, "0.5");
  await expect(slider).toHaveValue("0.5");
  await expect(page.locator("#scale-value")).toContainText("sitting");
});

test("only the selected sprite has an edit box", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#edit-btn").click();
  const boxes = page.locator(".edit-overlay:not(.warning-only)");
  await expect(boxes).toHaveCount(1);
  const first = await boxes.getAttribute("data-sprite-id");
  const second = await page.evaluate(() => window.__spineViewer.addSprite("hero41").id);
  expect(second).not.toBe(first);
  await expect(boxes).toHaveCount(1, { timeout: 2000 });
  await expect(boxes).toHaveAttribute("data-sprite-id", second, { timeout: 2000 });
  await expect(boxes).toBeVisible();
});

/** In: editor page with a loaded active sprite.
 * Out: the active sprite's on-screen rect { left, right, top, bottom } in canvas CSS px.
 * Why: mirroring must leave the sprite's box where it is (B-025). */
function activeRect(page) {
  return page.evaluate(() => {
    const c = document.querySelector("#stage-canvas");
    return window.__spineViewer.player.modelRect(c.clientWidth, c.clientHeight);
  });
}

/** In: two rects from activeRect.
 * Out: no return value; fails unless centre and size match within 1 px.
 * Why: B-025: Mirror flips the sprite about its own centre, so the box is unchanged. */
function expectSameBox(actual, expected) {
  const cx = (r) => (r.left + r.right) / 2;
  const cy = (r) => (r.top + r.bottom) / 2;
  expect(Math.abs(cx(actual) - cx(expected))).toBeLessThanOrEqual(1);
  expect(Math.abs(cy(actual) - cy(expected))).toBeLessThanOrEqual(1);
  expect(Math.abs((actual.right - actual.left) - (expected.right - expected.left))).toBeLessThanOrEqual(1);
  expect(Math.abs((actual.bottom - actual.top) - (expected.bottom - expected.top))).toBeLessThanOrEqual(1);
}

/** In: page, dx/dy in CSS px.
 * Out: promise resolving after a real mouse drag of the active sprite from its centre.
 * Why: drag tests use real pointer input on the shared canvas. */
async function dragActiveBy(page, dx, dy) {
  const { x, y } = await activeCenterOnPage(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

/** In: page.
 * Out: the active sprite's saved ground anchor ({ u, v, key }) or null.
 * Why: the anchor is read from the scene file, the same data a reload restores. */
async function savedGroundAnchor(page) {
  const file = await page.evaluate(() => window.__spineViewer.scenes.fileObject());
  return file.state.sprites[0].groundAnchor ?? null;
}

test("B-025: Mirror flips an auto-sized sprite in place and keeps its floor anchor, also after reload", async ({ page }) => {
  await bootEditor(page);
  await selectBackground(page, "anime:bg-street.jpg");
  await page.waitForFunction(() => window.__spineViewer.perspective.frame.kind === "image");
  await page.evaluate(() => {
    const p = window.__spineViewer.perspective;
    p.setGuides({ elements: [
      { id: "near", type: "post", foot: { u: .4, v: .8 }, head: { u: .4, v: .5 }, heightCm: 182.88 },
      { id: "far", type: "post", foot: { u: .6, v: .58 }, head: { u: .6, v: .46 }, heightCm: 182.88 },
    ] });
    p.setAuto(true);
  });
  await expect.poll(() => page.evaluate(() => window.__spineViewer.perspective.solved?.status)).toBe("absolute");

  // Drag the sprite (by its feet) into the left third of the stage.
  await page.locator("#edit-btn").click();
  const width = await page.evaluate(() => document.querySelector("#stage-canvas").clientWidth);
  const start = await page.evaluate(() => window.__spineViewer.activeCenter.x);
  await dragActiveBy(page, width / 4 - start, 0);
  const placed = await activeRect(page);
  expect((placed.left + placed.right) / 2).toBeLessThan(width / 3);
  const anchor = await savedGroundAnchor(page);
  expect(anchor).not.toBeNull();

  const mirror = page.locator("#mirror-check");
  await mirror.check();
  expect(await page.evaluate(() => window.__spineViewer.player.mirror)).toBe(true);
  expectSameBox(await activeRect(page), placed);
  expect(await savedGroundAnchor(page)).toEqual(anchor);

  await mirror.uncheck();
  expect(await page.evaluate(() => window.__spineViewer.player.mirror)).toBe(false);
  expectSameBox(await activeRect(page), placed);
  expect(await savedGroundAnchor(page)).toEqual(anchor);

  // A locked sprite is never re-anchored by auto-sizing, so a dropped anchor would stay lost.
  const id = await page.evaluate(() => window.__spineViewer.activeId);
  await page.evaluate((id) => window.__spineViewer.elements.setLocked(id, true), id);
  await mirror.check();
  expectSameBox(await activeRect(page), placed);
  expect(await savedGroundAnchor(page)).toEqual(anchor);
  await page.evaluate((id) => window.__spineViewer.elements.setLocked(id, false), id);

  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton && window.__spineViewer.perspective?.solved?.status === "absolute");
  await expect(mirror).toBeChecked();
  await expect.poll(async () => {
    const r = await activeRect(page);
    return Math.abs((r.left + r.right) / 2 - (placed.left + placed.right) / 2);
  }).toBeLessThanOrEqual(1);
  expectSameBox(await activeRect(page), placed);
  const reloaded = await savedGroundAnchor(page);
  expect(reloaded.key).toBe(anchor.key);
  expect(reloaded.u).toBeCloseTo(anchor.u, 6);
  expect(reloaded.v).toBeCloseTo(anchor.v, 6);
});

test("B-025: a mirrored sprite follows drags and nudges, and unmirroring or mirroring a locked sprite does not move it", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#edit-btn").click();
  const width = await page.evaluate(() => document.querySelector("#stage-canvas").clientWidth);
  const start = await page.evaluate(() => window.__spineViewer.activeCenter.x);
  await dragActiveBy(page, width / 4 - start, 0);
  const placed = await activeRect(page);

  const mirror = page.locator("#mirror-check");
  await mirror.check();
  expectSameBox(await activeRect(page), placed);

  // Drag right: the mirrored sprite follows the pointer.
  await dragActiveBy(page, 80, 0);
  const dragged = await activeRect(page);
  expect(dragged.left - placed.left).toBeCloseTo(80, 0);
  // Shift+ArrowLeft nudges it 10 px left (keys are ignored while the checkbox has focus).
  await mirror.blur();
  await page.keyboard.press("Shift+ArrowLeft");
  const nudged = await activeRect(page);
  expect(nudged.left - dragged.left).toBeCloseTo(-10, 0);

  await mirror.uncheck();
  expectSameBox(await activeRect(page), nudged);
  await dragActiveBy(page, -40, 0);
  const unmirrored = await activeRect(page);
  expect(unmirrored.left - nudged.left).toBeCloseTo(-40, 0);

  // Owner decision: a locked sprite may be mirrored, but mirroring must not move it.
  const id = await page.evaluate(() => window.__spineViewer.activeId);
  await page.evaluate((id) => window.__spineViewer.elements.setLocked(id, true), id);
  await mirror.check();
  expectSameBox(await activeRect(page), unmirrored);
  await mirror.uncheck();
  expectSameBox(await activeRect(page), unmirrored);
});

test("B-025: a saved mirrored sprite from an older scene file shows where it did before", async ({ page }) => {
  await bootEditor(page);
  const file = await page.evaluate(() => window.__spineViewer.scenes.fileObject());
  // Older files store a mirrored sprite's x as the reflected fraction (0.7 shows at 0.3).
  Object.assign(file.state.sprites[0], { mirror: true, x: 0.7, y: 0.5, fw: 0.2, fh: 0.4, scale: 1 });
  file.name = "Legacy mirror";
  const before = await page.evaluate(() => window.__spineViewer.scenes.current());
  await page.locator("#scenes-import-file").setInputFiles({
    name: "legacy.spinal-scene.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)),
  });
  await expect.poll(() => page.evaluate(() => window.__spineViewer.scenes.current())).not.toBe(before);
  await page.waitForFunction(() => window.__spineViewer.player?.skeleton && window.__spineViewer.player.mirror);
  const width = await page.evaluate(() => document.querySelector("#stage-canvas").clientWidth);
  await expect.poll(async () => {
    const r = await activeRect(page);
    return (r.left + r.right) / 2 / width;
  }).toBeCloseTo(0.3, 3);
  // Saving keeps the stored form, so older builds still read the file the same way.
  const saved = await page.evaluate(() => window.__spineViewer.scenes.fileObject());
  expect(saved.state.sprites[0].x).toBeCloseTo(0.7, 6);
  expect(saved.state.sprites[0].mirror).toBe(true);
});

test("scene rename works without a native prompt and persists across reload", async ({ page }) => {
  await page.addInitScript(() => { window.prompt = undefined; });
  await bootEditor(page);
  await page.locator("#scenes-btn").click();
  await page.getByTitle("Rename scene").click();
  const field = page.getByRole("textbox", { name: "Scene name" });
  await field.fill("  New scene name  ", { timeout: 2000 });
  await field.press("Enter");
  await expect(page.locator(".scene-item.active .scene-load")).toHaveText("New scene name (current)");
  await page.reload();
  await page.locator("#scenes-btn").click();
  await expect(page.locator(".scene-item.active .scene-load")).toHaveText("New scene name (current)");
  await page.getByTitle("Rename scene").click();
  await field.fill("Discard this");
  await field.press("Escape");
  await expect(page.locator(".scene-item.active .scene-load")).toHaveText("New scene name (current)");
});
