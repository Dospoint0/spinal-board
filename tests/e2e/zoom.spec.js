/**
 * zoom.spec.js: the view-only stage zoom (B-038, src/editor/view-zoom/): the
 * zoom field and Fit button, Ctrl + "+" / "-" / "0", Ctrl + wheel around the
 * pointer, preview and scene loads, and that pointer edits, the perspective
 * overlay and the aspect frame stay aligned while zoomed. Zoom never changes
 * the scene file.
 *
 * INDEX
 *   view                 current zoom (measured), canvas/stage rects, scroll box
 *   setZoomField         type a percentage into the zoom field
 *   exportSceneBytes     the scene file the Export file button downloads
 *   watchPrevented       record whether the editor prevented the last keydown/wheel
 *   activeLayout         the active sprite's layout x/y fractions
 *   activeCentreOnPage   the active sprite's centre in viewport px at any zoom
 *   dragBy               real mouse drag from a point
 *   tests                field/Fit/preview/file, keys, wheel, drag, perspective + aspect frame, scene reset
 */
import { readFile } from "node:fs/promises";
import { test, expect } from "playwright/test";
import { bootEditor } from "./helpers.js";

/** In: page.
 * Out: { zoom, canvas, stage, scroll: { left, top, scrollW, clientW, rect }, cw, ch, field }.
 * Why: zoom is measured on screen (canvas rect width / canvas CSS width), not trusted from state. */
function view(page) {
  return page.evaluate(() => {
    const c = document.getElementById("stage-canvas");
    const s = document.getElementById("stage-scroll");
    const r = c.getBoundingClientRect();
    const box = (el) => { const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, width: b.width, height: b.height }; };
    return {
      zoom: r.width / c.clientWidth,
      canvas: box(c),
      stage: box(document.getElementById("stage")),
      scroll: { left: s.scrollLeft, top: s.scrollTop, scrollW: s.scrollWidth, clientW: s.clientWidth, rect: box(s), clientH: s.clientHeight },
      cw: c.clientWidth,
      ch: c.clientHeight,
      field: document.getElementById("zoom-input").value,
    };
  });
}

/** In: page, text typed into the zoom field.
 * Out: promise resolved after Enter commits it and the field loses focus.
 * Why: the field path is a real control, like the user's. */
async function setZoomField(page, text) {
  const field = page.locator("#zoom-input");
  await field.fill(text);
  await field.press("Enter");
  await field.blur(); // later shortcuts (F) must not be typed into the field
}

/** In: page.
 * Out: the bytes of the scene file the Scenes > Export file button downloads.
 * Why: "view only" is checked on the exact file a user would save. */
async function exportSceneBytes(page) {
  await page.locator("#scenes-btn").click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#scenes-export").click()]);
  return readFile(await download.path());
}

/** In: page.
 * Out: no return value; window.__lastPrevented holds defaultPrevented of the last keydown/wheel.
 * Why: proves the browser's page zoom was blocked; these listeners run after the editor's. */
async function watchPrevented(page) {
  await page.evaluate(() => {
    for (const type of ["keydown", "wheel"]) {
      window.addEventListener(type, (e) => { window.__lastPrevented = e.defaultPrevented; }, { passive: true });
    }
  });
}

/** In: page with an active sprite.
 * Out: { x, y } layout fractions (on-screen centre) of the active sprite.
 * Why: drags are compared in scene units, which zoom must not change. */
function activeLayout(page) {
  return page.evaluate(() => {
    const cfg = window.__spineViewer.player.layoutConfig;
    return { x: cfg.x, y: cfg.y };
  });
}

/** In: page with an active sprite.
 * Out: its centre in viewport px, through the current zoom and scroll.
 * Why: activeCenter is in stage px; the screen point scales with the canvas rect. */
function activeCentreOnPage(page) {
  return page.evaluate(() => {
    const c = document.getElementById("stage-canvas");
    const r = c.getBoundingClientRect();
    const k = r.width / c.clientWidth;
    const p = window.__spineViewer.activeCenter;
    return { x: r.left + p.x * k, y: r.top + p.y * k };
  });
}

/** In: page, start point { x, y } (viewport px), dx, dy (screen px).
 * Out: promise resolved after a real mouse drag.
 * Why: drags use the same pointer path as the user. */
async function dragBy(page, from, dx, dy) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 5 });
  await page.mouse.up();
}

test("zoom field and Fit only change the view: canvas size, scrolling, preview, clamping and the scene file", async ({ page }) => {
  await bootEditor(page);
  const fileBefore = await exportSceneBytes(page);
  const base = await view(page);
  expect(base.zoom).toBeCloseTo(1, 5);
  expect(base.field).toBe("100");

  await setZoomField(page, "200");
  let v = await view(page);
  expect(v.zoom).toBeCloseTo(2, 3);
  expect([v.cw, v.ch]).toEqual([base.cw, base.ch]); // the canvas (and layout px) never resize
  expect(v.scroll.scrollW).toBeGreaterThan(v.scroll.clientW); // zoomed in: the view scrolls
  // Zoomed around the view centre: the stage centre stays in the middle (within a scrollbar).
  const midX = v.canvas.left + (v.cw / 2) * v.zoom;
  expect(Math.abs(midX - (v.scroll.rect.left + v.scroll.clientW / 2))).toBeLessThan(2);

  // Fullscreen preview ignores the zoom and brings it back afterwards.
  await page.keyboard.press("f");
  await expect.poll(async () => (await view(page)).zoom).toBeCloseTo(1, 3);
  v = await view(page);
  expect(v.canvas.left).toBeCloseTo(v.stage.left, 0);
  expect(v.canvas.width).toBeCloseTo(v.stage.width, 0);
  await page.keyboard.press("f");
  await expect.poll(async () => (await view(page)).zoom).toBeCloseTo(2, 3);

  // Zoomed out: the whole stage is centred in the view.
  await setZoomField(page, "50");
  v = await view(page);
  expect(v.zoom).toBeCloseTo(0.5, 3);
  expect(v.canvas.left - v.stage.left).toBeCloseTo((v.stage.width - v.canvas.width) / 2, 0);
  expect(v.scroll.scrollW).toBeLessThanOrEqual(v.scroll.clientW);

  // Out-of-range entries clamp to 10 %–800 %; a blank entry shows the current zoom again.
  await setZoomField(page, "5");
  await expect(page.locator("#zoom-input")).toHaveValue("10");
  expect((await view(page)).zoom).toBeCloseTo(0.1, 3);
  await setZoomField(page, "5000");
  await expect(page.locator("#zoom-input")).toHaveValue("800");
  expect((await view(page)).zoom).toBeCloseTo(8, 3);
  await setZoomField(page, "");
  await expect(page.locator("#zoom-input")).toHaveValue("800");

  await page.locator("#zoom-fit").click();
  v = await view(page);
  expect(v.zoom).toBeCloseTo(1, 5);
  expect(v.field).toBe("100");
  expect(v.canvas.left).toBeCloseTo(v.stage.left, 0);
  expect(v.canvas.top).toBeCloseTo(v.stage.top, 0);
  expect(v.scroll.scrollW).toBe(v.scroll.clientW);

  const fileAfter = await exportSceneBytes(page);
  expect(fileAfter.equals(fileBefore)).toBe(true);
});

test("Ctrl + \"+\" / \"-\" / \"0\" zoom the view and never the page; plain + still scales the sprite", async ({ page }) => {
  await bootEditor(page);
  await watchPrevented(page);
  const dpr = await page.evaluate(() => window.devicePixelRatio);
  const field = page.locator("#zoom-input");
  await page.keyboard.press("Control+Equal");
  await expect(field).toHaveValue("125");
  expect(await page.evaluate(() => window.__lastPrevented)).toBe(true);
  await page.keyboard.press("Control+Minus");
  await expect(field).toHaveValue("100");
  await page.keyboard.press("Control+Minus");
  await expect(field).toHaveValue("75");
  expect(await page.evaluate(() => window.__lastPrevented)).toBe(true);
  expect((await view(page)).zoom).toBeCloseTo(0.75, 3);
  await page.keyboard.press("Control+0");
  await expect(field).toHaveValue("100");
  expect(await page.evaluate(() => window.__lastPrevented)).toBe(true);
  expect((await view(page)).zoom).toBeCloseTo(1, 5);
  // Zoom keys also work (and are blocked from the browser) while typing in a field.
  await field.focus();
  await page.keyboard.press("Control+Equal");
  await expect(field).toHaveValue("125");
  await page.keyboard.press("Control+0");
  await expect(field).toHaveValue("100");
  await field.blur();
  expect(await page.evaluate(() => window.devicePixelRatio)).toBe(dpr);

  // Plain + (no Ctrl) is still the sprite's resize key, and does not zoom.
  const fw = () => page.evaluate(() => window.__spineViewer.player.layoutConfig.fw);
  await page.locator("#stage-canvas").click({ position: { x: 3, y: 3 } }); // focus the page, not a field
  const before = await fw();
  await page.keyboard.press("+");
  await expect.poll(fw).toBeGreaterThan(before * 1.05);
  await expect(field).toHaveValue("100");
});

test("Ctrl + wheel zooms around the pointer over the stage; elsewhere it only blocks page zoom", async ({ page }) => {
  await bootEditor(page);
  await watchPrevented(page);
  let v = await view(page);
  const at = { x: v.canvas.left + v.canvas.width * 0.3, y: v.canvas.top + v.canvas.height * 0.4 };
  const stagePoint = (vw) => ({ x: (at.x - vw.canvas.left) / vw.zoom, y: (at.y - vw.canvas.top) / vw.zoom });
  const before = stagePoint(v);
  await page.mouse.move(at.x, at.y);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -300);
  await page.keyboard.up("Control");
  await expect.poll(async () => (await view(page)).zoom).toBeGreaterThan(1.3);
  expect(await page.evaluate(() => window.__lastPrevented)).toBe(true);
  v = await view(page);
  const after = stagePoint(v);
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  expect(v.field).toBe(String(Math.round(v.zoom * 100)));

  // Plain wheel scrolls the zoomed view and leaves the zoom alone.
  const zoom = v.zoom;
  await page.mouse.wheel(0, 120);
  await expect.poll(async () => (await view(page)).scroll.top).toBeGreaterThan(v.scroll.top);
  expect((await view(page)).zoom).toBeCloseTo(zoom, 5);

  // Ctrl + wheel over the bottom bar: no stage zoom, but the page zoom is still blocked.
  const bar = await page.locator("#bottom-bar").boundingBox();
  await page.mouse.move(bar.x + 5, bar.y + bar.height / 2);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -300);
  await page.keyboard.up("Control");
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.__lastPrevented)).toBe(true);
  expect((await view(page)).zoom).toBeCloseTo(zoom, 5);
});

test("a drag at 200 % moves the sprite by the same scene amount as the half-size drag at 100 %", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#edit-btn").click();
  const start = await activeLayout(page);
  await dragBy(page, await activeCentreOnPage(page), 40, 24);
  const moved100 = await activeLayout(page);
  const d100 = { x: moved100.x - start.x, y: moved100.y - start.y };
  expect(Math.abs(d100.x)).toBeGreaterThan(0.01);

  await setZoomField(page, "200");
  // Scroll (view only) so the sprite centre is in the middle of the view.
  await page.evaluate(() => {
    const s = document.getElementById("stage-scroll");
    const c = document.getElementById("stage-canvas");
    const r = c.getBoundingClientRect();
    const k = r.width / c.clientWidth;
    const p = window.__spineViewer.activeCenter;
    const sr = s.getBoundingClientRect();
    s.scrollLeft += r.left + p.x * k - (sr.left + s.clientWidth / 2);
    s.scrollTop += r.top + p.y * k - (sr.top + s.clientHeight / 2);
  });
  const v = await view(page);
  const from = await activeCentreOnPage(page);
  await dragBy(page, from, 80, 48);
  const moved200 = await activeLayout(page);
  const d200 = { x: moved200.x - moved100.x, y: moved200.y - moved100.y };
  expect(Math.abs(d200.x - d100.x) * v.cw).toBeLessThan(1);
  expect(Math.abs(d200.y - d100.y) * v.ch).toBeLessThan(1);

  // The edit box sits exactly on the zoomed sprite.
  const aligned = await page.evaluate(() => {
    const c = document.getElementById("stage-canvas");
    const r = c.getBoundingClientRect();
    const k = r.width / c.clientWidth;
    const m = window.__spineViewer.player.modelRect(c.clientWidth, c.clientHeight);
    const o = document.querySelector(".edit-overlay").getBoundingClientRect();
    return [o.left - (r.left + m.left * k), o.top - (r.top + m.top * k), o.width - (m.right - m.left) * k];
  });
  for (const d of aligned) expect(Math.abs(d)).toBeLessThan(1.5);
});

test("the perspective overlay, its handles and the aspect frame stay aligned at 50 % and 200 %", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#background-select").selectOption("anime:bg-street.jpg");
  await page.waitForFunction(() => window.__spineViewer.perspective.frame.kind === "image");
  await page.locator("#perspective-btn").click();
  await page.evaluate(() => window.__spineViewer.perspective.setGuides({ elements: [
    { id: "near", type: "post", foot: { u: .45, v: .62 }, head: { u: .45, v: .45 }, heightCm: 182.88 },
    { id: "far", type: "post", foot: { u: .56, v: .55 }, head: { u: .56, v: .47 }, heightCm: 182.88 },
  ] }));
  await page.locator("#guides-select").selectOption("4/3");
  const handles = page.locator("#perspective-overlay .persp-handle");
  await expect(handles.first()).toBeAttached();

  /** Out: worst misalignment (px) of the overlay box, each handle and the aspect frame. */
  const misalignment = () => page.evaluate(() => {
    const c = document.getElementById("stage-canvas");
    const r = c.getBoundingClientRect();
    const k = r.width / c.clientWidth;
    const svg = document.getElementById("perspective-overlay").getBoundingClientRect();
    const errs = [svg.left - r.left, svg.top - r.top, svg.width - r.width, svg.height - r.height];
    for (const g of document.querySelectorAll("#perspective-overlay .persp-handle")) {
      const rect = g.querySelector("rect");
      const x = Number(rect.getAttribute("x")) + 6;
      const y = Number(rect.getAttribute("y")) + 6;
      const b = g.getBoundingClientRect();
      errs.push(b.left + b.width / 2 - (r.left + x * k), b.top + b.height / 2 - (r.top + y * k));
    }
    const frame = document.getElementById("guides-overlay").getBoundingClientRect();
    const fw = Math.min(c.clientWidth, (c.clientHeight * 4) / 3);
    errs.push(frame.width - fw * k, frame.left + frame.width / 2 - (r.left + r.width / 2), frame.top + frame.height / 2 - (r.top + r.height / 2));
    return Math.max(...errs.map(Math.abs));
  });

  for (const zoom of ["50", "200"]) {
    await setZoomField(page, zoom);
    expect((await view(page)).zoom).toBeCloseTo(Number(zoom) / 100, 3);
    expect(await misalignment()).toBeLessThan(1.5);
  }

  // At 200 %, dragging a handle moves its guide point by half the screen distance.
  const handlePos = () => page.evaluate(() => {
    const rect = document.querySelector('#perspective-overlay .persp-handle[data-el="near"][data-path="foot"] rect');
    return { x: Number(rect.getAttribute("x")) + 6, y: Number(rect.getAttribute("y")) + 6 };
  });
  const before = await handlePos();
  // Scroll (view only) so the handle is in the middle of the view, clear of the panel.
  await page.evaluate(() => {
    const s = document.getElementById("stage-scroll");
    const b = document.querySelector('#perspective-overlay .persp-handle[data-el="near"][data-path="foot"]').getBoundingClientRect();
    const sr = s.getBoundingClientRect();
    s.scrollLeft += b.left + b.width / 2 - (sr.left + s.clientWidth / 2);
    s.scrollTop += b.top + b.height / 2 - (sr.top + s.clientHeight / 2);
  });
  const box = await page.locator('#perspective-overlay .persp-handle[data-el="near"][data-path="foot"]').boundingBox();
  await dragBy(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, 30, -20);
  const after = await handlePos();
  expect(after.x - before.x).toBeCloseTo(15, 0);
  expect(after.y - before.y).toBeCloseTo(-10, 0);
  expect(await misalignment()).toBeLessThan(1.5);
});

test("loading another scene resets the zoom to Fit", async ({ page }) => {
  await bootEditor(page);
  await setZoomField(page, "300");
  expect((await view(page)).zoom).toBeCloseTo(3, 3);
  await page.evaluate(() => window.__spineViewer.scenes.create("Zoom reset"));
  await expect(page.locator("#zoom-input")).toHaveValue("100");
  expect((await view(page)).zoom).toBeCloseTo(1, 5);
});
