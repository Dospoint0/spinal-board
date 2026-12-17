/**
 * B-022 browser save fallback: File System Access folder writes with private
 * backups and undo, plus the ZIP fallback when folder writing is unavailable.
 *
 * INDEX
 *   writeOpfsFiles    seed an OPFS directory from fixture bytes
 *   readOpfsText      read one OPFS file as text (null when missing)
 *   reAddHero         replace all sprites by a fresh hero40 sprite and wait for its companion (B-071)
 *   heroCompanionState   hero40's variant companion URLs and the fresh sprite's file companion parts
 *   stageSignature    stage pixel signature after one fresh frame
 *   previewPixels     the configurer preview canvas as RGBA bytes (from a screenshot)
 *   pixelDistance     mean absolute channel difference of two RGBA byte arrays
 *   expectPngInPlaceSaveOnStage   B-063 PNG in-place save + undo checks on the stage
 *   videoState / markVideo   a video sprite's <video> state / start counting its loop restarts (B-072)
 */
import { test, expect } from "playwright/test";
import { chromium } from "playwright";
import { readFile, copyFile, mkdir, mkdtemp, writeFile, symlink, cp } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serveStatic, ASSET_VIEW, openMenus } from "./helpers.js";
import { readCompanionBytes } from "../../src/runtime/companion-format.js";
import { createAssetSaveService } from "../../scripts/asset-save.mjs";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";

const SITE = "https://example.test/spinal-board/";
const artifact = /^(?:index\.html|viewer\.html|wallpaper\.html|style\.css|dist\/(?:editor\/editor|viewer\/viewer|template(?:-static)?\/wallpaper)\.js|vendor\/spine-[\d.]+\/(?:spine-webgl\.global\.js|LICENSE)|assets\/(?:[\w-]+\/)*[\w.-]+)$/;
const HERO = ".fixtures/library/characters/hero40";
const HERO_FILES = ["hero40_00.skel", "hero40_00.atlas", "spineboy.png"];

/** In: page, OPFS directory name and [{ name, base64 }].
 * Out: Promise<void>. Why: simulate a user-granted folder the browser can write. */
async function writeOpfsFiles(page, dirName, files) {
  await page.evaluate(async ({ dirName, files }) => {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(dirName, { create: true });
    for (const { name, base64 } of files) {
      const writable = await (await dir.getFileHandle(name, { create: true })).createWritable();
      await writable.write(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
      await writable.close();
    }
  }, { dirName, files });
}

/** In: page, OPFS directory and name. Out: text or null if absent. */
async function readOpfsText(page, dirName, name) {
  return page.evaluate(async ({ dirName, name }) => {
    try {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(dirName);
      const file = await (await dir.getFileHandle(name)).getFile();
      return await file.text();
    } catch {
      return null;
    }
  }, { dirName, name });
}

/** In: editor page with the hero40 folder library mounted.
 * Out: Promise<void> once a fresh hero40 sprite (all others removed) has loaded and its companion fetch settled.
 * Why: B-071: only a new load reads the variant's `companion` entry from the library list. */
async function reAddHero(page) {
  await page.evaluate(() => {
    const v = window.__spineViewer;
    for (const s of v.sprites()) v.scene.removeSprite(s.id);
    window.__reAdded = v.scene.addSprite("hero40");
  });
  // A Spine load emits `loaded` once, and again with `companion` set when the companion settles.
  await page.waitForFunction(() => {
    const s = window.__reAdded;
    const entry = Object.values(window.__spineViewer.CHARACTERS.find((c) => c.id === "hero40").variants)[0];
    return s.status?.code === "loaded" && (!entry.companion || s.status.companion !== undefined);
  });
}

/** In: editor page after reAddHero. Out: { companions: per-variant companion URL or null, hidden: file companion's hidden parts or null }. */
function heroCompanionState(page) {
  return page.evaluate(() => ({
    companions: Object.values(window.__spineViewer.CHARACTERS.find((c) => c.id === "hero40").variants).map((v) => v.companion ?? null),
    hidden: window.__reAdded.model.companion?.parts?.hidden ?? null,
  }));
}

async function heroPayload() {
  return Promise.all(HERO_FILES.map(async (name) => ({
    name, base64: (await readFile(resolve(HERO, name))).toString("base64"),
  })));
}

test("static editor saves a Spine companion in place with folder access, clears the sprite's Spine edits (B-052) and undoes it", async ({ browserName }, testInfo) => {
  test.skip(browserName !== "chromium", "File System Access API is Chromium-only");
  const context = await chromium.launchPersistentContext(testInfo.outputPath("profile"), { viewport: { width: 1280, height: 800 } });
  try {
  const page = context.pages()[0] ?? await context.newPage();
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", { value: { brands: [{ brand: "Chromium", version: "999" }] }, configurable: true });
    try { localStorage.setItem("spinalBoard.disclaimerSeen", "1"); } catch {}
    window.showDirectoryPicker = async ({ id } = {}) => {
      const root = await navigator.storage.getDirectory();
      return root.getDirectoryHandle(id === "spinal-board-save" ? "saved" : "hero40");
    };
  });
  await page.goto(SITE);
  await page.waitForFunction(() => !!window.__spineViewer);
  const payload = await heroPayload();
  await writeOpfsFiles(page, "hero40", payload);
  await writeOpfsFiles(page, "saved", []);
  const picker = page.locator("#stage-empty").getByRole("button", { name: "Choose library folder…" });
  await expect(picker).toBeEnabled();
  await picker.click();
  await page.waitForFunction(() => window.__spineViewer?.CHARACTERS?.some((c) => c.id === "hero40"));
  await page.locator("#stage-empty").getByRole("button", { name: /Add character/ }).click();
  await page.locator('.picker-cell[data-id="hero40"]').click();
  await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);
  const closePicker = page.locator("#picker-close");
  if (await closePicker.isVisible()) await closePicker.click();
  await page.locator("#asset-configurer-btn").click();
  const dialog = page.locator(ASSET_VIEW);
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  const part = dialog.locator("[data-viewer-spine-part]").first();
  const slot = await part.getAttribute("data-viewer-spine-part");
  await part.uncheck();
  // B-052: the edit is kept on the scene sprite first; the tint is not part of the file.
  const spriteEdits = () => page.evaluate(() => {
    const v = window.__spineViewer, s = v.sprites()[0];
    return { hidden: v.scene.getSpriteSpineEdits(s.id)?.parts?.hidden ?? null, tint: v.scene.sprites.get(s.id).tint };
  });
  await dialog.locator("[data-viewer-colour]").evaluate((node) => {
    node.value = "#25a649";
    node.dispatchEvent(new Event("input", { bubbles: true }));
    node.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect.poll(spriteEdits).toEqual({ hidden: [slot], tint: "#25a649" });
  const mode = dialog.locator("[data-viewer-save-mode]");
  expect(await mode.locator("option").evaluateAll((options) => options.map((option) => option.value)))
    .toEqual(["inplace", "separate", "zip"]);
  await mode.selectOption("inplace");
  await dialog.locator("[data-viewer-save-btn]").click();
  await expect(dialog.locator("[data-viewer-save-status]")).toHaveText("Saved");
  const saved = JSON.parse(await readOpfsText(page, "hero40", "hero40_00.spinal.json"));
  expect(saved.parts.hidden).toContain(slot);
  // Baked into the file: the sprite's Spine edits are cleared (onFileSaved); its tint stays.
  await expect.poll(spriteEdits).toEqual({ hidden: null, tint: "#25a649" });
  // B-063: the stage sprite now acts on the saved file, so the part stays hidden.
  const stageCompanion = () => page.evaluate(() => {
    const model = window.__spineViewer.players[0];
    return { file: model.companion?.parts.hidden ?? null, effective: model.effectiveCompanion?.parts.hidden ?? null };
  });
  expect(await stageCompanion()).toEqual({ file: [slot], effective: [slot] });
  await dialog.locator("[data-viewer-undo]").click();
  await expect(dialog.locator("[data-viewer-save-status]")).toHaveText("Undone");
  expect(await readOpfsText(page, "hero40", "hero40_00.spinal.json")).toBeNull();
  // B-064: undo restores the sprite's pre-save edits and the pre-save (absent) file companion.
  await expect.poll(spriteEdits).toEqual({ hidden: [slot], tint: "#25a649" });
  expect(await stageCompanion()).toEqual({ file: null, effective: [slot] });
  // B-071: the undo deleted the created companion, so a fresh load of the sprite has none.
  await page.keyboard.press("Escape");
  await reAddHero(page);
  expect(await heroCompanionState(page)).toEqual({ companions: [null], hidden: null });
  } finally {
    await context.close();
  }
});

// B-071: the rescan after an in-place save must also associate a newly created companion with its
// skeleton, so a later load of that variant in the session (remove and re-add) reads the file.
test("static editor associates a companion created by an in-place save with later loads of its sprite (B-071)", async ({ browserName }, testInfo) => {
  test.skip(browserName !== "chromium", "File System Access API is Chromium-only");
  const context = await chromium.launchPersistentContext(testInfo.outputPath("profile"), { viewport: { width: 1280, height: 800 } });
  try {
  const page = context.pages()[0] ?? await context.newPage();
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", { value: { brands: [{ brand: "Chromium", version: "999" }] }, configurable: true });
    try { localStorage.setItem("spinalBoard.disclaimerSeen", "1"); } catch {}
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("hero40");
  });
  await page.goto(SITE);
  await page.waitForFunction(() => !!window.__spineViewer);
  await writeOpfsFiles(page, "hero40", await heroPayload());
  await page.locator("#stage-empty").getByRole("button", { name: "Choose library folder…" }).click();
  await page.waitForFunction(() => window.__spineViewer?.CHARACTERS?.some((c) => c.id === "hero40"));
  await page.locator("#stage-empty").getByRole("button", { name: /Add character/ }).click();
  await page.locator('.picker-cell[data-id="hero40"]').click();
  await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);
  const closePicker = page.locator("#picker-close");
  if (await closePicker.isVisible()) await closePicker.click();
  await page.locator("#asset-configurer-btn").click();
  const dialog = page.locator(ASSET_VIEW);
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  const part = dialog.locator("[data-viewer-spine-part]").first();
  const slot = await part.getAttribute("data-viewer-spine-part");
  await part.uncheck();
  await dialog.locator("[data-viewer-save-mode]").selectOption("inplace");
  await dialog.locator("[data-viewer-save-btn]").click();
  await expect(dialog.locator("[data-viewer-save-status]")).toHaveText("Saved");
  expect(JSON.parse(await readOpfsText(page, "hero40", "hero40_00.spinal.json")).parts.hidden).toContain(slot);
  await page.keyboard.press("Escape");
  await reAddHero(page);
  await expect.poll(() => heroCompanionState(page)).toEqual({ companions: ["library/hero40_00.spinal.json"], hidden: [slot] });
  } finally {
    await context.close();
  }
});

/** In: editor page. Out: promise of the stage pixel signature after one fresh frame.
 * Why: B-063 checks what the stage draws, not the runtime's edit bookkeeping. */
function stageSignature(page) {
  return page.evaluate(() => {
    const stage = window.__spineViewer.stage;
    stage.renderOnce();
    return stage.pixelSignature();
  });
}

/** In: editor page with the asset configurer open.
 * Out: promise of the preview canvas's RGBA bytes (Buffer), decoded from an element screenshot.
 * Why: B-070: the preview's WebGL canvas keeps no drawing buffer, so read what is on screen.
 *   The bytes come back as one base64 string: a plain number array of the full-size Asset view
 *   canvas (~2M entries) took seconds per call to serialize and timed the B-063 tests out on CI. */
async function previewPixels(page) {
  const png = await page.locator(`${ASSET_VIEW} [data-viewer-stage] canvas`).screenshot();
  const b64 = await page.evaluate(async (b64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    const blob = new Blob([ctx.getImageData(0, 0, bitmap.width, bitmap.height).data]);
    const url = await new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(blob); });
    return url.slice(url.indexOf(",") + 1);
  }, png.toString("base64"));
  return Buffer.from(b64, "base64");
}

/** In: two RGBA byte arrays of the same length. Out: mean absolute channel difference (0-255). */
function pixelDistance(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}

/** In: editor page whose library holds one PNG (characterId), with in-place saving available.
 * Out: assertions on edit lists, sibling edits and stage pixels across an in-place save and its undo.
 * Why: B-063: after an in-place save every loaded sprite of the file must draw from the saved bytes
 *   and keep its own edits; undo switches them back to the old file. */
async function expectPngInPlaceSaveOnStage(page, characterId) {
  // A served library starts with its first asset on the stage; a folder library starts empty.
  const onStage = () => page.evaluate((id) => [...window.__spineViewer.scene.sprites.values()]
    .some((s) => s.characterId === id && s.status?.code === "loaded"), characterId);
  if (!(await onStage())) {
    await page.locator("#stage-empty").getByRole("button", { name: /Add character/ }).click();
    await page.locator(`.picker-cell[data-id=${JSON.stringify(characterId)}]`).click();
    const closePicker = page.locator("#picker-close");
    if (await closePicker.isVisible()) await closePicker.click();
  }
  await expect.poll(onStage).toBe(true);
  // A hidden sibling of the same file with its own crop: it must keep it across the save.
  const crop = { op: "crop", x: 8, y: 12, w: 48, h: 24 };
  const ids = await page.evaluate(async ({ characterId, crop }) => {
    const v = window.__spineViewer;
    const target = v.activeId;
    const sibling = v.scene.addSprite(characterId, { settings: { x: 0.8 } });
    await new Promise((done) => { const wait = () => (sibling.status?.code === "loaded" ? done() : setTimeout(wait, 20)); wait(); });
    v.elements.setHidden(sibling.id, true);
    await v.scene.setSpriteImageEdits(sibling.id, { v: 1, ops: [crop] });
    v.scene.activateSprite(target);
    return { target, sibling: sibling.id };
  }, { characterId, crop });
  const spriteState = () => page.evaluate(({ target, sibling }) => {
    const { scene } = window.__spineViewer;
    return { target: scene.getSpriteImageEdits(target).ops.length, sibling: scene.getSpriteImageEdits(sibling).ops,
      siblingSize: scene.sprites.get(sibling).model.imageSize() };
  }, ids);
  const original = await stageSignature(page);
  await page.locator("#asset-configurer-btn").click();
  const dialog = page.locator(ASSET_VIEW);
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  const previewOriginal = await previewPixels(page);
  await openMenus(dialog, "colour-adjust"); // Q3: starts collapsed
  const adjust = dialog.locator('form[data-viewer-png-tool="colour-adjust"]');
  await adjust.locator('[name="brightness"]').fill("0.4");
  await adjust.getByRole("button", { name: "Apply", exact: true }).click();
  await expect.poll(spriteState).toMatchObject({ target: 1, sibling: [crop] });
  const edited = await stageSignature(page);
  expect(edited).not.toBe(original);
  await expect.poll(async () => pixelDistance(await previewPixels(page), previewOriginal)).toBeGreaterThan(5);
  const previewEdited = await previewPixels(page);
  // B-070: share of the edit's own effect by which the preview differs from the edited picture.
  const previewOffEdited = async () => pixelDistance(await previewPixels(page), previewEdited)
    / pixelDistance(previewEdited, previewOriginal);
  // Distance from the edited picture, relative to the edit's own effect (encode/decode rounding allowed).
  const offEdited = async () => Math.abs((await stageSignature(page)) - edited) / Math.abs(edited - original);
  const cropped = { target: 0, sibling: [crop], siblingSize: { width: 48, height: 24 } };
  await dialog.locator("[data-viewer-save-mode]").selectOption("inplace");
  await dialog.locator("[data-viewer-save-btn]").click();
  await expect(dialog.locator("[data-viewer-save-status]")).toHaveText("Saved");
  // The file holds the edit: the sprite's list is cleared, yet the stage still shows the edited pixels.
  await expect.poll(spriteState).toEqual(cropped);
  await expect.poll(offEdited, { message: "stage shows the saved file" }).toBeLessThan(0.02);
  await expect.poll(previewOffEdited, { message: "configurer preview shows the saved file (B-070)" }).toBeLessThan(0.05);
  // B-064: undo restores the old file and the sprite's edit; the stage shows the same picture.
  await dialog.locator("[data-viewer-undo]").click();
  await expect(dialog.locator("[data-viewer-save-status]")).toHaveText("Undone");
  await expect.poll(spriteState).toEqual({ ...cropped, target: 1 });
  await expect.poll(offEdited, { message: "edit replays on the restored file" }).toBeLessThan(0.02);
  // B-073: the preview is back on the restored file with the restored edit, so it looks the same
  // and the next preview edit builds on that list (not on the saved bytes with an empty list).
  await expect.poll(previewOffEdited, { message: "configurer preview shows the restored file + edit (B-073)" }).toBeLessThan(0.05);
  await adjust.locator('[name="brightness"]').fill("0.2");
  await adjust.getByRole("button", { name: "Apply", exact: true }).click();
  await expect.poll(spriteState, { message: "a preview edit after undo appends to the restored edit (B-073)" })
    .toEqual({ ...cropped, target: 2 });
}

test("desktop editor in-place PNG save shows the saved pixels on the stage at once and keeps sibling edits (B-063)", async ({ page, request }) => {
  const token = process.env.LWPG_TEST_WRITE_TOKEN;
  const lib = join(tmpdir(), `spinal-board-png-inplace-${Date.now()}`);
  const file = join(lib, "pngs", "sample.png");
  await mkdir(join(lib, "pngs"), { recursive: true });
  await copyFile("tests/fixtures/media/sample.png", file);
  const before = await readFile(file);
  try {
    expect((await request.post("/api/content", { data: { dir: lib } })).ok()).toBe(true);
    // The Electron preload bridge: the save adapter only needs the desktop flag and the write token.
    await page.addInitScript((token) => {
      window.spinalBoard = { isDesktop: true, getWriteToken: async () => token };
      try { localStorage.setItem("spinalBoard.disclaimerSeen", "1"); } catch {}
    }, token);
    await page.goto("/");
    await page.waitForFunction(() => window.__spineViewer?.CHARACTERS?.some((c) => c.kind === "image"));
    const characterId = await page.evaluate(() => window.__spineViewer.CHARACTERS.find((c) => c.kind === "image").id);
    await page.waitForFunction(() => [...window.__spineViewer.scene.sprites.values()].some((s) => s.status?.code === "loaded"));
    await expectPngInPlaceSaveOnStage(page, characterId);
    expect(await readFile(file)).toEqual(before);
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
    rmSync(lib, { recursive: true, force: true });
  }
});

// Folder libraries hold File snapshots that the in-place write makes unreadable; the editor rescans
// the folder (owner, Option C) before the stage re-reads the saved PNG.
test("static editor in-place PNG save shows the saved pixels on the stage at once and keeps sibling edits (B-063)", async ({ browserName }, testInfo) => {
  test.skip(browserName !== "chromium", "File System Access API is Chromium-only");
  const context = await chromium.launchPersistentContext(testInfo.outputPath("profile"), { viewport: { width: 1280, height: 800 } });
  try {
  const page = context.pages()[0] ?? await context.newPage();
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", { value: { brands: [{ brand: "Chromium", version: "999" }] }, configurable: true });
    try { localStorage.setItem("spinalBoard.disclaimerSeen", "1"); } catch {}
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("pngs");
  });
  await page.goto(SITE);
  await page.waitForFunction(() => !!window.__spineViewer);
  const png = (await readFile("tests/fixtures/media/sample.png")).toString("base64");
  await writeOpfsFiles(page, "pngs", [{ name: "sample.png", base64: png }]);
  await page.locator("#stage-empty").getByRole("button", { name: "Choose library folder…" }).click();
  await page.waitForFunction(() => window.__spineViewer?.CHARACTERS?.some((c) => c.kind === "image"));
  const characterId = await page.evaluate(() => window.__spineViewer.CHARACTERS.find((c) => c.kind === "image").id);
  await expectPngInPlaceSaveOnStage(page, characterId);
  } finally {
    await context.close();
  }
});

/** In: editor page, sprite id of a video sprite.
 * Out: { error, paused, time, wraps } of its <video>; `wraps` counts loop restarts since `markVideo`.
 * Why: B-072: a rescan revokes the asset source's blob URLs, possibly under a playing video. */
function videoState(page, spriteId) {
  return page.evaluate((id) => {
    const video = window.__spineViewer.scene.sprites.get(id)?.model?.videoEl;
    if (!video) return null;
    return { error: video.error?.code ?? null, paused: video.paused, time: video.currentTime, wraps: video.__wraps ?? 0 };
  }, spriteId);
}

/** In: editor page, video sprite id. Out: Promise<void>; starts counting loop restarts on its <video>. */
function markVideo(page, spriteId) {
  return page.evaluate((id) => {
    const video = window.__spineViewer.scene.sprites.get(id).model.videoEl;
    video.__wraps = 0;
    let last = video.currentTime;
    video.addEventListener("timeupdate", () => {
      if (video.currentTime < last) video.__wraps++;
      last = video.currentTime;
    });
  }, spriteId);
}

// B-072: the rescan after an in-place save resets the runtime asset source, which revokes every cached
// blob URL, including the one a looping video of the same folder is playing from.
test("static editor keeps a looping folder video playing across an in-place save of another asset (B-072)", async ({ browserName }, testInfo) => {
  test.skip(browserName !== "chromium", "File System Access API is Chromium-only");
  const context = await chromium.launchPersistentContext(testInfo.outputPath("profile"), { viewport: { width: 1280, height: 800 } });
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgentData", { value: { brands: [{ brand: "Chromium", version: "999" }] }, configurable: true });
      try { localStorage.setItem("spinalBoard.disclaimerSeen", "1"); } catch {}
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("media");
    });
    await page.goto(SITE);
    await page.waitForFunction(() => !!window.__spineViewer);
    const base64 = async (path) => (await readFile(path)).toString("base64");
    await writeOpfsFiles(page, "media", [
      { name: "sample.png", base64: await base64("tests/fixtures/media/sample.png") },
      { name: "sample.webm", base64: await base64("tests/fixtures/media/sample.webm") },
    ]);
    await page.locator("#stage-empty").getByRole("button", { name: "Choose library folder…" }).click();
    await page.waitForFunction(() => ["image", "video"].every((kind) => window.__spineViewer?.CHARACTERS?.some((c) => c.kind === kind)));
    const ids = await page.evaluate(() => Object.fromEntries(["image", "video"]
      .map((kind) => [kind, window.__spineViewer.CHARACTERS.find((c) => c.kind === kind).id])));
    // The PNG is the active sprite (the configurer edits it); the video plays beside it.
    await page.locator("#stage-empty").getByRole("button", { name: /Add character/ }).click();
    await page.locator(`.picker-cell[data-id=${JSON.stringify(ids.image)}]`).click();
    const closePicker = page.locator("#picker-close");
    if (await closePicker.isVisible()) await closePicker.click();
    await page.waitForFunction((id) => [...window.__spineViewer.scene.sprites.values()]
      .some((s) => s.characterId === id && s.status?.code === "loaded"), ids.image);
    const addVideo = () => page.evaluate(async (id) => {
      const sprite = window.__spineViewer.scene.addSprite(id, { activate: false, settings: { x: 0.2 } });
      await new Promise((done) => { const wait = () => (["loaded", "error"].includes(sprite.status?.code) ? done() : setTimeout(wait, 20)); wait(); });
      return { id: sprite.id, status: sprite.status.code };
    }, ids.video);
    const video = await addVideo();
    expect(video.status).toBe("loaded");
    await markVideo(page, video.id);
    await expect.poll(async () => (await videoState(page, video.id)).wraps, { timeout: 10000 }).toBeGreaterThan(0);
    // The stage pixels change with every video frame, so this save skips the B-063 pixel checks.
    await page.locator("#asset-configurer-btn").click();
    const dialog = page.locator(ASSET_VIEW);
    await openMenus(dialog, "colour-adjust"); // Q3: starts collapsed
    const adjust = dialog.locator('form[data-viewer-png-tool="colour-adjust"]');
    await adjust.locator('[name="brightness"]').fill("0.4");
    await adjust.getByRole("button", { name: "Apply", exact: true }).click();
    await dialog.locator("[data-viewer-save-mode]").selectOption("inplace");
    await dialog.locator("[data-viewer-save-btn]").click();
    await expect(dialog.locator("[data-viewer-save-status]")).toHaveText("Saved");
    await dialog.locator("[data-viewer-undo]").click();
    await expect(dialog.locator("[data-viewer-save-status]")).toHaveText("Undone");
    await page.keyboard.press("Escape");
    // After the save and its undo (two rescans), the same video keeps looping without an error.
    await markVideo(page, video.id);
    // Its blob URL is revoked by now (checked by hand, also with a 35 MB 6 s 1080p webm): Chromium keeps
    // playing and looping a media element whose blob URL is revoked after it started loading.
    await expect.poll(async () => (await videoState(page, video.id)).wraps, { timeout: 10000 }).toBeGreaterThan(1);
    expect(await videoState(page, video.id)).toMatchObject({ error: null, paused: false });
    // A reload of the video sprite reads the rescanned file.
    await page.evaluate((id) => window.__spineViewer.scene.removeSprite(id), video.id);
    const again = await addVideo();
    expect(again.status).toBe("loaded");
    await markVideo(page, again.id);
    await expect.poll(async () => (await videoState(page, again.id)).wraps, { timeout: 10000 }).toBeGreaterThan(0);
    // An editor reload restores the video sprite from the remembered folder and plays it.
    await page.reload();
    await page.waitForFunction((id) => [...(window.__spineViewer?.scene?.sprites?.values() ?? [])]
      .some((s) => s.characterId === id && s.status?.code === "loaded"), ids.video);
    const restored = await page.evaluate((id) => [...window.__spineViewer.scene.sprites.values()].find((s) => s.characterId === id).id, ids.video);
    await markVideo(page, restored);
    await expect.poll(async () => (await videoState(page, restored)).wraps, { timeout: 10000 }).toBeGreaterThan(0);
  } finally {
    await context.close();
  }
});

test("static editor separate-folder save copies exact dependencies", async ({ browserName }, testInfo) => {
  test.skip(browserName !== "chromium", "File System Access API is Chromium-only");
  const context = await chromium.launchPersistentContext(testInfo.outputPath("profile"), { viewport: { width: 1280, height: 800 } });
  try {
  const page = context.pages()[0] ?? await context.newPage();
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", { value: { brands: [{ brand: "Chromium", version: "999" }] }, configurable: true });
    try { localStorage.setItem("spinalBoard.disclaimerSeen", "1"); } catch {}
    window.showDirectoryPicker = async ({ id } = {}) => {
      const root = await navigator.storage.getDirectory();
      return root.getDirectoryHandle(id === "spinal-board-save" ? "saved" : "hero40");
    };
  });
  await page.goto(SITE);
  await page.waitForFunction(() => !!window.__spineViewer);
  await writeOpfsFiles(page, "hero40", await heroPayload());
  await writeOpfsFiles(page, "saved", []);
  await page.locator("#stage-empty").getByRole("button", { name: "Choose library folder…" }).click();
  await page.waitForFunction(() => window.__spineViewer?.CHARACTERS?.some((c) => c.id === "hero40"));
  await page.locator("#stage-empty").getByRole("button", { name: /Add character/ }).click();
  await page.locator('.picker-cell[data-id="hero40"]').click();
  await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);
  const closePicker = page.locator("#picker-close");
  if (await closePicker.isVisible()) await closePicker.click();
  await page.locator("#asset-configurer-btn").click();
  const dialog = page.locator(ASSET_VIEW);
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  await dialog.locator("[data-viewer-spine-part]").first().uncheck();
  // B-065: an authored action-level loop is written to the file.
  await openMenus(dialog, "actions"); // Q3: starts collapsed
  await dialog.locator("[data-viewer-action-add]").click();
  await dialog.locator("[data-viewer-action-loop]").check();
  await dialog.locator("[data-viewer-save-mode]").selectOption("separate");
  await dialog.locator("[data-viewer-save-destination]").click();
  await dialog.locator("[data-viewer-save-btn]").click();
  await expect(dialog.locator("[data-viewer-save-status]")).toHaveText("Saved");
  const savedCompanion = JSON.parse(await readOpfsText(page, "saved", "hero40_00.spinal.json"));
  // B-069: the editor writes combined steps; the file lists only the parts a step has.
  expect(savedCompanion).toMatchObject({ spinal: 2, defaultAction: { loop: true, steps: [{ animation: { repeat: 1, speed: 1 } }] } });
  expect(Object.keys(savedCompanion.defaultAction.steps[0])).toEqual(["animation"]);
  expect(savedCompanion.defaultAction.steps[0]).not.toHaveProperty("loop");
  const copied = await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("saved");
    const names = [];
    for await (const [name] of dir.entries()) names.push(name);
    return names.sort();
  });
  expect(copied).toEqual(["hero40_00.atlas", "hero40_00.skel", "hero40_00.spinal.json", "spineboy.png"].sort());
  } finally {
    await context.close();
  }
});

test("copied-file library without folder write access downloads a ZIP of the edited set", async ({ page }) => {
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
  await page.addInitScript(() => { window.showDirectoryPicker = undefined; });
  await page.goto(SITE);
  await page.waitForFunction(() => !!window.__spineViewer);
  const dialog = page.locator(ASSET_VIEW);
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#stage-empty").getByRole("button", { name: "Choose library folder…" }).click();
  await (await chooser).setFiles(resolve(HERO));
  await page.waitForFunction(() => window.__spineViewer?.CHARACTERS?.some((c) => c.id === "hero40"));
  await page.locator("#stage-empty").getByRole("button", { name: /Add character/ }).click();
  await page.locator('.picker-cell[data-id="hero40"]').click();
  await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);
  const closePicker = page.locator("#picker-close");
  if (await closePicker.isVisible()) await closePicker.click();
  await page.locator("#asset-configurer-btn").click();
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  await dialog.locator("[data-viewer-spine-part]").first().uncheck();
  await expect(dialog.locator("[data-viewer-save-mode] option")).toHaveCount(1);
  await expect(dialog.locator("[data-viewer-save-mode]")).toHaveValue("zip");
  const downloading = page.waitForEvent("download");
  await dialog.locator("[data-viewer-save-btn]").click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  const zip = test.info().outputPath("edited-assets.zip");
  await download.saveAs(zip);
  const names = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n");
  expect(names).toEqual(expect.arrayContaining(["hero40_00.spinal.json", "hero40_00.skel", "hero40_00.atlas", "spineboy.png"]));
});

/** In: request context, path, body, headers. Out: response.
 * Why: route security tests exercise the real server HTTP boundary. */
function savePost(request, path, data, headers = {}) {
  return request.post(path, {
    headers: { "Content-Type": "application/json", ...headers },
    data,
  });
}

test("desktop writer routes require the launch token and same-host Origin", async ({ request }) => {
  const token = process.env.LWPG_TEST_WRITE_TOKEN;
  const origin = new URL(test.info().project.use.baseURL).origin;
  const path = join(tmpdir(), `spinal-board-grant-${Date.now()}`);
  await mkdir(path, { recursive: true });
  const body = { path };
  expect((await savePost(request, "/api/save/grants", body)).status()).toBe(403);
  expect((await savePost(request, "/api/save/grants", body, { origin })).status()).toBe(403);
  expect((await savePost(request, "/api/save/grants", body, { origin: "https://evil.test", "x-spinal-write-token": token })).status()).toBe(403);
  expect((await savePost(request, "/api/save/grants", body, { origin, "x-spinal-write-token": token })).status()).toBe(200);
});

test("desktop writer saves exact dependencies, detects conflicts, and undoes in-place and separate writes", async ({ request }, testInfo) => {
  const token = process.env.LWPG_TEST_WRITE_TOKEN;
  const origin = new URL(test.info().project.use.baseURL).origin;
  const headers = { origin, "x-spinal-write-token": token };
  const sourceLib = join(tmpdir(), `spinal-board-save-source-${Date.now()}`);
  const dest = join(tmpdir(), `spinal-board-save-dest-${Date.now()}`);
  await cp(resolve(HERO), join(sourceLib, "characters", "hero40"), { recursive: true });
  await mkdir(dest, { recursive: true });
  try {
    expect((await request.post("/api/content", { data: { dir: sourceLib } })).ok()).toBe(true);
    const grant = await (await savePost(request, "/api/save/grants", { path: dest }, headers)).json();
    const asset = {
      skel: "library/characters/hero40/hero40_00.skel",
      atlas: "library/characters/hero40/hero40_00.atlas",
    };
    const firstCompanion = { spinal: 2, parts: { hidden: ["portal-bg"] }, hitboxes: [] };
    const secondCompanion = { spinal: 2, parts: { hidden: ["other-slot"] }, hitboxes: [] };
    const save = (mode, companion, baseHash, extra = {}) => savePost(request, "/api/save", {
      mode, kind: "spine", asset, companion, baseHash, ...extra,
    }, headers);

    const first = await save("separate", firstCompanion, null, { grantId: grant.id });
    expect(first.status()).toBe(200);
    const firstData = await first.json();
    for (const name of ["hero40_00.skel", "hero40_00.atlas", "spineboy.png", "hero40_00.spinal.json"]) {
      expect(await readFile(join(dest, "characters/hero40", name))).toBeTruthy();
    }
    expect(await readFile(join(dest, "characters/hero40/hero40_00.skel")))
      .toEqual(await readFile(join(sourceLib, "characters/hero40/hero40_00.skel")));
    expect(readCompanionBytes(await readFile(join(dest, "characters/hero40/hero40_00.spinal.json"))).companion)
      .toEqual(readCompanionBytes(Buffer.from(JSON.stringify(firstCompanion))).companion);

    const second = await save("separate", secondCompanion, firstData.targetHash, { grantId: grant.id });
    expect(second.status()).toBe(200);
    const secondData = await second.json();
    const destCompanion = join(dest, "characters/hero40/hero40_00.spinal.json");
    expect(readCompanionBytes(await readFile(destCompanion)).companion.parts.hidden).toEqual(["other-slot"]);
    const secondBytes = await readFile(destCompanion);
    const foreign = JSON.stringify({ spinal: 2, parts: { hidden: ["external"] }, hitboxes: [] });
    await writeFile(destCompanion, foreign);
    expect((await save("separate", firstCompanion, secondData.targetHash, { grantId: grant.id })).status()).toBe(409);
    expect(await readFile(destCompanion, "utf8")).toBe(foreign);
    await writeFile(destCompanion, secondBytes);
    const undo = await (await savePost(request, "/api/save/undo", { key: secondData.key }, headers)).json();
    expect(undo).toMatchObject({ ok: true, canUndo: true, targetHash: firstData.targetHash });
    expect(readCompanionBytes(await readFile(destCompanion)).companion.parts.hidden).toEqual(["portal-bg"]);

    const inPlace = join(sourceLib, "characters/hero40/hero40_00.spinal.json");
    const skelBefore = await readFile(join(sourceLib, "characters/hero40/hero40_00.skel"));
    const a = await save("inplace", firstCompanion, null);
    expect(a.status()).toBe(200);
    const aData = await a.json();
    expect(readCompanionBytes(await readFile(inPlace)).companion.parts.hidden).toEqual(["portal-bg"]);
    expect(await readFile(join(sourceLib, "characters/hero40/hero40_00.skel"))).toEqual(skelBefore);
    const b = await save("inplace", secondCompanion, aData.targetHash);
    expect(b.status()).toBe(200);
    const bData = await b.json();
    const inPlaceBytes = await readFile(inPlace);
    await writeFile(inPlace, "external change");
    expect((await save("inplace", firstCompanion, "0".repeat(64))).status()).toBe(409);
    await writeFile(inPlace, inPlaceBytes);
    expect(readCompanionBytes(await readFile(inPlace)).companion.parts.hidden).toEqual(["other-slot"]);
    expect(await (await savePost(request, "/api/save/undo", { key: bData.key }, headers)).json())
      .toMatchObject({ ok: true, canUndo: true, targetHash: aData.targetHash });
    expect(readCompanionBytes(await readFile(inPlace)).companion.parts.hidden).toEqual(["portal-bg"]);
    expect(await (await savePost(request, "/api/save/undo", { key: bData.key }, headers)).json())
      .toMatchObject({ ok: true, canUndo: false, targetHash: null });
    await expect(readFile(inPlace)).rejects.toThrow();

    // A symlink in the granted destination cannot redirect writes outside it.
    const outside = join(tmpdir(), `spinal-board-outside-${Date.now()}`);
    await mkdir(outside, { recursive: true });
    const linked = join(tmpdir(), `spinal-board-linked-${Date.now()}`);
    await mkdir(linked, { recursive: true });
    await symlink(outside, join(linked, "characters"));
    const linkedGrant = await (await savePost(request, "/api/save/grants", { path: linked }, headers)).json();
    expect((await save("separate", firstCompanion, null, { grantId: linkedGrant.id })).status()).toBe(403);
    expect(await readFile(join(outside, "characters/hero40/hero40_00.spinal.json"), "utf8").catch(() => null)).toBeNull();
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});

test("save service keeps private backups with mode 0700/0600 and deletes them on close", async () => {
  const root = await mkdtemp(join(tmpdir(), "spinal-board-service-"));
  const content = join(root, "content");
  const backupParent = join(root, "backups");
  await cp(resolve(HERO), join(content, "hero40"), { recursive: true });
  await mkdir(backupParent, { recursive: true });
  const service = createAssetSaveService({ contentDir: content, backupParent });
  try {
    const backupRoots = () => readdirSync(backupParent).map((name) => join(backupParent, name));
    expect(backupRoots()).toHaveLength(1);
    const backupRoot = backupRoots()[0];
    expect(statSync(backupRoot).mode & 0o777).toBe(0o700);
    const asset = { skel: "hero40/hero40_00.skel", atlas: "hero40/hero40_00.atlas" };
    const first = await service.save({
      mode: "inplace", kind: "spine", asset, baseHash: null,
      companion: { spinal: 2, parts: { hidden: ["portal-bg"] }, hitboxes: [] },
    });
    expect(first.targetHash).toMatch(/^[0-9a-f]{64}$/);
    const second = await service.save({
      mode: "inplace", kind: "spine", asset, baseHash: first.targetHash,
      companion: { spinal: 2, parts: { hidden: ["other"] }, hitboxes: [] },
    });
    const backups = readdirSync(backupRoot);
    expect(backups).toHaveLength(1);
    expect(statSync(join(backupRoot, backups[0])).mode & 0o777).toBe(0o600);
    await service.undo({ key: second.key });
    expect(readdirSync(backupParent)).toEqual([]);
  } finally {
    service.close();
  }
  expect(readdirSync(backupParent)).toEqual([]);
  rmSync(root, { recursive: true, force: true });
});
