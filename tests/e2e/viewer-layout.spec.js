/**
 * Configurer layout on the standalone viewer page (owner TODO 2026-12-16): the Parts list is a
 * bounded box that scrolls on its own (B-080) and flows into columns when the right side is
 * wide enough (B-079). Runs against a simulated static site, like viewer.spec.js.
 *
 * INDEX
 *   openSpine   serve the static site, open viewer.html and drop the hero40 Spine files
 *   rects       bounding boxes and scroll state of the right side and its menus
 *   partColumns column count and names of the visible Parts rows
 *   Tests: bounded Parts list with Hitboxes/Actions on screen; Parts columns by width; left-side
 *     animation list (B-081)
 */
import { test, expect } from "playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { serveStatic } from "./helpers.js";

const SITE = "https://example.test/spinal-board/";
const artifact = /^(?:viewer\.html|style\.css|dist\/viewer\/viewer\.js|vendor\/spine-[\d.]+\/(?:spine-webgl\.global\.js|LICENSE)|assets\/(?:[\w-]+\/)*[\w.-]+)$/;
const HERO40 = ".fixtures/library/characters/hero40";

/** In: page. Out: { errors, inspect() } once the hero40 Spine asset (52 slots) is loaded.
 *  Why: every layout test needs an asset with a long Parts list. */
async function openSpine(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
  await page.goto(`${SITE}viewer.html`);
  await page.waitForFunction(() => window.__spinalViewer?.ready === true);
  const files = await Promise.all(["hero40_00.skel", "hero40_00.atlas", "spineboy.png"].map(async (name) =>
    ({ name, b64: (await readFile(resolve(HERO40, name))).toString("base64") })));
  await page.evaluate((list) => {
    const dt = new DataTransfer();
    for (const { name, b64 } of list) dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name));
    const target = document.querySelector("[data-viewer]");
    target.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
    target.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, files);
  await page.waitForFunction(() => {
    const s = window.__spinalViewer.inspect();
    return s.kind === "spine" && s.status === "loaded";
  });
  return { errors, inspect: () => page.evaluate(() => window.__spinalViewer.inspect()) };
}

/** In: page. Out: { side, sideScroll, list, listClient, listScroll, hitboxes, actionsHeading } with
 *  page rects { top, bottom } for the right side, the Hitboxes menu and the Actions heading.
 *  Why: "visible" means inside the right side's visible box while that side is not scrolled. */
const rects = (page) => page.evaluate(() => {
  const box = (node) => { const r = node.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; };
  const side = document.querySelector("[data-viewer-tools]");
  const list = side.querySelector("[data-viewer-spine-parts]");
  return {
    side: box(side), sideScroll: side.scrollTop, listClient: list.clientHeight, listScroll: list.scrollHeight,
    listTop: list.scrollTop, hitboxes: box(side.querySelector('[data-viewer-tool="hitboxes"]')),
    actionsHeading: box(side.querySelector('[data-viewer-tool="actions"] > summary')),
  };
});

test("B-080: the Parts list scrolls inside its box and the Hitboxes and Actions menus stay on screen", async ({ page }) => {
  const { errors } = await openSpine(page);
  const before = await rects(page);
  expect(before.listScroll).toBeGreaterThan(before.listClient + 20);
  expect(before.sideScroll).toBe(0);
  expect(before.hitboxes.bottom).toBeLessThanOrEqual(before.side.bottom);
  expect(before.actionsHeading.bottom).toBeLessThanOrEqual(before.side.bottom);

  // The wheel over the list scrolls the list, not the right side.
  const list = await page.locator("[data-viewer-spine-parts]").boundingBox();
  await page.mouse.move(list.x + list.width / 2, list.y + list.height / 2);
  await page.mouse.wheel(0, 120);
  await expect.poll(async () => (await rects(page)).listTop).toBeGreaterThan(0);
  expect((await rects(page)).sideScroll).toBe(0);
  expect(errors).toEqual([]);
});

/** In: page. Out: { columns, names } — distinct left edges and slot names of the visible Parts rows.
 *  Why: the column count is what the user sees, whatever CSS produces it. */
const partColumns = (page) => page.locator("[data-viewer-spine-parts] > li").evaluateAll((rows) => {
  const shown = rows.filter((row) => !row.hidden);
  return {
    columns: new Set(shown.map((row) => Math.round(row.getBoundingClientRect().left))).size,
    names: shown.map((row) => row.querySelector("[data-viewer-spine-part]").dataset.viewerSpinePart),
  };
});

test("B-079: the Parts list uses several columns when the right side is wide and one when narrow", async ({ page }) => {
  const { errors } = await openSpine(page);
  const wide = await partColumns(page);
  expect(wide.columns).toBeGreaterThanOrEqual(2);

  // The text filter still only hides rows; the rest keep flowing into columns.
  const filter = page.locator("[data-viewer-spine-parts-filter]");
  await filter.fill("portal");
  const filtered = await partColumns(page);
  expect(filtered.names.length).toBeGreaterThan(2);
  expect(filtered.names.every((name) => name.includes("portal"))).toBe(true);
  expect(filtered.columns).toBeGreaterThanOrEqual(2);
  await filter.fill("");

  await page.setViewportSize({ width: 640, height: 800 });
  await expect.poll(async () => (await partColumns(page)).columns).toBe(1);
  expect((await partColumns(page)).names).toEqual(wide.names);
  expect(errors).toEqual([]);
});

test("B-081: the left-side animation list shows every animation, loops the selected one and cycles with arrows only while focused", async ({ page }) => {
  const { errors, inspect } = await openSpine(page);
  const list = page.getByRole("listbox", { name: "Animation" });
  const option = (name) => list.locator(`[data-viewer-animation-option="${name}"]`);
  const selected = list.locator('[role="option"][aria-selected="true"]');
  const { animations, animation } = await inspect();
  expect(await list.getByRole("option").allTextContents()).toEqual(animations);
  await expect(selected).toHaveText(animation);
  // Left of the pointer tools and the preview.
  const listBox = await list.boundingBox();
  const canvas = await page.locator("[data-viewer-stage] canvas").boundingBox();
  const toolsField = await page.locator("[data-viewer-pointer-tool]").first().boundingBox();
  expect(listBox.x + listBox.width).toBeLessThanOrEqual(toolsField.x + 1);
  expect(toolsField.x).toBeLessThan(canvas.x);
  // Only the selected option is in the tab order (roving tabindex).
  expect(await list.getByRole("option").evaluateAll((nodes) => nodes.map((node) => node.tabIndex)))
    .toEqual(animations.map((name) => (name === animation ? 0 : -1)));

  // Arrow keys do nothing while the list does not have focus.
  await page.locator("body").click({ position: { x: 2, y: 2 } });
  await page.keyboard.press("ArrowDown");
  expect((await inspect()).animation).toBe(animation);

  // Clicking selects, focuses and loops; arrows then move one entry and wrap at the ends.
  const first = animations[0];
  await option(first).click();
  await expect(option(first)).toBeFocused();
  expect(await inspect()).toMatchObject({ animation: first, loop: true });
  await page.keyboard.press("ArrowDown");
  await expect(selected).toHaveText(animations[1]);
  await expect(option(animations[1])).toBeFocused();
  expect(await inspect()).toMatchObject({ animation: animations[1], loop: true });
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await expect(selected).toHaveText(animations.at(-1));
  expect((await inspect()).animation).toBe(animations.at(-1));
  await page.keyboard.press("ArrowDown");
  expect((await inspect()).animation).toBe(first);
  await page.keyboard.press("End");
  expect((await inspect()).animation).toBe(animations.at(-1));

  // The list scrolls on its own when the page is short.
  await page.setViewportSize({ width: 1280, height: 360 });
  await expect.poll(() => list.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
  await page.keyboard.press("Home");
  await expect(option(first)).toBeInViewport();
  expect(errors).toEqual([]);
});
