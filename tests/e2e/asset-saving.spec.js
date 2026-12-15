/**
 * B-022 browser save fallback: File System Access folder writes with private
 * backups and undo, plus the ZIP fallback when folder writing is unavailable.
 *
 * INDEX
 *   writeOpfsFiles    seed an OPFS directory from fixture bytes
 *   readOpfsText      read one OPFS file as text (null when missing)
 */
import { test, expect } from "playwright/test";
import { chromium } from "playwright";
import { readFile, copyFile, mkdir, mkdtemp, writeFile, symlink, cp } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serveStatic } from "./helpers.js";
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
  const dialog = page.locator("#asset-configurer-dialog");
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
  const dialog = page.locator("#asset-configurer-dialog");
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  await dialog.locator("[data-viewer-spine-part]").first().uncheck();
  // B-065: an authored action-level loop is written to the file.
  await dialog.locator("[data-viewer-action-add]").click();
  await dialog.locator("[data-viewer-action-loop]").check();
  await dialog.locator("[data-viewer-save-mode]").selectOption("separate");
  await dialog.locator("[data-viewer-save-destination]").click();
  await dialog.locator("[data-viewer-save-btn]").click();
  await expect(dialog.locator("[data-viewer-save-status]")).toHaveText("Saved");
  const savedCompanion = JSON.parse(await readOpfsText(page, "saved", "hero40_00.spinal.json"));
  expect(savedCompanion).toMatchObject({ spinal: 2, defaultAction: { loop: true, steps: [{ type: "animation" }] } });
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
  const dialog = page.locator("#asset-configurer-dialog");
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
