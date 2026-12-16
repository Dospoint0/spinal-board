/**
 * Standalone viewer page (viewer.html, B-010 plumbing): opens without the
 * scene editor and shows one asset opened by drop or by the open buttons.
 * Runs against a simulated static site (no local server API), like the
 * browser-only editor tests in browser.spec.js.
 *
 * INDEX
 *   openViewer      serve the static site and open viewer.html
 *   copyHero40      copy the hero40 Spine folder into the test output
 *   dropFiles       drop files on the configurer with a synthetic DataTransfer
 *   waitLoaded      wait until the shown asset reports "loaded"
 *   openSpine       open the hero40 Spine files; tool and inspect helpers
 *   visibleParts / boneOptions   what the Parts list and bone select currently show
 *   drag            primary-button drag between two page points
 *   showAsHost      re-show the opened asset with embedded-host options (B-052)
 *   chooseStepAnimation   pick a step's animation in its combobox (B-084)
 *   Tests: page boot, Spine folder (button, drop), PNG (button, drop), GIF/video, controls,
 *     Spine Parts and bone filters, pointer tools (Interact default, Draw hitboxes and its bone
 *     under the shape (B-083), Select parts
 *     click/box, Pan, wheel zoom), the animation-parts switch combined with the other filters, and
 *     the B-052 host contract (spineEdits/onSpineEdits, colour/onColour, onFileSaved after in-place save),
 *     B-056: no Speech bubble menu standalone; the bubble/onBubble host contract
 */
import { test, expect } from "playwright/test";
import { mkdir, copyFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { serveStatic } from "./helpers.js";

const SITE = "https://example.test/spinal-board/";
// The static Pages artifact (scripts/build-pages.mjs), including the viewer page.
const artifact = /^(?:index\.html|viewer\.html|wallpaper\.html|style\.css|dist\/(?:editor\/editor|viewer\/viewer|template(?:-static)?\/wallpaper)\.js|vendor\/spine-[\d.]+\/(?:spine-webgl\.global\.js|LICENSE)|assets\/(?:[\w-]+\/)*[\w.-]+)$/;
const HERO40 = ".fixtures/library/characters/hero40";
const HERO40_FILES = ["hero40_00.skel", "hero40_00.atlas", "hero40_cover_00.skel", "hero40_cover_00.atlas", "spineboy.png"];

/** In: page, { folderAccess } (false removes showDirectoryPicker).
 *  Out: { requests, errors } recorded while the page runs.
 *  Why: every test starts from the static site with no server behind it. */
async function openViewer(page, { folderAccess = false } = {}) {
  const requests = [];
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  if (!folderAccess) await page.addInitScript(() => { window.showDirectoryPicker = undefined; });
  const staticRoot = process.env.LWPG_VIEWER_STATIC_ROOT || process.cwd();
  await serveStatic(page, SITE, staticRoot, (path) => artifact.test(path), requests);
  await page.goto(`${SITE}viewer.html`);
  await page.waitForFunction(() => window.__spinalViewer?.ready === true);
  return { requests, errors };
}

/** In: testInfo. Out: path of a folder holding the hero40 Spine files.
 *  Why: a real folder for the folder chooser. */
async function copyHero40(testInfo) {
  const dir = testInfo.outputPath("hero40");
  await mkdir(dir, { recursive: true });
  for (const file of HERO40_FILES) await copyFile(resolve(HERO40, file), resolve(dir, file));
  return dir;
}

/** In: an action step's animation combobox locator and a name ("" = None).
 *  Out: none; opens the picker and clicks that entry (B-084 replaced the native select). */
async function chooseStepAnimation(combobox, name) {
  await combobox.click();
  await combobox.page().locator(`[data-viewer-action-animation-list]:visible [data-viewer-action-animation-option="${name}"]`).click();
}

/** In: page, files [{ name, path, type }].
 *  Out: none; dispatches dragover + drop on the configurer root.
 *  Why: Playwright cannot drag OS files; a synthetic DataTransfer carries the
 *    same File items (webkitGetAsEntry is null for them, as for loose files). */
async function dropFiles(page, files) {
  const payload = await Promise.all(files.map(async (f) => ({ ...f, b64: (await readFile(f.path)).toString("base64") })));
  await page.evaluate((list) => {
    const dt = new DataTransfer();
    for (const { name, type, b64 } of list) {
      dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type }));
    }
    const target = document.querySelector("[data-viewer]");
    target.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
    target.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, payload);
}

/** In: page, kind ("spine" | "image" | "gif" | "video").
 *  Out: the inspect() snapshot once loaded.
 *  Why: loading is asynchronous; status codes come from the runtime. */
async function waitLoaded(page, kind) {
  await page.waitForFunction((k) => {
    const s = window.__spinalViewer.inspect();
    return s.kind === k && s.status === "loaded";
  }, kind);
  return page.evaluate(() => window.__spinalViewer.inspect());
}

test("viewer.html opens without the scene editor or the server", async ({ page }) => {
  const { requests, errors } = await openViewer(page);
  expect(await page.evaluate(() => window.__spineViewer)).toBeUndefined();
  expect(requests.map(([, path]) => path)).not.toContain("dist/editor/editor.js");
  expect(requests.every(([method, path]) => method === "GET" && !path.startsWith("api/") && !path.startsWith("library/"))).toBe(true);
  await expect(page.getByRole("button", { name: "Open file" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open folder" })).toBeVisible();
  // Without an asset the right-hand tool area is empty.
  await expect(page.locator("[data-viewer-tools]")).toBeEmpty();
  expect(await page.evaluate(() => window.__spinalViewer.inspect())).toMatchObject({ characterId: null, status: null });
  expect(await page.evaluate(() => window.__spinalViewer.drawnPixels())).toBe(0);
  expect(errors).toEqual([]);
});

test("the local viewer opens files without loading the editor or saving its state", async ({ page }) => {
  const requests = [];
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  expect((await page.goto("/viewer.html")).ok()).toBe(true);
  await page.waitForFunction(() => window.__spinalViewer?.ready);
  const storage = await page.evaluate(() => JSON.stringify(localStorage));
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open file" }).click();
  await (await chooser).setFiles(resolve("tests/fixtures/media/sample.png"));
  await waitLoaded(page, "image");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(storage);
  expect(requests).not.toContain("/dist/editor/editor.js");
  expect(requests.some((path) => path.startsWith("/api/"))).toBe(false);
});

test("Open folder shows a Spine model and its animation list switches animations", async ({ page }, testInfo) => {
  const { errors } = await openViewer(page);
  const dir = await copyHero40(testInfo);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open folder" }).click();
  await (await chooser).setFiles(dir);
  const shown = await waitLoaded(page, "spine");
  expect(shown.characterId).toBe("hero40");
  expect(shown.animations.length).toBeGreaterThan(1);
  expect(await page.locator("[data-viewer-tool]").evaluateAll((nodes) => nodes.map((node) => node.dataset.viewerTool)))
    .toEqual(["animations", "parts", "hitboxes", "actions", "colour", "crop"]);
  expect(await page.evaluate(() => window.__spinalViewer.drawnPixels())).toBeGreaterThan(500);

  const list = page.locator("[data-viewer-animation]");
  await expect(list).toBeVisible();
  await expect(list.locator('[aria-selected="true"]')).toHaveText(shown.animation);
  const other = shown.animations.find((name) => name !== shown.animation);
  await list.locator(`[data-viewer-animation-option="${other}"]`).click();
  expect(await page.evaluate(() => window.__spinalViewer.inspect().animation)).toBe(other);
  expect(errors).toEqual([]);
});

test("Open folder uses the File System Access API where supported", async ({ page }) => {
  test.skip(test.info().project.use.browserName !== "chromium", "File System Access API is Chromium-only");
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", { value: { brands: [{ brand: "Chromium", version: "999" }] }, configurable: true });
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("hero40");
  });
  const { errors } = await openViewer(page, { folderAccess: true });
  const files = await Promise.all(HERO40_FILES.map(async (name) => [name, (await readFile(resolve(HERO40, name))).toString("base64")]));
  await page.evaluate(async (list) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("hero40", { create: true });
    for (const [name, b64] of list) {
      const writable = await (await dir.getFileHandle(name, { create: true })).createWritable();
      await writable.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      await writable.close();
    }
  }, files);
  await page.getByRole("button", { name: "Open folder" }).click();
  expect((await waitLoaded(page, "spine")).characterId).toBe("hero40");
  expect(errors).toEqual([]);
});

test("a dropped Spine folder shows the model", async ({ page }) => {
  const { errors } = await openViewer(page);
  // A real folder drop hands over a directory handle (Chromium); give the
  // dropped item one from the browser's private file system.
  const files = await Promise.all(HERO40_FILES.map(async (name) => [name, (await readFile(resolve(HERO40, name))).toString("base64")]));
  await page.evaluate(async (list) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("hero40", { create: true });
    for (const [name, b64] of list) {
      const writable = await (await dir.getFileHandle(name, { create: true })).createWritable();
      await writable.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      await writable.close();
    }
    DataTransferItem.prototype.webkitGetAsEntry = () => ({ isDirectory: true, isFile: false, name: "hero40" });
    DataTransferItem.prototype.getAsFileSystemHandle = () => navigator.storage.getDirectory().then((root) => root.getDirectoryHandle("hero40"));
  }, files);
  await dropFiles(page, [{ name: "hero40", path: resolve(HERO40, "hero40_00.atlas"), type: "" }]);
  const shown = await waitLoaded(page, "spine");
  expect(shown.characterId).toBe("hero40");
  expect(await page.evaluate(() => window.__spinalViewer.drawnPixels())).toBeGreaterThan(500);
  expect(errors).toEqual([]);
});

test("dropped Spine files (skeleton, atlas, texture) show the model", async ({ page }) => {
  const { errors } = await openViewer(page);
  await dropFiles(page, ["hero40_00.skel", "hero40_00.atlas", "spineboy.png"].map((name) => ({ name, path: resolve(HERO40, name), type: "" })));
  await waitLoaded(page, "spine");
  expect(await page.evaluate(() => window.__spinalViewer.drawnPixels())).toBeGreaterThan(500);
  expect(errors).toEqual([]);
});

test("Spine tools draw a bone-following hitbox and audition detached inline action steps", async ({ page }) => {
  const { errors } = await openViewer(page);
  await dropFiles(page, ["hero40_00.skel", "hero40_00.atlas", "spineboy.png"].map((name) => ({ name, path: resolve(HERO40, name), type: "" })));
  await waitLoaded(page, "spine");
  const inspection = () => page.evaluate(() => window.__spinalViewer.inspect().spine);
  const slot = page.locator("[data-viewer-spine-part]").first();
  const part = await slot.getAttribute("data-viewer-spine-part");
  await slot.uncheck();
  expect((await inspection()).draft.parts.hidden).toContain(part);

  const field = (name) => page.locator(`[data-viewer-hitbox-control="${name}"]`);
  await field("kind").selectOption("rect");
  await field("name").fill("Drawn region");
  await field("draw").click();
  const stage = await page.locator("[data-viewer-stage] canvas").boundingBox();
  const x = stage.x + stage.width * 0.36;
  const y = stage.y + stage.height * 0.36;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 90, y + 110);
  await page.mouse.up();
  const bone = await field("bone").inputValue(); // the bone of the part under the shape (B-083)
  const { id, shape } = (await inspection()).draft.hitboxes[0];
  expect((await inspection()).draft.hitboxes[0]).toMatchObject({ id, bone, name: "Drawn region", shape: { type: "polygon" } });
  const outline = page.locator(`[data-viewer-hitbox="${id}"]`);
  await expect(outline).toHaveAttribute("transform", /^matrix\(/);
  const projection = await outline.getAttribute("transform");
  await page.locator("[data-viewer-rotation]").fill("32");
  await expect(outline).not.toHaveAttribute("transform", projection);
  expect((await inspection()).draft.hitboxes[0].shape).toEqual(shape);

  const action = (name) => page.locator(`[data-viewer-action-${name}]`);
  await expect(action("trigger")).toHaveValue(id);
  await action("add").click();
  await chooseStepAnimation(action("animation"), "jump");
  await action("speed").fill("10");
  await action("speed").press("Tab");
  await action("end-idle").selectOption("idle");
  await action("play").click();
  await expect(page.locator("[data-viewer-spine-status]")).toHaveText("Played");

  await action("speed").fill("1");
  await action("speed").press("Tab");
  const region = await outline.boundingBox();
  await page.mouse.click(region.x + region.width / 2, region.y + region.height / 2);
  await expect(page.locator("[data-viewer-spine-status]")).toHaveText("Playing");
  await expect(page.locator("[data-viewer-spine-status]")).toHaveText("Played");

  await action("drag").click({ button: "right" }); // keep native menus on editable fields
  await expect(action("menu")).toBeVisible();
  await action("copy").click();
  await action("trigger").selectOption("");
  await action("steps").focus();
  await action("steps").press("Control+v");
  await expect(action("animation")).toHaveValue("jump");
  // Owner 2026-12-15: paste carries the action's Loop and End idle with its steps.
  await expect(action("end-idle")).toHaveValue("idle");
  await chooseStepAnimation(action("animation"), "walk");
  const { defaultAction, hitboxes } = (await inspection()).draft;
  expect(defaultAction).toMatchObject({ loop: false, endIdle: "idle", steps: [{ animation: { name: "walk" } }] });
  expect(hitboxes[0].action).toMatchObject({ endIdle: "idle", steps: [{ animation: { name: "jump" } }] });
  await action("drag").click({ button: "right" });
  await action("apply-all").click();
  expect((await inspection()).draft.hitboxes[0].action).toMatchObject({ endIdle: "idle", steps: [{ animation: { name: "walk" } }] });
  await action("add").click();
  // B-069: a step holds any of animation, voice, bubble and parts; this one only a bubble.
  await action("bubble").nth(1).selectOption("next");
  await chooseStepAnimation(action("animation").nth(1), "");
  await action("drag").nth(1).press("ArrowUp");
  expect((await inspection()).draft.defaultAction.steps).toEqual([
    { animation: null, voice: null, bubble: { line: "next" }, parts: null },
    { animation: { name: "walk", repeat: 1, speed: 1 }, voice: null, bubble: null, parts: null },
  ]);

  // B-065: loop belongs to the action (set), and a looping Play gives way to a stage click.
  await action("loop").check();
  expect((await inspection()).draft.defaultAction).toMatchObject({ loop: true, endIdle: "idle" });
  expect((await inspection()).draft.hitboxes[0].action.loop).toBe(false);
  const status = page.locator("[data-viewer-spine-status]");
  await action("play").click();
  await expect(status).toHaveText("Playing");
  await page.waitForTimeout(2000); // longer than one pass of the set: it is still playing
  await expect(status).toHaveText("Playing");
  const looping = await outline.boundingBox();
  await page.mouse.click(looping.x + looping.width / 2, looping.y + looping.height / 2);
  await expect(status).toHaveText("Played");
  // Owner 2026-12-15: apply to all copies Loop and End idle with the steps.
  await action("trigger").selectOption("");
  await action("drag").first().click({ button: "right" });
  await action("apply-all").click();
  expect((await inspection()).draft.defaultAction.loop).toBe(true);
  expect((await inspection()).draft.hitboxes[0].action).toMatchObject({ loop: true, endIdle: "idle" });
  expect(errors).toEqual([]);
});

test("Spine Parts and bone filters narrow their lists without changing drafts or the chosen bone", async ({ page }) => {
  const { errors } = await openViewer(page);
  await dropFiles(page, ["hero40_00.skel", "hero40_00.atlas", "spineboy.png"].map((name) => ({ name, path: resolve(HERO40, name), type: "" })));
  await waitLoaded(page, "spine");
  const inspection = () => page.evaluate(() => window.__spinalViewer.inspect().spine);

  // Spine Parts: hide one slot, then filter it out of view by another slot's name.
  const parts = page.locator("[data-viewer-spine-part]");
  const slots = await parts.evaluateAll((nodes) => nodes.map((node) => node.dataset.viewerSpinePart));
  const hiddenSlot = slots[0];
  const query = slots.find((name) => !name.toLowerCase().includes(hiddenSlot.toLowerCase())
    && !hiddenSlot.toLowerCase().includes(name.toLowerCase()));
  const matching = slots.filter((name) => name.toLowerCase().includes(query.toLowerCase()));
  await page.locator(`[data-viewer-spine-part="${hiddenSlot}"]`).uncheck();
  const partsFilter = page.locator("[data-viewer-spine-parts-filter]");
  await partsFilter.fill(query.toUpperCase());
  await expect(page.locator("[data-viewer-spine-part]:visible")).toHaveCount(matching.length);
  await expect(page.locator(`[data-viewer-spine-part="${hiddenSlot}"]`)).toBeHidden();
  // A visible toggle refreshes the list with the same slots; the filter and the hidden draft survive.
  await page.locator(`[data-viewer-spine-part="${query}"]`).uncheck();
  await expect(partsFilter).toHaveValue(query.toUpperCase());
  await expect(page.locator("[data-viewer-spine-part]:visible")).toHaveCount(matching.length);
  expect((await inspection()).draft.parts.hidden).toEqual(expect.arrayContaining([hiddenSlot, query]));
  await partsFilter.fill("");
  await expect(page.locator("[data-viewer-spine-part]:visible")).toHaveCount(slots.length);
  await expect(page.locator(`[data-viewer-spine-part="${hiddenSlot}"]`)).not.toBeChecked();

  // Bones: a filter that excludes the chosen bone keeps it chosen and listed.
  const field = (name) => page.locator(`[data-viewer-hitbox-control="${name}"]`);
  const options = () => field("bone").locator("option").evaluateAll((nodes) => nodes.map((node) => node.value));
  const bones = await options();
  const chosen = bones.at(-1);
  await field("bone").selectOption(chosen);
  const boneQuery = bones.find((name) => !chosen.toLowerCase().includes(name.toLowerCase())
    && !name.toLowerCase().includes(chosen.toLowerCase()));
  const boneFilter = page.locator("[data-viewer-bone-filter]");
  await boneFilter.fill(boneQuery.toUpperCase());
  const narrowed = bones.filter((name) => name === chosen || name.toLowerCase().includes(boneQuery.toLowerCase()));
  expect(narrowed.length).toBeLessThan(bones.length);
  await expect.poll(options).toEqual(narrowed);
  await expect(field("bone")).toHaveValue(chosen);
  await field("kind").selectOption("rect");
  await field("draw").click();
  const stage = await page.locator("[data-viewer-stage] canvas").boundingBox();
  // Off the artwork, so the chosen bone is kept (on a part the part's bone wins, B-083).
  const x = stage.x + 5;
  const y = stage.y + 5;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y + 40);
  await page.mouse.up();
  await expect.poll(async () => (await inspection()).draft?.hitboxes[0]?.bone).toBe(chosen);
  // Refreshing the form after the draw keeps the filter; clearing it restores every bone.
  await expect(boneFilter).toHaveValue(boneQuery.toUpperCase());
  await expect.poll(options).toEqual(narrowed);
  await boneFilter.fill("");
  await expect.poll(options).toEqual(bones);
  await expect(field("bone")).toHaveValue(chosen);
  expect(errors).toEqual([]);
});

test("Open file and drop both show a single PNG", async ({ page }) => {
  const { errors } = await openViewer(page);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open file" }).click();
  await (await chooser).setFiles(resolve("tests/fixtures/media/sample.png"));
  let shown = await waitLoaded(page, "image");
  expect(shown.animations).toEqual([]);
  expect(await page.locator("[data-viewer-tool]").evaluateAll((nodes) => nodes.map((node) => node.dataset.viewerTool)))
    .toEqual(["crop", "resize", "rotate-flip", "colour-adjust", "colour-key", "fill"]);
  await expect(page.locator("[data-viewer-animation]")).toBeHidden();
  expect(await page.evaluate(() => window.__spinalViewer.drawnPixels())).toBeGreaterThan(500);

  // Opening a Spine model and then dropping a PNG replaces the model.
  await dropFiles(page, ["hero40_00.skel", "hero40_00.atlas", "spineboy.png"].map((name) => ({ name, path: resolve(HERO40, name), type: "" })));
  await waitLoaded(page, "spine");
  await dropFiles(page, [{ name: "sample.png", path: resolve("tests/fixtures/media/sample.png"), type: "image/png" }]);
  shown = await waitLoaded(page, "image");
  expect(shown.animations).toEqual([]);
  expect(await page.evaluate(() => window.__spinalViewer.drawnPixels())).toBeGreaterThan(500);
  expect(errors).toEqual([]);
});

test("Open file shows a GIF and a video", async ({ page }) => {
  const { errors } = await openViewer(page);
  for (const [file, kind] of [["sample.gif", "gif"], ["sample.webm", "video"]]) {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Open file" }).click();
    await (await chooser).setFiles(resolve("tests/fixtures/media", file));
    expect((await waitLoaded(page, kind)).characterId).toContain(file);
  }
  expect(errors).toEqual([]);
});

test("standalone zoom and rotation operate on the preview without saving a scene", async ({ page }) => {
  const { errors } = await openViewer(page);
  const storage = () => page.evaluate(() => JSON.stringify(localStorage));
  const before = await storage();
  const file = resolve("tests/fixtures/media/sample.png");
  await dropFiles(page, [{ name: "sample.png", path: file, type: "image/png" }]);
  await waitLoaded(page, "image");
  const pixels = () => page.evaluate(() => window.__spinalViewer.drawnPixels());
  const original = await pixels();
  expect(original).toBeGreaterThan(500);

  const zoom = page.locator("[data-viewer-zoom]");
  const rotation = page.locator("[data-viewer-rotation]");
  await zoom.fill("50");
  await zoom.press("Tab");
  await expect.poll(pixels).toBeLessThan(original / 2);
  await rotation.fill("33");
  await rotation.press("Tab");
  expect(await page.evaluate(() => window.__spinalViewer.inspect())).toMatchObject({ zoom: 50, rotation: 33 });
  expect(await storage()).toBe(before);
  expect(errors).toEqual([]);
});

test("standalone PNG tools edit the preview but never write the source or scene storage", async ({ page }) => {
  const { errors, requests } = await openViewer(page);
  const storage = () => page.evaluate(() => JSON.stringify(localStorage));
  const before = await storage();
  const file = { name: "sample.png", path: resolve("tests/fixtures/media/sample.png"), type: "image/png" };
  await dropFiles(page, [file]);
  await waitLoaded(page, "image");
  const edit = { op: "crop", x: 0, y: 0, w: 30, h: 20 };
  const form = page.locator('form[data-viewer-png-tool="crop"]');
  await form.locator('[name="w"]').fill("30");
  await form.locator('[name="h"]').fill("20");
  await form.getByRole("button", { name: "Apply" }).click();
  const png = () => page.evaluate(() => window.__spinalViewer.inspect().png);
  await expect.poll(png).toEqual({ size: { width: 30, height: 20 }, edits: { v: 1, ops: [edit] } });
  await dropFiles(page, [file]);
  await expect.poll(png).toEqual({ size: { width: 96, height: 96 }, edits: { v: 1, ops: [] } });
  expect(await storage()).toBe(before);
  expect(requests.every(([method]) => method === "GET")).toBe(true);
  expect(errors).toEqual([]);
});

test("standalone browser without folder access downloads edited assets as ZIP", async ({ page }, testInfo) => {
  const { errors } = await openViewer(page);
  await dropFiles(page, [{ name: "sample.png", path: resolve("tests/fixtures/media/sample.png"), type: "image/png" }]);
  await waitLoaded(page, "image");
  const form = page.locator('form[data-viewer-png-tool="crop"]');
  await form.locator('[name="w"]').fill("24");
  await form.locator('[name="h"]').fill("16");
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(page.locator("[data-viewer-save-mode]")).toHaveValue("zip");
  const downloading = page.waitForEvent("download");
  await page.locator("[data-viewer-save-btn]").click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/-edited\.zip$/);
  const zip = testInfo.outputPath("viewer-edited.zip");
  await download.saveAs(zip);
  const names = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n");
  expect(names).toContain("sample.png");
  expect(errors).toEqual([]);
});

test("background switches between a colour and transparent", async ({ page }) => {
  await openViewer(page);
  const stage = page.locator("[data-viewer-stage]");
  const transparent = page.locator("[data-viewer-bg-transparent]");
  await expect(transparent).toBeChecked();
  expect(await page.evaluate(() => window.__spinalViewer.inspect().background.mode)).toBe("transparent");
  await page.locator("[data-viewer-bg-color]").evaluate((el) => { el.value = "#ff00ff"; el.dispatchEvent(new Event("input")); });
  await expect(transparent).not.toBeChecked();
  expect(await page.evaluate(() => window.__spinalViewer.inspect().background)).toEqual({ mode: "custom", color: "#ff00ff" });
  await expect(stage).toHaveCSS("background-color", "rgb(255, 0, 255)");
  await transparent.check();
  expect(await page.evaluate(() => window.__spinalViewer.inspect().background.mode)).toBe("transparent");
  await expect(stage).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});

/** In: page. Out: { errors, canvas (bounding box), tool(id) locator, inspect() }.
 *  Why: the pointer-tool tests (B-047–B-051) all start from the dropped hero40 Spine files. */
async function openSpine(page) {
  const { errors } = await openViewer(page);
  await dropFiles(page, ["hero40_00.skel", "hero40_00.atlas", "spineboy.png"].map((name) => ({ name, path: resolve(HERO40, name), type: "" })));
  await waitLoaded(page, "spine");
  const canvas = await page.locator("[data-viewer-stage] canvas").boundingBox();
  const tool = (id) => page.locator(`[data-viewer-pointer-tool="${id}"]`);
  const inspect = () => page.evaluate(() => window.__spinalViewer.inspect());
  return { errors, canvas, tool, inspect };
}

/** In: page. Out: slot names of the visible Parts rows.
 *  Why: filters only hide rows; the visible set is what the user sees. */
const visibleParts = (page) => page.locator("[data-viewer-spine-part]").evaluateAll((nodes) =>
  nodes.filter((node) => !node.closest("li").hidden).map((node) => node.dataset.viewerSpinePart));
/** In: page. Out: values of the bone select's options. */
const boneOptions = (page) => page.locator('[data-viewer-hitbox-control="bone"] option').evaluateAll((nodes) => nodes.map((node) => node.value));

/** In: page, two [x, y] page points. Out: none; a primary-button drag between them. */
async function drag(page, [x1, y1], [x2, y2]) {
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2);
  await page.mouse.move(x2, y2);
  await page.mouse.up();
}

test("pointer tools: Interact is the default and only Interact auditions a drafted region", async ({ page }) => {
  const { errors, canvas, tool, inspect } = await openSpine(page);
  const names = await page.locator("[data-viewer-pointer-tool]").evaluateAll((nodes) => nodes.map((node) => node.textContent));
  expect(names).toEqual(["Draw hitboxes", "Select parts", "Pan", "Interact"]);
  // A vertical strip (owner 2026-12-15): one button per row, same left edge, top to bottom.
  const boxes = await page.locator("[data-viewer-pointer-tool]").evaluateAll((nodes) =>
    nodes.map((node) => { const r = node.getBoundingClientRect(); return { x: r.left, y: r.top, bottom: r.bottom }; }));
  for (let i = 1; i < boxes.length; i++) {
    expect(boxes[i].x).toBeCloseTo(boxes[0].x, 0);
    expect(boxes[i].y).toBeGreaterThanOrEqual(boxes[i - 1].bottom - 1);
  }
  expect((await inspect()).tool).toBe("interact");
  await expect(tool("interact")).toHaveAttribute("aria-pressed", "true");
  for (const id of ["hitboxes", "select", "pan"]) await expect(tool(id)).toHaveAttribute("aria-pressed", "false");

  const action = (name) => page.locator(`[data-viewer-action-${name}]`);
  await action("add").click(); // default action: plays on visible artwork
  await chooseStepAnimation(action("animation"), "jump");
  await action("speed").fill("10");
  await action("speed").press("Tab");
  const status = page.locator("[data-viewer-spine-status]");
  const centre = [canvas.x + canvas.width / 2, canvas.y + canvas.height / 2];
  await page.mouse.click(...centre);
  await expect(status).toHaveText("Played");
  for (const id of ["select", "pan"]) {
    await tool(id).click();
    await expect(tool(id)).toHaveAttribute("aria-pressed", "true");
    await expect(tool("interact")).toHaveAttribute("aria-pressed", "false");
    await page.evaluate(() => { document.querySelector("[data-viewer-spine-status]").value = ""; });
    await page.mouse.click(...centre);
    await page.waitForTimeout(300);
    await expect(status).toHaveText("");
  }
  // Opening an asset again starts in Interact.
  await dropFiles(page, ["hero40_00.skel", "hero40_00.atlas", "spineboy.png"].map((name) => ({ name, path: resolve(HERO40, name), type: "" })));
  await waitLoaded(page, "spine");
  expect((await inspect()).tool).toBe("interact");
  expect(errors).toEqual([]);
});

test("Draw hitboxes tool: the Draw button selects it, choosing it arms the form, and a shape returns to the previous tool", async ({ page }) => {
  const { errors, canvas, tool, inspect } = await openSpine(page);
  const field = (name) => page.locator(`[data-viewer-hitbox-control="${name}"]`);
  await field("kind").selectOption("rect");
  await field("name").fill("Tool region");
  await tool("select").click();
  await tool("hitboxes").click(); // arms drawing with the form's bone, shape and name
  await expect(field("cancel")).toBeEnabled();
  const x = canvas.x + canvas.width * 0.4;
  const y = canvas.y + canvas.height * 0.4;
  await drag(page, [x, y], [x + 60, y + 80]);
  await expect.poll(async () => (await inspect()).spine.draft?.hitboxes.length).toBe(1);
  expect((await inspect()).spine.draft.hitboxes[0]).toMatchObject({ name: "Tool region", bone: await field("bone").inputValue() });
  expect((await inspect()).tool).toBe("select");
  await expect(field("name")).toHaveValue("Tool region"); // the form keeps its values

  await field("draw").click(); // the existing button selects the tool
  expect((await inspect()).tool).toBe("hitboxes");
  await field("cancel").click();
  expect((await inspect()).tool).toBe("select");
  await tool("hitboxes").click();
  await tool("pan").click(); // leaving the tool cancels the armed drawing
  await expect(field("cancel")).toBeDisabled();
  await drag(page, [x, y], [x + 60, y + 80]);
  expect((await inspect()).spine.draft.hitboxes.length).toBe(1);
  expect(errors).toEqual([]);
});

test("B-083: a drawn hitbox takes the bone of the part under it; off the artwork the chosen bone stays", async ({ page }) => {
  const { errors, canvas, tool, inspect } = await openSpine(page);
  const field = (name) => page.locator(`[data-viewer-hitbox-control="${name}"]`);
  // Find a point on the head with Select parts (spineboy's head parts sit on the "head" bone).
  await tool("select").click();
  let head = null;
  for (const fy of [0.3, 0.25, 0.35, 0.45, 0.2]) {
    const point = [canvas.x + canvas.width * 0.5, canvas.y + canvas.height * fy];
    await page.mouse.click(...point);
    if (await field("bone").inputValue() === "head") { head = point; break; }
  }
  expect(head).toBeTruthy();
  await page.keyboard.press("Escape");
  const hitboxes = async () => (await inspect()).spine.draft?.hitboxes ?? [];

  // Start point on the head: the Bone select and the saved hitbox use "head".
  await field("bone").selectOption("root");
  await field("kind").selectOption("rect");
  await tool("hitboxes").click();
  await drag(page, head, [head[0] + 20, head[1] + 20]);
  await expect.poll(async () => (await hitboxes()).length).toBe(1);
  expect((await hitboxes())[0].bone).toBe("head");
  await expect(field("bone")).toHaveValue("head");

  // The user can still choose another bone; a shape off the artwork keeps it.
  await field("bone").selectOption("root");
  await tool("hitboxes").click();
  await drag(page, [canvas.x + 5, canvas.y + 5], [canvas.x + 25, canvas.y + 25]);
  await expect.poll(async () => (await hitboxes()).length).toBe(2);
  expect((await hitboxes())[1].bone).toBe("root");
  await expect(field("bone")).toHaveValue("root");

  // Start off the artwork, centre on the head: the centre decides.
  await tool("hitboxes").click();
  await drag(page, [canvas.x + 5, head[1] - 5], [2 * head[0] - canvas.x - 5, head[1] + 5]);
  await expect.poll(async () => (await hitboxes()).length).toBe(3);
  expect((await hitboxes())[2].bone).toBe("head");
  expect(errors).toEqual([]);
});

test("Select parts: a click marks and scrolls to the topmost part and chooses its bone", async ({ page }) => {
  const { errors, canvas, tool } = await openSpine(page);
  await page.locator("[data-viewer-tools]").evaluate((node) => { node.style.maxHeight = "200px"; });
  const marked = page.locator('[data-viewer-spine-parts] li[aria-current="true"]');
  await expect(marked).toHaveCount(0);
  // Interact does not pick.
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await expect(marked).toHaveCount(0);
  await tool("select").click();
  const bones = await boneOptions(page);
  // B-090: spineboy's idle animation moves the parts, so what a click picks depends on timing
  // (badly so under load). Check invariants, not exact picks (like B-074).
  const pick = async (fx, fy) => {
    await page.mouse.click(canvas.x + canvas.width * fx, canvas.y + canvas.height * fy);
    await expect(marked).toHaveCount(1);
    await expect(marked).toBeInViewport();
    const slot = await marked.locator("[data-viewer-spine-part]").getAttribute("data-viewer-spine-part");
    return [slot, await page.locator('[data-viewer-hitbox-control="bone"]').inputValue()];
  };
  const picked = [];
  for (const [fx, fy] of [[0.5, 0.45], [0.5, 0.7], [0.5, 0.3]]) picked.push(await pick(fx, fy));
  expect(new Set(picked.map(([slot]) => slot)).size).toBeGreaterThan(1);
  for (const [, bone] of picked) expect(bones).toContain(bone);
  // spineboy's face slots sit on the "head" bone: the bone comes from the slot, not its name.
  // Search the head area until a click lands on one of them.
  const FACE = ["mouth", "goggles", "eye"];
  let face = picked.find(([slot]) => FACE.includes(slot));
  for (const fy of [0.3, 0.25, 0.35, 0.2, 0.4, 0.28, 0.32]) {
    if (face) break;
    const result = await pick(0.5, fy);
    if (FACE.includes(result[0])) face = result;
  }
  expect(face, `no face part picked; picks: ${JSON.stringify(picked)}`).toBeTruthy();
  expect(face[1]).toBe("head");
  // A click on empty stage picks nothing and keeps the mark.
  await page.mouse.click(canvas.x + 5, canvas.y + 5);
  await expect(marked).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("Select parts: a box narrows the Parts list and the bone select; Escape and a click elsewhere clear it", async ({ page }) => {
  const { errors, canvas, tool } = await openSpine(page);
  const allParts = await visibleParts(page);
  const allBones = await boneOptions(page);
  const chosen = await page.locator('[data-viewer-hitbox-control="bone"]').inputValue();
  await tool("select").click();
  const box = page.locator("[data-viewer-part-box]");
  await expect(box).toBeHidden();
  const cx = canvas.x + canvas.width / 2;
  const cy = canvas.y + canvas.height / 2;
  await drag(page, [cx - 15, cy - 15], [cx + 15, cy + 15]);
  await expect(box).toBeVisible();
  const boxed = await visibleParts(page);
  expect(boxed.length).toBeGreaterThan(0);
  expect(boxed.length).toBeLessThan(allParts.length);
  const boxedBones = await boneOptions(page);
  expect(boxedBones.length).toBeLessThan(allBones.length);
  expect(boxedBones).toContain(chosen); // the chosen bone stays listed and chosen
  await expect(page.locator('[data-viewer-hitbox-control="bone"]')).toHaveValue(chosen);

  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  expect(await visibleParts(page)).toEqual(allParts);
  expect(await boneOptions(page)).toEqual(allBones);

  await drag(page, [cx - 15, cy - 15], [cx + 15, cy + 15]);
  await expect(box).toBeVisible();
  // The box takes the parts under it at release; the idle animation moves them, so the
  // second box can differ from the first (B-074). Check that it narrows again, not equality.
  const reboxed = await visibleParts(page);
  expect(reboxed.length).toBeGreaterThan(0);
  expect(reboxed.length).toBeLessThan(allParts.length);
  await page.mouse.click(cx, cy); // inside the box: picks, keeps the box
  await expect(box).toBeVisible();
  await page.mouse.click(canvas.x + 5, canvas.y + 5); // elsewhere: clears
  await expect(box).toBeHidden();
  expect(await visibleParts(page)).toEqual(allParts);
  expect(errors).toEqual([]);
});

test("Pan drags the preview without saving and resets on asset switch", async ({ page }) => {
  const { errors, canvas, tool, inspect } = await openSpine(page);
  const storage = await page.evaluate(() => JSON.stringify(localStorage));
  const start = (await inspect()).centre;
  const cx = canvas.x + canvas.width / 2;
  const cy = canvas.y + canvas.height / 2;
  await drag(page, [cx, cy], [cx + 60, cy + 40]); // Interact: no pan
  expect((await inspect()).centre).toEqual(start);
  await tool("pan").click();
  await drag(page, [cx, cy], [cx + 60, cy + 40]);
  const moved = (await inspect()).centre;
  expect(moved.x - start.x).toBeCloseTo(60 / canvas.width, 3);
  expect(moved.y - start.y).toBeCloseTo(40 / canvas.height, 3);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).toBe(storage);
  await dropFiles(page, ["hero40_00.skel", "hero40_00.atlas", "spineboy.png"].map((name) => ({ name, path: resolve(HERO40, name), type: "" })));
  await waitLoaded(page, "spine");
  await expect.poll(async () => (await inspect()).centre.x).toBeCloseTo(start.x, 5);
  expect((await inspect()).centre.y).toBeCloseTo(start.y, 5);
  expect(errors).toEqual([]);
});

test("the wheel zooms toward the pointer with any tool and the Zoom field follows", async ({ page }) => {
  const { errors, canvas, tool, inspect } = await openSpine(page);
  const zoom = page.locator("[data-viewer-zoom]");
  const px = canvas.x + canvas.width * 0.45;
  const py = canvas.y + canvas.height * 0.4;
  await tool("select").click();
  await page.mouse.click(px, py);
  const marked = page.locator('[data-viewer-spine-parts] li[aria-current="true"] [data-viewer-spine-part]');
  const before = await marked.getAttribute("data-viewer-spine-part");
  const start = await inspect();
  await page.mouse.move(px, py);
  await page.mouse.wheel(0, -200);
  await expect.poll(async () => (await inspect()).zoom).toBeGreaterThan(120);
  const after = await inspect();
  expect(Number(await zoom.inputValue())).toBeCloseTo(after.zoom, 1);
  // The model point under the pointer stays put: centre moves away from it by the zoom ratio.
  const ratio = after.zoom / start.zoom;
  const sx = px - canvas.x;
  const sy = py - canvas.y;
  expect(after.centre.x * canvas.width).toBeCloseTo(sx + (start.centre.x * canvas.width - sx) * ratio, 0);
  expect(after.centre.y * canvas.height).toBeCloseTo(sy + (start.centre.y * canvas.height - sy) * ratio, 0);
  await page.mouse.click(px, py);
  await expect(marked).toHaveAttribute("data-viewer-spine-part", before);
  // Zoom out with another tool; the field still follows.
  await tool("pan").click();
  await page.mouse.move(px, py);
  await page.mouse.wheel(0, 400);
  await expect.poll(async () => (await inspect()).zoom).toBeLessThan(after.zoom);
  expect(Number(await zoom.inputValue())).toBeCloseTo((await inspect()).zoom, 1);
  expect(errors).toEqual([]);
});

test("the animation-parts switch narrows both lists, follows the animation and combines with the other filters", async ({ page }) => {
  const { errors, canvas, tool, inspect } = await openSpine(page);
  const allParts = await visibleParts(page);
  const allBones = await boneOptions(page);
  const used = page.locator("[data-viewer-animation-parts]");
  await expect(used).not.toBeChecked();
  const choose = (name) => page.locator(`[data-viewer-animation-option="${name}"]`).click();
  const { animations } = await inspect();
  await used.check();
  const counts = {};
  for (const name of animations) {
    await choose(name);
    counts[name] = { parts: await visibleParts(page), bones: await boneOptions(page) };
  }
  const narrow = animations.find((name) => counts[name].parts.length < allParts.length);
  expect(narrow).toBeTruthy();
  expect(new Set(animations.map((name) => counts[name].parts.length)).size).toBeGreaterThan(1);
  await choose(narrow);
  expect(await visibleParts(page)).toEqual(counts[narrow].parts);
  expect(counts[narrow].bones.length).toBeLessThanOrEqual(allBones.length);

  // Text filter ∩ animation.
  const query = allParts.find((slot) => counts[narrow].parts.includes(slot)).slice(0, 3);
  await page.locator("[data-viewer-spine-parts-filter]").fill(query);
  const textOnly = allParts.filter((slot) => slot.toLowerCase().includes(query.toLowerCase()));
  expect(await visibleParts(page)).toEqual(counts[narrow].parts.filter((slot) => textOnly.includes(slot)));
  await page.locator("[data-viewer-spine-parts-filter]").fill("");

  // Box ∩ animation.
  await used.uncheck();
  expect(await visibleParts(page)).toEqual(allParts);
  await tool("select").click();
  const cx = canvas.x + canvas.width / 2;
  const cy = canvas.y + canvas.height / 2;
  await drag(page, [cx - 40, cy - 60], [cx + 40, cy + 60]);
  const boxed = await visibleParts(page);
  await used.check();
  expect(await visibleParts(page)).toEqual(boxed.filter((slot) => counts[narrow].parts.includes(slot)));
  await page.keyboard.press("Escape");
  expect(await visibleParts(page)).toEqual(counts[narrow].parts);
  await used.uncheck();
  expect(await visibleParts(page)).toEqual(allParts);
  expect(await boneOptions(page)).toEqual(allBones);
  expect(errors).toEqual([]);
});

/** In: page, showCharacter options built in the page by `build` (a function source returning them).
 *  Out: none; re-shows the opened asset like an embedded host and waits for it to load.
 *  Why: B-052 host options carry callbacks, so they are created inside the page. */
async function showAsHost(page, build) {
  await page.evaluate(`window.__spinalViewer.showOpened((${build.toString()})())`);
  await waitLoaded(page, "spine");
}

test("B-052 host contract: spineEdits seed the draft and onSpineEdits gets each validated change", async ({ page }) => {
  const { errors, canvas, inspect } = await openSpine(page);
  const slots = await page.locator("[data-viewer-spine-part]").evaluateAll((nodes) => nodes.map((node) => node.dataset.viewerSpinePart));
  const [seeded, toggled] = slots;
  await page.evaluate((hidden) => { window.__seed = { spinal: 2, parts: { hidden: [hidden] }, hitboxes: [] }; }, seeded);
  await showAsHost(page, () => ({
    spineEdits: window.__seed,
    onSpineEdits: async (companion) => { (window.__calls ??= []).push(JSON.parse(JSON.stringify(companion))); return true; },
  }));
  // Seeding: the sprite's edits show at once; opening is not a change.
  expect((await inspect()).spine.draft.parts.hidden).toEqual([seeded]);
  await expect(page.locator(`[data-viewer-spine-part="${seeded}"]`)).not.toBeChecked();
  expect(await page.evaluate(() => window.__calls ?? [])).toEqual([]);
  const last = () => page.evaluate(() => window.__calls.at(-1));
  const count = () => page.evaluate(() => window.__calls?.length ?? 0);

  // Parts.
  await page.locator(`[data-viewer-spine-part="${toggled}"]`).uncheck();
  await expect.poll(count).toBe(1);
  expect(await last()).toEqual((await inspect()).spine.draft);
  expect((await last()).parts.hidden).toEqual([seeded, toggled]);

  // Hitboxes.
  const field = (name) => page.locator(`[data-viewer-hitbox-control="${name}"]`);
  await field("kind").selectOption("rect");
  await field("name").fill("Host region");
  await field("draw").click();
  const x = canvas.x + canvas.width * 0.4;
  const y = canvas.y + canvas.height * 0.4;
  await drag(page, [x, y], [x + 60, y + 80]);
  await expect.poll(count).toBe(2);
  expect((await last()).hitboxes).toMatchObject([{ name: "Host region", shape: { type: "polygon" } }]);

  // Actions (the new hitbox is the selected trigger).
  const action = (name) => page.locator(`[data-viewer-action-${name}]`);
  await action("add").click();
  await chooseStepAnimation(action("animation"), "jump");
  await expect.poll(async () => (await last()).hitboxes[0].action.steps.map(({ animation }) => animation?.name)).toEqual(["jump"]);
  expect(await last()).toEqual((await inspect()).spine.draft);

  // A host that refuses keeps the sprite's edits: the preview draft is restored.
  const kept = await last();
  await page.evaluate((companion) => { window.__seed = companion; window.__calls = []; }, kept);
  await showAsHost(page, () => ({ spineEdits: window.__seed,
    onSpineEdits: async (companion) => { window.__calls.push(companion); return false; } }));
  await page.locator(`[data-viewer-spine-part="${seeded}"]`).click(); // the refused change is reverted at once
  await expect(page.locator("[data-viewer-spine-status]")).toHaveText("Edit not applied");
  expect(await count()).toBe(1);
  expect((await inspect()).spine.draft).toEqual(kept);
  await expect(page.locator(`[data-viewer-spine-part="${seeded}"]`)).not.toBeChecked();

  // The sprite's value is the truth on open: no spineEdits means the file companion, despite the retained draft.
  await showAsHost(page, () => ({ onSpineEdits: async () => true }));
  expect((await inspect()).spine.draft).toBeNull();
  // Standalone (no host options) keeps today's retention and never calls a host.
  await page.evaluate(() => { window.__calls = []; });
  await showAsHost(page, () => ({ spineEdits: window.__seed }));
  await showAsHost(page, () => ({}));
  expect((await inspect()).spine.draft).toEqual(kept);
  await page.locator(`[data-viewer-spine-part="${toggled}"]`).check();
  expect((await inspect()).spine.draft.parts.hidden).toEqual([seeded]);
  expect(await count()).toBe(0);
  expect(errors).toEqual([]);
});

test("B-052 host contract: colour seeds the tint and onColour is called once per settled change", async ({ page }) => {
  const { errors, inspect } = await openSpine(page);
  await showAsHost(page, () => ({ colour: "#FF0000",
    onColour: async (hex) => { (window.__colours ??= []).push(hex); return hex !== "#0000ff"; } }));
  const input = page.locator("[data-viewer-colour]");
  await expect(input).toHaveValue("#ff0000");
  expect((await inspect()).colour).toBe("#ff0000");
  await input.fill("#00ff00");
  await expect.poll(() => page.evaluate(() => window.__colours)).toEqual(["#00ff00"]);
  expect((await inspect()).colour).toBe("#00ff00");
  // Refused by the host: the preview returns to the last kept tint.
  await input.fill("#0000ff");
  await expect(input).toHaveValue("#00ff00");
  expect((await inspect()).colour).toBe("#00ff00");
  // A null seed means untinted, whatever the retained draft held.
  await showAsHost(page, () => ({ colour: null, onColour: async () => true }));
  await expect(input).toHaveValue("#ffffff");
  // Standalone (no host options): the retained draft is used and nothing is called.
  await showAsHost(page, () => ({ colour: "#123456" }));
  await showAsHost(page, () => ({}));
  await expect(input).toHaveValue("#123456");
  await input.fill("#654321");
  expect(await page.evaluate(() => window.__colours.length)).toBe(2);
  expect(errors).toEqual([]);
});

test("B-052 host contract: an in-place Spine save calls onFileSaved so the host can clear the sprite's edits", async ({ page }) => {
  const { errors } = await openSpine(page);
  await showAsHost(page, () => ({ onSpineEdits: async () => true, onFileSaved: async () => { window.__fileSaved = (window.__fileSaved ?? 0) + 1; } }));
  await page.locator("[data-viewer-spine-part]").first().uncheck();
  const payload = await page.evaluate(async () => {
    const data = await window.__spinalViewer.getSaveData();
    return { id: data.id, kind: data.kind, hidden: data.companion.parts.hidden };
  });
  expect(payload).toMatchObject({ kind: "spine", hidden: [expect.any(String)] });
  expect(await page.evaluate((id) => window.__spinalViewer.markSaved(id, "hash"), payload.id)).toBe(true);
  expect(await page.evaluate(() => window.__fileSaved)).toBe(1);
  // The saved draft stays in the preview (it now matches the file) and can be saved again.
  expect(await page.evaluate(async () => !!(await window.__spinalViewer.getSaveData()))).toBe(true);
  expect(errors).toEqual([]);
});

test("B-056: the standalone viewer has no Speech bubble menu", async ({ page }) => {
  const { errors } = await openSpine(page);
  await expect(page.locator("[data-viewer-tool]").first()).toBeVisible();
  await expect(page.locator('[data-viewer-tool="bubble"]')).toHaveCount(0);
  await expect(page.locator("[data-viewer-bubble-shape]")).toHaveCount(0);
  // Re-shown without host options (standalone), still none.
  await showAsHost(page, () => ({}));
  await expect(page.locator('[data-viewer-tool="bubble"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("B-056 host contract: bubble seeds the Speech bubble menu and onBubble gets each change", async ({ page }) => {
  const { errors } = await openSpine(page);
  await showAsHost(page, () => ({
    bubble: { shape: "box", theme: "vn", lines: ["Seeded"], order: "cycle", size: "m", seconds: 0, place: null, bone: "" },
    onBubble: async (bubble) => { (window.__bubbles ??= []).push(bubble); return bubble?.theme !== "pixel"; },
  }));
  const menu = page.locator('[data-viewer-tool="bubble"]');
  await expect(menu).toBeVisible();
  const control = (name) => menu.locator(`[data-viewer-bubble-${name}]`);
  await expect(control("shape")).toHaveValue("box");
  await expect(control("lines")).toHaveValue("Seeded");
  expect(await page.evaluate(() => window.__bubbles ?? [])).toEqual([]); // opening is not a change

  await control("lines").fill("One\nTwo");
  await expect.poll(() => page.evaluate(() => window.__bubbles.at(-1)?.lines)).toEqual(["One", "Two"]);
  // Preview shows the next line on the configurer's own preview.
  await control("preview").click();
  await expect(page.locator("[data-viewer-stage] .sb-bubble:not(.sb-out) .sb-text")).toHaveText("One");
  // Spine bones are offered as anchors.
  expect(await control("bone").locator("option").count()).toBeGreaterThan(1);

  // Refused by the host: the menu shows the previous settings again.
  await control("theme").selectOption("pixel");
  await expect(control("theme")).toHaveValue("vn");
  // "No bubble" hands null to the host and hides the options.
  await control("shape").selectOption("");
  await expect.poll(() => page.evaluate(() => window.__bubbles.at(-1))).toBeNull();
  await expect(control("theme")).toBeHidden();
  expect(errors).toEqual([]);
});
