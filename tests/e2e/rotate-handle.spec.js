/**
 * rotate-handle.spec.js: B-031b on-stage rotation (src/editor/stage/rotate-handle.js).
 * In edit mode, a real mouse drag that starts just outside a corner of the active
 * sprite's edit box rotates the sprite around the box centre; Shift snaps to 15°;
 * locked sprites never rotate; it holds at 200 % view zoom; the resize handle and
 * the remove button keep working and take priority.
 *
 * INDEX
 *   geometry      the active sprite's box (stage px), rotation and the canvas-to-page transform
 *   toPage        a stage point -> page px
 *   cornerZone    page point `out` stage px diagonally outside one corner of the (turned) box
 *   turned        a page point turned around the box centre by some degrees
 *   arcDrag       a real mouse drag along an arc around the box centre
 *   cursor        the stage canvas's computed cursor
 *   savedRotation the active sprite's rotation in the saved scene file
 *   setZoomField  type a percentage into the zoom field (as in zoom.spec.js)
 *   bootSmall     boot the editor and halve the default sprite through the scale field
 */
import { test, expect } from "playwright/test";
import { bootEditor } from "./helpers.js";

/** In: page with an active sprite.
 * Out: { left, top, k, cx, cy, hw, hh, rotation }: canvas page origin and zoom, box centre and half size in stage px.
 * Why: every pointer position in these tests is derived from the box the editor draws. */
const geometry = (page) =>
  page.evaluate(() => {
    const v = window.__spineViewer;
    const c = v.activeCanvas;
    const r = c.getBoundingClientRect();
    const m = v.player.modelRect(c.clientWidth, c.clientHeight);
    return {
      left: r.left, top: r.top, k: r.width / c.clientWidth,
      cx: (m.left + m.right) / 2, cy: (m.top + m.bottom) / 2,
      hw: (m.right - m.left) / 2, hh: (m.bottom - m.top) / 2,
      rotation: v.player.rotation || 0,
    };
  });

/** In: geometry g, stage point x, y. Out: { x, y } in page px.
 * Why: real mouse input is in page px; the stage is scaled by the view zoom. */
const toPage = (g, x, y) => ({ x: g.left + x * g.k, y: g.top + y * g.k });

/** In: geometry g, corner signs sx, sy (-1 or 1), out (stage px beyond both edges).
 * Out: { x, y } page px of that point, turned with the box.
 * Why: the rotate zone is "just outside a corner" of the box the user sees. */
function cornerZone(g, sx, sy, out) {
  const lx = sx * (g.hw + out), ly = sy * (g.hh + out);
  const a = (g.rotation * Math.PI) / 180;
  return toPage(g, g.cx + lx * Math.cos(a) - ly * Math.sin(a), g.cy + lx * Math.sin(a) + ly * Math.cos(a));
}

/** In: geometry g, page point p, degrees (clockwise on screen).
 * Out: p turned around the box centre, in page px.
 * Why: a drag along this arc should rotate the sprite by exactly these degrees. */
function turned(g, p, degrees) {
  const c = toPage(g, g.cx, g.cy);
  const a = (degrees * Math.PI) / 180;
  const dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * Math.cos(a) - dy * Math.sin(a), y: c.y + dx * Math.sin(a) + dy * Math.cos(a) };
}

/** In: page, geometry g, start page point, degrees, { shift } (hold Shift while moving).
 * Out: promise resolved after mouse up.
 * Why: the real pointer path: pointerdown on the canvas, window moves along the arc, pointerup. */
async function arcDrag(page, g, from, degrees, { shift = false } = {}) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  if (shift) await page.keyboard.down("Shift");
  for (let i = 1; i <= 6; i++) {
    const p = turned(g, from, (degrees * i) / 6);
    await page.mouse.move(p.x, p.y);
  }
  await page.mouse.up();
  if (shift) await page.keyboard.up("Shift");
}

/** In: page. Out: the stage canvas's computed CSS cursor.
 * Why: the rotate zone is invisible; the cursor is its only hint. */
const cursor = (page) => page.evaluate(() => getComputedStyle(window.__spineViewer.activeCanvas).cursor);

/** In: page. Out: the active sprite's saved rotation (0 when omitted).
 * Why: a rotate drag must persist through setSpriteRotation, not just turn the model. */
const savedRotation = (page) =>
  page.evaluate(async () => {
    const v = window.__spineViewer;
    const file = await v.scenes.fileObject();
    const i = v.sprites().findIndex((s) => s.id === v.activeId);
    return file.state.sprites[i]?.rotation ?? 0;
  });

/** In: page, text typed into the zoom field. Out: promise resolved after Enter and blur.
 * Why: the real zoom control, as in zoom.spec.js. */
async function setZoomField(page, text) {
  const field = page.locator("#zoom-input");
  await field.fill(text);
  await field.press("Enter");
  await field.blur();
}

/** In: page. Out: promise resolved once the default sprite is at scale 0.5.
 * Why: the default sprite nearly fills the stage; at half size its turned corners stay on it. */
async function bootSmall(page) {
  await bootEditor(page);
  const field = page.locator("#scale-number");
  await field.fill("0.5", { timeout: 2000 });
  await field.press("Enter");
  await field.blur();
  await expect.poll(() => page.evaluate(() => window.__spineViewer.player.layoutConfig.scale)).toBe(0.5);
}

test("hovering just outside a corner shows the rotate cursor; dragging there rotates and saves", async ({ page }) => {
  await bootSmall(page);
  let g = await geometry(page);
  const zone = cornerZone(g, -1, -1, 12);
  // Not in edit mode: no rotate cursor, and a drag does nothing.
  await page.mouse.move(zone.x, zone.y);
  expect(await cursor(page)).not.toBe("alias");
  await arcDrag(page, g, zone, 30);
  expect((await geometry(page)).rotation).toBe(0);

  await page.locator("#edit-btn").click();
  const id = await page.evaluate(() => window.__spineViewer.activeId);
  await page.mouse.move(zone.x + 1, zone.y);
  await page.mouse.move(zone.x, zone.y);
  expect(await cursor(page)).toBe("alias");
  // Inside the box and far outside the corner: no rotate cursor.
  const inside = toPage(g, g.cx, g.cy);
  await page.mouse.move(inside.x, inside.y);
  expect(await cursor(page)).not.toBe("alias");
  const far = cornerZone(g, -1, -1, 40);
  await page.mouse.move(far.x, far.y);
  expect(await cursor(page)).not.toBe("alias");

  await arcDrag(page, g, zone, 30);
  g = await geometry(page);
  expect(g.rotation).toBeCloseTo(30, 0);
  expect(await page.evaluate(() => window.__spineViewer.activeId)).toBe(id);
  expect(await savedRotation(page)).toBeCloseTo(30, 0);
  // The edit box turns with the sprite, so the zone follows the turned corner.
  const transform = await page.locator(`.edit-overlay[data-sprite-id="${id}"]`).evaluate((el) => el.style.transform);
  expect(parseFloat(transform.replace("rotate(", ""))).toBeCloseTo(g.rotation, 3);
  const turnedZone = cornerZone(g, -1, -1, 12);
  await page.mouse.move(inside.x, inside.y);
  expect(await cursor(page)).not.toBe("alias");
  await page.mouse.move(turnedZone.x, turnedZone.y);
  expect(await cursor(page)).toBe("alias");
  await arcDrag(page, g, turnedZone, -45);
  expect((await geometry(page)).rotation).toBeCloseTo(-15, 0);
});

test("Shift snaps the rotation to 15° steps", async ({ page }) => {
  await bootSmall(page);
  await page.locator("#edit-btn").click();
  const g = await geometry(page);
  await arcDrag(page, g, cornerZone(g, 1, -1, 16), 37, { shift: true });
  expect((await geometry(page)).rotation).toBe(30);
  const g2 = await geometry(page);
  await arcDrag(page, g2, cornerZone(g2, -1, -1, 12), 20, { shift: true });
  expect((await geometry(page)).rotation).toBe(45);
  expect(await savedRotation(page)).toBe(45);
});

test("a locked sprite shows no rotate cursor and does not rotate", async ({ page }) => {
  await bootSmall(page);
  await page.locator("#edit-btn").click();
  await page.evaluate(() => window.__spineViewer.elements.setLocked(window.__spineViewer.activeId, true));
  const g = await geometry(page);
  const zone = cornerZone(g, -1, -1, 12);
  await page.mouse.move(zone.x, zone.y);
  expect(await cursor(page)).not.toBe("alias");
  await arcDrag(page, g, zone, 30);
  expect((await geometry(page)).rotation).toBe(0);
  expect(await savedRotation(page)).toBe(0);
});

test("at 200 % view zoom the corner zone and the drag angle are in stage px", async ({ page }) => {
  await bootSmall(page);
  await page.locator("#edit-btn").click();
  await setZoomField(page, "200");
  // Scroll (view only) so the box's top-left corner is in the middle of the view.
  await page.evaluate(() => {
    const v = window.__spineViewer;
    const c = v.activeCanvas;
    const s = document.getElementById("stage-scroll");
    const r = c.getBoundingClientRect();
    const k = r.width / c.clientWidth;
    const m = v.player.modelRect(c.clientWidth, c.clientHeight);
    const sr = s.getBoundingClientRect();
    s.scrollLeft += r.left + m.left * k - (sr.left + s.clientWidth / 2);
    s.scrollTop += r.top + m.top * k - (sr.top + s.clientHeight / 2);
  });
  const g = await geometry(page);
  expect(g.k).toBeCloseTo(2, 1);
  // 12 stage px out (24 screen px) is in the zone; 28 stage px out (56 screen px) is not.
  const zone = cornerZone(g, -1, -1, 12);
  await page.mouse.move(zone.x, zone.y);
  expect(await cursor(page)).toBe("alias");
  const beyond = cornerZone(g, -1, -1, 28);
  await page.mouse.move(beyond.x, beyond.y);
  expect(await cursor(page)).not.toBe("alias");
  await arcDrag(page, g, zone, 20);
  expect((await geometry(page)).rotation).toBeCloseTo(20, 0);
});

test("the resize handle still resizes a rotated sprite and the remove button still removes it", async ({ page }) => {
  await bootSmall(page);
  await page.locator("#edit-btn").click();
  const id = await page.evaluate(() => window.__spineViewer.activeId);
  // Turn anticlockwise so the bottom-right handle rises clear of the bottom strip.
  const g = await geometry(page);
  await arcDrag(page, g, cornerZone(g, -1, -1, 12), -30);
  const before = await page.evaluate(() => ({ ...window.__spineViewer.player.layoutConfig, rotation: window.__spineViewer.player.rotation }));
  expect(before.rotation).toBeCloseTo(-30, 0);

  const box = await page.locator(`.edit-overlay[data-sprite-id="${id}"] .edit-resize`).boundingBox();
  const handle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const c = toPage(g, g.cx, g.cy);
  // Pull the handle 15 % towards the centre (stays on the stage); the box shrinks, rotation stays.
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await page.mouse.move(handle.x - (handle.x - c.x) * 0.075, handle.y - (handle.y - c.y) * 0.075);
  await page.mouse.move(handle.x - (handle.x - c.x) * 0.15, handle.y - (handle.y - c.y) * 0.15);
  await page.mouse.up();
  const after = await page.evaluate(() => ({ ...window.__spineViewer.player.layoutConfig, rotation: window.__spineViewer.player.rotation }));
  expect(after.fw).toBeLessThan(before.fw * 0.95);
  expect(after.rotation).toBe(before.rotation);

  // 9 stage px outside the top-right corner is in the zone and on the remove button: the button wins.
  const onButton = cornerZone(await geometry(page), 1, -1, 9);
  await page.mouse.click(onButton.x, onButton.y);
  await expect.poll(() => page.evaluate((sid) => window.__spineViewer.sprites().some((s) => s.id === sid), id)).toBe(false);
});
