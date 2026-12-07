import { test, expect } from "playwright/test";
import { readFile, mkdir, copyFile } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { renderedPixels } from "./helpers.js";

const SITE = "https://example.test/spinal-board/";
const TYPES = { html: "text/html", css: "text/css", js: "text/javascript", json: "application/json", png: "image/png" };
const artifact = /^(?:index\.html|wallpaper\.html|style\.css|dist\/(?:editor\/editor|template(?:-static)?\/wallpaper)\.js|vendor\/spine-[\d.]+\/(?:spine-webgl\.global\.js|LICENSE))$/;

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
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), requests);
  await page.goto(SITE);
  const picker = page.locator("#stage-empty").getByRole("button", { name: "Choose library folder…" });
  await expect(picker).toBeEnabled();

  // A single character folder, with a named cover variant and its shared texture.
  const dir = testInfo.outputPath("hero40");
  await mkdir(dir, { recursive: true });
  for (const file of ["hero40_00.skel", "hero40_00.atlas", "hero40_cover_00.skel", "hero40_cover_00.atlas", "spineboy.png"]) {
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
