/**
 * Browser-only editor, local folder access and ZIP playback regressions.
 *
 * INDEX
 *   serveStatic    serve only the allowed files of a simulated static site
 *   tinyWav        generate a voice clip for a ZIP export
 *   savedLibrary   inspect how a chosen folder was stored
 *   Export tests: local Spine, PNG-only replay, bundled CC0 demo
 *   Storage tests: quota fallback, folder handles, Chromium copy fallback
 *   Demo scene test: open from the empty-stage welcome card
 */
import { test, expect } from "playwright/test";
import { chromium } from "playwright";
import { readFile, mkdir, copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { renderedPixels, importSceneSprites, expectEditedPngWallpaper } from "./helpers.js";

const SITE = "https://example.test/spinal-board/";
const TYPES = { html: "text/html", css: "text/css", js: "text/javascript", json: "application/json", png: "image/png", jpg: "image/jpeg", ogg: "audio/ogg", woff2: "font/woff2", md: "text/markdown" };
const artifact = /^(?:index\.html|wallpaper\.html|style\.css|dist\/(?:editor\/editor|template(?:-static)?\/wallpaper)\.js|vendor\/spine-[\d.]+\/(?:spine-webgl\.global\.js|LICENSE)|assets\/(?:[\w-]+\/)*[\w.-]+)$/;
const HERO40_FILES = ["hero40_00.skel", "hero40_00.atlas", "hero40_cover_00.skel", "hero40_cover_00.atlas", "spineboy.png"];

// Emulate project Pages under a subpath, with no API or access to the fixture library.
async function serveStatic(page, base, root, allow, requests) {
  await page.route(`${base}**`, async (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname.slice(new URL(base).pathname.length)) || "index.html";
    requests.push([route.request().method(), path]);
    if (!allow(path)) return route.fulfill({ status: 404 });
    try {
      const body = await readFile(resolve(root, path));
      await route.fulfill({ body, contentType: TYPES[path.split(".").at(-1)] || "application/octet-stream" });
    } catch {
      await route.fulfill({ status: 404 });
    }
  });
}

function tinyWav() {
  const wave = Buffer.alloc(44 + 8000);
  wave.write("RIFF", 0); wave.writeUInt32LE(wave.length - 8, 4); wave.write("WAVEfmt ", 8);
  wave.writeUInt32LE(16, 16); wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(8000, 24); wave.writeUInt32LE(8000, 28); wave.writeUInt16LE(1, 32);
  wave.writeUInt16LE(8, 34); wave.write("data", 36); wave.writeUInt32LE(8000, 40); wave.fill(128, 44);
  return wave;
}

test("static editor imports a local Spine folder, remembers it and downloads an offline wallpaper", async ({ page, context }, testInfo) => {
  const requests = [];
  const browserErrors = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  // Behave like Firefox/Safari: no File System Access API, so files are copied.
  await page.addInitScript(() => {
    Object.defineProperty(window, "showDirectoryPicker", { value: undefined, configurable: true, writable: true });
  });
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), requests);
  await page.goto(SITE);
  const picker = page.locator("#stage-empty").getByRole("button", { name: "Choose library folder…" });
  await expect(picker).toBeEnabled();

  // A single character folder, with a named cover variant and its shared texture.
  const dir = testInfo.outputPath("hero40");
  await mkdir(dir, { recursive: true });
  for (const file of HERO40_FILES) {
    await copyFile(resolve(".fixtures/library/characters/hero40", file), resolve(dir, file));
  }
  const chooser = page.waitForEvent("filechooser");
  await picker.click();
  await (await chooser).setFiles(dir);
  await expect(page.locator("#stage-empty").getByRole("button", { name: /Add character/ })).toBeVisible();
  await page.locator("#stage-empty").getByRole("button", { name: /Add character/ }).click();
  await page.locator('.picker-cell[data-id="hero40"]').click();
  await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);
  expect(await renderedPixels(page)).toBeGreaterThan(500);
  await expect(page.locator("#variant-select option[value=cover]")).toHaveCount(1);

  await page.reload();
  await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);
  await page.locator("#audio-upload").setInputFiles({ name: "clip.wav", mimeType: "audio/wav", buffer: tinyWav() });
  await expect(page.locator("#status")).toContainText("Audio added");
  const downloading = page.waitForEvent("download");
  await page.locator("#export-btn").click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/\.zip$/);
  const zip = testInfo.outputPath("wallpaper.zip");
  const extracted = testInfo.outputPath("wallpaper");
  await download.saveAs(zip);
  await mkdir(extracted, { recursive: true });
  execFileSync("unzip", ["-q", zip, "-d", extracted]);
  const files = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" });
  expect(files).toContain("assets/hero40_00.skel");
  expect(files).toContain("assets/spineboy.png");
  expect(files).toMatch(/^audio\/.*\.wav$/m);
  expect(files).not.toContain("hero40_cover_00.skel");
  expect(requests.every(([method, path]) => method === "GET" && !path.startsWith("library/"))).toBe(true);
  expect(browserErrors).toEqual([]);

  const wallpaper = await context.newPage();
  const offline = "https://wallpaper.test/";
  const playbackRequests = [];
  await serveStatic(wallpaper, offline, extracted, (path) => !path.includes(".."), playbackRequests);
  await wallpaper.goto(offline);
  await wallpaper.waitForFunction(() => window.__lwpg?.ready === true);
  const drawn = await wallpaper.evaluate(() => {
    const stage = window.__lwpg.stage;
    stage.renderOnce();
    return stage.canvasPixels().drawn;
  });
  expect(drawn).toBeGreaterThan(500);
  expect(playbackRequests.every(([, path]) => !path.startsWith("api/"))).toBe(true);
});

/** In: static editor page, browser context, and per-test ZIP output paths.
 * Out: assertions for PNG-only browser packaging and static playback.
 * Why: a browser ZIP must include all resources to replay edits without the editor or API. */
test("B-021: browser ZIP export of an edited PNG alone draws offline", async ({ page, context }, testInfo) => {
  await page.addInitScript(() => { window.showDirectoryPicker = undefined; });
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
  await page.goto(SITE);
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#stage-empty").getByRole("button", { name: "Choose library folder…" }).click();
  await (await chooser).setFiles(resolve("tests/fixtures/media"));
  const characterId = "sample.png";
  await page.waitForFunction((id) => window.__spineViewer?.CHARACTERS.some((c) => c.id === id), characterId);
  const imageEdits = { v: 1, ops: [{ op: "crop", x: 24, y: 24, w: 24, h: 48 }] };
  await importSceneSprites(page, "B-021 browser PNG replay", [{ characterId, imageEdits }]);
  await page.waitForFunction(() => !!window.__spineViewer.player?.skeleton);
  const closePicker = page.locator("#picker-close");
  if (await closePicker.isVisible()) await closePicker.click();
  const downloading = page.waitForEvent("download");
  await page.locator("#export-btn").click();
  const zip = testInfo.outputPath("png-replay.zip");
  await (await downloading).saveAs(zip);
  const extracted = testInfo.outputPath("png-replay");
  await mkdir(extracted, { recursive: true });
  execFileSync("unzip", ["-q", zip, "-d", extracted]);

  const wallpaper = await context.newPage();
  const offline = "https://wallpaper.test/";
  await wallpaper.route("**/*", (route) => route.abort());
  await serveStatic(wallpaper, offline, extracted, (path) => !path.includes(".."), []);
  await wallpaper.goto(offline);
  await expectEditedPngWallpaper(wallpaper, imageEdits, 0.5);
});

test("static editor can use and export the bundled CC0 demo without a local library", async ({ page, context }, testInfo) => {
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
  await page.goto(SITE);
  await page.getByRole("button", { name: "Browse demo assets" }).click();
  await page.locator("#picker-search").fill("Slasher Skeleton");
  await page.locator('.picker-cell[data-id="bundled/slasher-skeleton"]').click();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton);
  await expect(page.locator("#animation-select option[value=idle]")).toHaveCount(1);
  const downloading = page.waitForEvent("download");
  await page.locator("#picker-close").click();
  await page.locator("#export-btn").click();
  const zip = testInfo.outputPath("demo.zip");
  await (await downloading).saveAs(zip);
  const files = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" });
  expect(files).toContain("bundled/spine/slasher-skeleton/LICENSE-CC0.txt");
  expect(files).toContain("bundled/spine/slasher-skeleton/PROVENANCE.md");
  const extracted = testInfo.outputPath("demo-wallpaper");
  await mkdir(extracted, { recursive: true });
  execFileSync("unzip", ["-q", zip, "-d", extracted]);
  const wallpaper = await context.newPage();
  await serveStatic(wallpaper, "https://wallpaper.test/", extracted, (p) => !p.includes(".."), []);
  await wallpaper.goto("https://wallpaper.test/");
  await wallpaper.waitForFunction(() => window.__lwpg?.ready);
  expect(await wallpaper.evaluate(() => {
    const stage = window.__lwpg.stage;
    stage.renderOnce();
    return stage.canvasPixels().drawn;
  })).toBeGreaterThan(500);
});

/** The saved library record, summarised: does it hold a folder handle or file copies? */
const savedLibrary = (page) => page.evaluate(() => new Promise((resolve, reject) => {
  const open = indexedDB.open("spinal-board-browser-library", 1);
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const get = open.result.transaction("library").objectStore("library").get("selected");
    get.onsuccess = () => {
      const r = get.result;
      open.result.close();
      resolve(r ? { name: r.name, handle: r.handle?.kind ?? null, copies: r.entries?.length ?? 0 } : null);
    };
    get.onerror = () => reject(get.error);
  };
}));

test("static editor opens a folder for this tab when saving exceeds quota", async ({ page }, testInfo) => {
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
  await page.addInitScript(() => {
    window.showDirectoryPicker = undefined;
    navigator.storage.estimate = async () => ({});
    // File chooser Files may be stored as disk references in Chromium, so
    // simulate the IndexedDB abort a browser hits when it can't store a copy.
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const request = put.apply(this, args);
      const tx = this.transaction;
      if (tx.db.name === "spinal-board-browser-library") {
        request.addEventListener("success", () => {
          Object.defineProperty(tx, "error", { value: new DOMException("Quota exceeded", "QuotaExceededError") });
          tx.abort();
        });
      }
      return request;
    };
  });
  await page.goto(SITE);
  const choose = page.locator("#stage-empty").getByRole("button", { name: "Choose library folder…" });
  await expect(choose).toBeVisible();

  const dir = testInfo.outputPath("hero40");
  await mkdir(dir, { recursive: true });
  for (const file of HERO40_FILES) {
    await copyFile(resolve(".fixtures/library/characters/hero40", file), resolve(dir, file));
  }
  const chooser = page.waitForEvent("filechooser");
  await choose.click();
  await (await chooser).setFiles(dir);

  await expect(page.locator("#picker-library-path")).toContainText("hero40 (this tab only)");
  await expect(page.locator("#picker-folder-status")).toContainText("choose it again after reloading");
  expect(await savedLibrary(page)).toBeNull();
  await page.locator('.picker-cell[data-id="hero40"]').click();
  await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);
  expect(await renderedPixels(page)).toBeGreaterThan(500);

  await page.reload();
  await expect(choose).toBeVisible();
  expect(await page.evaluate(() => window.__spineViewer.sprites())).toEqual([]);
});

test("static editor remembers a folder by permission instead of copying it (Chromium)", async ({ browserName }, testInfo) => {
  test.skip(browserName !== "chromium", "File System Access API is Chromium-only");
  // A normal on-disk profile: the bundled Chromium 153 crashes reading folder
  // handles back in incognito-style contexts (https://issues.chromium.org/issues/562119515).
  const context = await chromium.launchPersistentContext(testInfo.outputPath("profile"), { viewport: { width: 1280, height: 800 } });
  try {
    const page = context.pages()[0] ?? await context.newPage();
    const browserErrors = [];
    page.on("pageerror", (error) => browserErrors.push(error.message));
    await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
    await page.addInitScript(() => {
      // Report a fixed Chromium so the app doesn't apply its 153 copy fallback.
      Object.defineProperty(navigator, "userAgentData", { value: { brands: [{ brand: "Chromium", version: "999" }] }, configurable: true });
      // The system folder dialog can't be automated; hand back a real directory
      // handle from the browser's private file system instead.
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("hero40");
      // Persistent profiles skip the config's storageState: keep the
      // first-visit "No AI-generated assets" dialog out of the way.
      try { localStorage.setItem("spinalBoard.disclaimerSeen", "1"); } catch {}
    });
    await page.goto(SITE);

    // Put a character folder into that private file system.
    const files = await Promise.all(HERO40_FILES.map(async (name) => [name, (await readFile(resolve(".fixtures/library/characters/hero40", name))).toString("base64")]));
    await page.evaluate(async (list) => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("hero40", { create: true });
      for (const [name, b64] of list) {
        const writable = await (await dir.getFileHandle(name, { create: true })).createWritable();
        await writable.write(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
        await writable.close();
      }
    }, files);

    await page.locator("#stage-empty").getByRole("button", { name: "Choose library folder…" }).click();
    const addButton = page.locator("#stage-empty").getByRole("button", { name: /Add character/ });
    await expect(addButton).toBeVisible();
    // Only the folder handle is stored: no copies of the files.
    expect(await savedLibrary(page)).toEqual({ name: "hero40", handle: "directory", copies: 0 });

    await addButton.click();
    await page.locator('.picker-cell[data-id="hero40"]').click();
    await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);
    expect(await renderedPixels(page)).toBeGreaterThan(500);

    // Next visit, still allowed: the scene comes back straight from the folder.
    await page.reload();
    await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);

    // Next visit, permission expired: one click on "Allow access" reconnects.
    await page.addInitScript(() => {
      const proto = Object.getPrototypeOf(FileSystemDirectoryHandle.prototype);
      proto.queryPermission = async () => (sessionStorage.getItem("granted") ? "granted" : "prompt");
      proto.requestPermission = async () => { sessionStorage.setItem("granted", "1"); return "granted"; };
    });
    await page.reload();
    const allow = page.locator("#stage-empty").getByRole("button", { name: "Allow access to “hero40”" });
    await expect(allow).toBeVisible();
    await expect(page.locator("#picker-library-path")).toHaveText("hero40 (needs permission)");
    await allow.click();
    await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);
    expect(browserErrors).toEqual([]);
  } finally {
    await context.close();
  }
});

test("Chromium 153 copies files instead of remembering the folder (incognito crash guard)", async ({ page }) => {
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgentData", { value: { brands: [{ brand: "Chromium", version: "153" }] }, configurable: true });
    window.__pickerCalled = false;
    window.showDirectoryPicker = async () => { window.__pickerCalled = true; throw new DOMException("no", "AbortError"); };
  });
  await page.goto(SITE);
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#stage-empty").getByRole("button", { name: "Choose library folder…" }).click();
  await chooser;
  expect(await page.evaluate(() => window.__pickerCalled)).toBe(false);
});

test("the static site ships the demo scene and opens it from the welcome card", async ({ page }) => {
  const browserErrors = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
  await page.goto(SITE);
  await expect.poll(() => page.evaluate(() => window.__spineViewer?.scenes.list().map((s) => s.name) ?? []))
    .toContain("Demo");
  // Seeding never replaces the visitor's current (empty) scene.
  expect(await page.evaluate(() => window.__spineViewer.sprites())).toEqual([]);
  await page.locator("#stage-empty").getByRole("button", { name: "Open demo scene" }).click();
  await page.waitForFunction(() => window.__spineViewer.scenes.current() === "example-demo");
  await page.waitForFunction(() => !!window.__spineViewer?.player?.skeleton);
  expect((await page.evaluate(() => window.__spineViewer.sprites())).map((s) => s.characterId)).toEqual(["bundled/slasher-skeleton"]);
  expect(await renderedPixels(page)).toBeGreaterThan(500);
  await expect(page.locator("#background-select")).toHaveValue("anime:bg-street.jpg");
  expect(browserErrors).toEqual([]);
});
