/**
 * Configurer crop for Spine models (B-078): the Crop menu (PLACEHOLDER numeric form, like the PNG crop)
 * writes the companion `crop` (skeleton units) into the draft, which clips the preview, goes to the
 * host's per-sprite `onSpineEdits` and into saves; Clear crop and Reset (B-066) remove it.
 * Standalone viewer on a simulated static site.
 *
 * INDEX
 *   openSpine     serve the static site, open viewer.html and drop the hero40 Spine files
 *   showAsHost    re-show the opened asset with embedded-host options
 *   applyCrop     fill the crop form and press Apply
 *   Tests: defaults + clipping + clear + reset (standalone), refused rectangle, host round trip
 *     and Reset, ZIP save carries the crop
 */
import { test, expect } from "playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { openAllMenus, serveStatic } from "./helpers.js";

const SITE = "https://example.test/spinal-board/";
const artifact = /^(?:viewer\.html|style\.css|dist\/viewer\/viewer\.js|vendor\/spine-[\d.]+\/(?:spine-webgl\.global\.js|LICENSE)|assets\/(?:[\w-]+\/)*[\w.-]+)$/;
const HERO40 = ".fixtures/library/characters/hero40";
// Far from the artwork: a crop there leaves nothing to draw.
const AWAY = { x: 50000, y: 50000, width: 10, height: 10 };

/** In: page. Out: { errors, field(name), pixels(), inspection() } once the Spine asset is loaded. */
async function openSpine(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => { window.showDirectoryPicker = undefined; });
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
  await waitLoaded(page);
  return {
    errors,
    field: (name) => page.locator(`[data-viewer-spine-crop-field="${name}"]`),
    pixels: () => page.evaluate(() => window.__spinalViewer.drawnPixels()),
    inspection: () => page.evaluate(() => window.__spinalViewer.inspect().spine),
  };
}

/** In: page. Out: none; resolves once the shown Spine asset reports "loaded". */
async function waitLoaded(page) {
  await page.waitForFunction(() => {
    const s = window.__spinalViewer.inspect();
    return s.kind === "spine" && s.status === "loaded";
  });
  await openAllMenus(page); // Q3: most menus start collapsed
}

/** In: page, a function run in the page that returns showCharacter options.
 *  Out: none; the last opened asset is shown again with those host options. */
async function showAsHost(page, build) {
  await page.evaluate(`window.__spinalViewer.showOpened((${build.toString()})())`);
  await waitLoaded(page);
}

/** In: page, { x, y, width, height }. Out: none; fills the Crop form and applies it. */
async function applyCrop(page, rect) {
  for (const [name, value] of Object.entries(rect)) await page.locator(`[data-viewer-spine-crop-field="${name}"]`).fill(String(value));
  await page.locator("[data-viewer-spine-crop]").getByRole("button", { name: "Apply" }).click();
}

test("standalone: the Crop menu clips the preview; Clear crop and Reset remove it", async ({ page }) => {
  const { errors, field, pixels, inspection } = await openSpine(page);
  expect(await page.locator("[data-viewer-tool]").evaluateAll((nodes) => nodes.map((n) => n.dataset.viewerTool)))
    .toEqual(["animations", "parts", "hitboxes", "actions", "colour", "crop"]);
  // Defaults: the uncropped model's area, so nothing is cropped yet.
  for (const name of ["x", "y", "width", "height"]) expect(Number(await field(name).inputValue())).not.toBeNaN();
  expect(Number(await field("width").inputValue())).toBeGreaterThan(0);
  await expect(page.locator("[data-viewer-spine-crop-clear]")).toBeDisabled();
  const full = await pixels();
  expect(full).toBeGreaterThan(500);

  await applyCrop(page, AWAY);
  expect((await inspection()).draft.crop).toEqual(AWAY);
  await expect.poll(pixels).toBe(0);
  await expect(page.locator("[data-viewer-spine-crop-clear]")).toBeEnabled();

  // A rectangle over the lower half of the defaults still draws (the runtime re-fits what remains).
  await page.locator("[data-viewer-spine-crop-clear]").click();
  expect((await inspection()).draft.crop).toBeNull();
  await expect.poll(pixels).toBeGreaterThan(500);
  const defaults = Object.fromEntries(await Promise.all(["x", "y", "width", "height"].map(async (n) => [n, Number(await field(n).inputValue())])));
  const half = { ...defaults, height: Math.round(defaults.height / 2) };
  await applyCrop(page, half);
  expect((await inspection()).draft.crop).toEqual(half);
  await expect.poll(pixels).toBeGreaterThan(0);

  // Reset (B-066) drops the whole draft, crop included.
  await applyCrop(page, AWAY);
  await expect.poll(pixels).toBe(0);
  await page.locator("[data-viewer-spine-reset]").click();
  await expect.poll(async () => (await inspection()).draft).toBeNull();
  await expect.poll(pixels).toBeGreaterThan(500);
  await expect(page.locator("[data-viewer-spine-crop-clear]")).toBeDisabled();
  expect(errors).toEqual([]);
});

test("a rectangle the companion refuses is not applied", async ({ page }) => {
  const { errors, inspection } = await openSpine(page);
  await applyCrop(page, { x: 0, y: 0, width: 0, height: 10 });
  await expect(page.locator("[data-viewer-spine-status]")).toHaveText("Edit not applied");
  expect((await inspection()).draft).toBeNull();
  expect(errors).toEqual([]);
});

test("host: the crop goes to onSpineEdits, seeds from spineEdits, and Reset sends null", async ({ page }) => {
  const { errors, field, pixels, inspection } = await openSpine(page);
  await showAsHost(page, () => ({
    onSpineEdits: async (companion) => { (window.__calls ??= []).push(JSON.parse(JSON.stringify(companion))); return true; },
  }));
  const last = () => page.evaluate(() => window.__calls.at(-1));
  await applyCrop(page, AWAY);
  await expect.poll(async () => (await last())?.crop).toEqual(AWAY);
  await expect.poll(pixels).toBe(0);

  // Reopened from the sprite's edits: cropped at once, and the form shows the crop.
  await page.evaluate((companion) => { window.__seed = companion; window.__calls = []; }, await last());
  await showAsHost(page, () => ({ spineEdits: window.__seed,
    onSpineEdits: async (companion) => { window.__calls.push(companion); return true; } }));
  expect((await inspection()).draft.crop).toEqual(AWAY);
  await expect.poll(pixels).toBe(0);
  await expect(field("x")).toHaveValue(String(AWAY.x));
  await page.locator("[data-viewer-spine-reset]").click();
  await expect.poll(() => page.evaluate(() => window.__calls)).toEqual([null]);
  await expect.poll(pixels).toBeGreaterThan(500);

  // A refused crop is reverted in the preview too.
  await showAsHost(page, () => ({ onSpineEdits: async () => false }));
  await applyCrop(page, AWAY);
  await expect(page.locator("[data-viewer-spine-status]")).toHaveText("Edit not applied");
  expect((await inspection()).draft).toBeNull();
  await expect.poll(pixels).toBeGreaterThan(500);
  expect(errors).toEqual([]);
});

test("the standalone ZIP save carries the crop in the companion", async ({ page }, testInfo) => {
  const { errors } = await openSpine(page);
  await applyCrop(page, AWAY);
  const downloading = page.waitForEvent("download");
  await page.locator("[data-viewer-save-btn]").click();
  const zip = testInfo.outputPath("crop.zip");
  await (await downloading).saveAs(zip);
  const entry = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n").find((name) => name.endsWith(".spinal.json"));
  expect(JSON.parse(execFileSync("unzip", ["-p", zip, entry], { encoding: "utf8" })).crop).toEqual(AWAY);
  expect(errors).toEqual([]);
});
