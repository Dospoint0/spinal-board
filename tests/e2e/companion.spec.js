/**
 * Companion fixtures: a playable skeleton with a usable companion and one with
 * broken JSON. Both editor library modes load the skeletons, and both packagers
 * preserve the usable file but report and omit the broken one (B-030/B-041).
 *
 * INDEX
 *   writeCompanionLibrary   build the temporary two-character fixture library
 *   modelsByCharacter       editor models keyed by character id
 *   wallpaperModels         loaded models of an exported wallpaper
 *   Status: delayed companion resolves after loaded without changing editor text
 *   Server: editor model + server export
 *   Browser: folder library model + browser ZIP export
 */
import { test, expect } from "playwright/test";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { importSceneSprites, serveStatic } from "./helpers.js";
import { decodeCompanion } from "../../src/runtime/companion-format.js";

const ROOT = process.cwd();
const TMP = join(ROOT, ".fixtures", "tmp-companion");
const EXPORTS = join(ROOT, ".fixtures", "exports");
const CACHE = join(ROOT, ".fixtures", "cache", "4.1");
const SITE = "https://example.test/spinal-board/";
const OFFLINE = "https://wallpaper.test/";

/** Raw companion as an editor would save it, plus one invalid step and an unknown field. */
const RAW = {
  spinal: 1,
  future: { ignored: true },
  parts: { hidden: ["gun"] },
  defaultAction: { steps: [{ type: "animation", name: "jump" }], endIdle: "idle" },
  hitboxes: [{
    id: "h1",
    name: "Head",
    bone: "head",
    shape: { type: "polygon", points: [-60, -60, 60, -60, 60, 60, -60, 60] },
    action: { steps: [
      { type: "animation", name: "shoot", repeat: 2, speed: 1.5 },
      { type: "parts", hide: ["gun"] },
      { type: "bubble" },
      { type: "dance" },
    ] },
  }],
};
const EXPECTED = JSON.parse(JSON.stringify(decodeCompanion(RAW).companion));

/** In: library root folder. Out: none.
 * Why: a test-only library built from the cached spineboy sample, like the scanner specs:
 *   `hero` has a valid companion, `broken` a companion that is not JSON. */
function writeCompanionLibrary(dir) {
  for (const stem of ["hero", "broken"]) {
    const folder = join(dir, stem);
    mkdirSync(folder, { recursive: true });
    copyFileSync(join(CACHE, "spineboy-pro.skel"), join(folder, `${stem}.skel`));
    copyFileSync(join(CACHE, "spineboy.atlas"), join(folder, `${stem}.atlas`));
    copyFileSync(join(CACHE, "spineboy.png"), join(folder, "spineboy.png"));
  }
  writeFileSync(join(dir, "hero", "hero.spinal.json"), JSON.stringify(RAW));
  writeFileSync(join(dir, "broken", "broken.spinal.json"), "{ not json");
}

/** In: editor page. Out: { [characterId]: { companion, loaded, frozen } }.
 * Why: models are read through the automation handle, in sprite order. */
const modelsByCharacter = (page) => page.evaluate(() => {
  const v = window.__spineViewer;
  const sprites = v.sprites();
  return Object.fromEntries(v.players.map((m, i) => [sprites[i].characterId, {
    companion: m.companion,
    loaded: !!m.skeleton && m.animationNames.length > 0,
    frozen: !!m.companion && Object.isFrozen(m.companion) && Object.isFrozen(m.companion.hitboxes[0].shape.points),
  }]));
});

/** In: wallpaper page. Out: [{ companion, loaded }] for every drawn model.
 * Why: exported packages expose models only through `__lwpg.stage.drawOrder()`. */
const wallpaperModels = (page) => page.evaluate(() =>
  window.__lwpg.stage.drawOrder().map((m) => ({ companion: m.companion, loaded: !!m.skeleton })));

/** In: page whose models should be hero (valid companion) + broken.
 * Out: resolves when hero's companion is decoded and broken loaded without one. */
async function expectEditorModels(page) {
  await expect.poll(async () => {
    const models = await modelsByCharacter(page);
    return { hero: models.hero?.companion ?? null, heroLoaded: models.hero?.loaded, brokenLoaded: models.broken?.loaded };
  }).toEqual({ hero: EXPECTED, heroLoaded: true, brokenLoaded: true });
  const models = await modelsByCharacter(page);
  expect(models.hero.frozen).toBe(true);
  expect(models.broken.companion).toBeNull();
  // Read-only: assignment does not replace it.
  expect(await page.evaluate(() => {
    const m = window.__spineViewer.players[0];
    try { m.companion = { spinal: 99 }; } catch {}
    return m.companion?.spinal ?? null;
  })).not.toBe(99);
}

/** In: wallpaper page. Out: resolves when both packaged models load and only hero has the companion. */
async function expectWallpaperModels(page) {
  await page.waitForFunction(() => window.__lwpg?.ready === true, undefined, { timeout: 40000 });
  await expect.poll(async () => {
    const models = await wallpaperModels(page);
    return {
      loaded: models.map((m) => m.loaded),
      companions: models.filter((m) => m.companion).map((m) => m.companion),
      without: models.filter((m) => m.companion === null).length,
    };
  }).toEqual({ loaded: [true, true], companions: [EXPECTED], without: 1 });
  const baked = JSON.parse(await page.locator("#lwpg-scene").textContent());
  expect(baked.characters.find(({ id }) => id === "hero").variants.normal.companion).toBe("assets/hero/hero.spinal.json");
  expect(baked.characters.find(({ id }) => id === "broken").variants.normal).not.toHaveProperty("companion");
}

test.beforeAll(() => {
  rmSync(TMP, { recursive: true, force: true });
  writeCompanionLibrary(join(TMP, "companion-lib"));
});
test.afterAll(() => rmSync(TMP, { recursive: true, force: true }));

for (const { characterId, outcome, issues, reason, supersede } of [
  { characterId: "hero", outcome: "loaded", issues: 1 },
  { characterId: "broken", outcome: "rejected", issues: 0, reason: "companionNotJson" },
  { characterId: "hero", supersede: true },
]) {
  const description = supersede ? "a stale companion cannot change a newer load without a companion"
    : `delayed ${characterId} companion enriches loaded without changing the editor text`;
  test(`B-041: ${description}`, async ({ page, request }) => {
    await request.post("/api/content", { data: { dir: join(TMP, "companion-lib") } });
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    try {
      await page.route(`**/library/${characterId}/${characterId}.spinal.json`, async (route) => {
        await pending;
        await route.continue();
      });
      await page.goto("/");
      await page.waitForFunction((id) => window.__spineViewer?.CHARACTERS.some((entry) => entry.id === id), characterId);
      await page.evaluate((id) => {
        const sprite = window.__spineViewer.addSprite(id);
        const statuses = [];
        const notify = sprite.model.onStatus;
        sprite.model.onStatus = (status) => { statuses.push(status); notify(status); };
        window.readCompanionStatus = () => ({ current: sprite.status, statuses, companion: sprite.model.companion });
      }, characterId);
      const read = () => page.evaluate(() => window.readCompanionStatus());
      const status = page.locator("#status");
      await expect(status).toHaveText(/^Loaded .+ — \d+ animation/);
      const text = await status.textContent();
      const first = (await read()).current;
      expect(first).toMatchObject({ code: "loaded", kind: "spine" });
      expect(first).not.toHaveProperty("companion");
      if (supersede) {
        await page.evaluate((id) => {
          const { player, CHARACTERS } = window.__spineViewer;
          const { skel, atlas } = CHARACTERS.find((entry) => entry.id === id).variants.normal;
          return player.load({ skel, atlas });
        }, characterId);
        // This diagnostic happens after the old bytes are decoded, immediately before arrival.
        const settled = page.waitForEvent("console", (msg) => msg.text().includes("[companion] companionIssues"));
        release();
        await settled;
        const result = await read();
        expect(result.current).toEqual(first);
        expect(result.companion).toBeNull();
        expect(result.statuses.filter((value) => value.code === "loaded")).toEqual([first, first]);
        return;
      }
      await page.locator("#asset-configurer-btn").click();
      const configurer = page.locator("#asset-configurer-dialog");
      await expect(configurer.locator("[data-viewer-status]")).toHaveText("loaded");
      const add = configurer.locator("[data-viewer-action-add]");
      await expect(add).toBeDisabled(); // don't seed an empty draft while declared source data is pending
      release();
      const final = { ...first, companion: outcome, companionIssues: issues, ...(reason && { companionReason: reason }) };
      await expect.poll(async () => (await read()).current).toEqual(final);
      expect((await read()).statuses.filter((value) => value.code === "loaded")).toEqual([first, final]);
      await expect(status).toHaveText(text);
      await expect(add).toBeEnabled();
      if (outcome === "loaded") {
        await expect(configurer.locator("[data-viewer-action-animation]")).toHaveValue("jump");
        await expect(configurer.locator('[data-viewer-spine-part="gun"]')).not.toBeChecked();
      }
      await page.locator("#asset-configurer-close").click();
    } finally {
      release();
      await request.post("/api/content", { data: { dir: "" } });
    }
  });
}

test("server: an offline export preserves usable companions and reports omissions", async ({ page, request }) => {
  const lib = join(TMP, "companion-lib");
  const name = "B-030 companion server";
  const warnings = [];
  const errors = [];
  page.on("console", (msg) => msg.type() === "warning" && warnings.push(msg.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await request.post("/api/content", { data: { dir: lib } });
  try {
    await page.goto("/");
    await page.waitForFunction(() => window.__spineViewer?.CHARACTERS.length === 2);
    expect(await page.evaluate(() => window.__spineViewer.CHARACTERS.map((c) => [c.id, c.variants.normal.companion]).sort()))
      .toEqual([["broken", "library/broken/broken.spinal.json"], ["hero", "library/hero/hero.spinal.json"]]);
    await importSceneSprites(page, name, [{ characterId: "hero" }, { characterId: "broken" }]);
    await expectEditorModels(page);
    await expect.poll(() => warnings.some((w) => w.includes("companionNotJson"))).toBe(true);
    expect(warnings.some((w) => w.includes("companionIssues"))).toBe(true); // the dropped "dance" step

    const exporting = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/export");
    await page.locator("#export-btn").click();
    const response = await exporting;
    expect(response.ok()).toBe(true);
    expect((await response.json()).omittedCompanions).toEqual([{ path: "broken/broken.spinal.json", reason: "companionNotJson" }]);
    await expect(page.locator("#status")).toContainText("Omitted companion files: broken/broken.spinal.json");
    const root = join(EXPORTS, name);
    try {
      expect(readFileSync(join(root, "assets", "hero", "hero.spinal.json"), "utf8")).toBe(JSON.stringify(RAW));
      expect(existsSync(join(root, "assets", "broken", "broken.spinal.json"))).toBe(false);
      const files = execFileSync("unzip", ["-Z1", join(EXPORTS, `${name}.zip`)], { encoding: "utf8" }).split("\n");
      expect(files).toContain("assets/hero/hero.spinal.json");
      expect(files).not.toContain("assets/broken/broken.spinal.json");
      const packageUrl = new URL(`/.fixtures/exports/${encodeURIComponent(name)}/`, page.url()).href;
      await page.route("**/*", (route) => (route.request().url().startsWith(packageUrl) ? route.continue() : route.abort()));
      await page.goto(`${packageUrl}index.html`);
      await expectWallpaperModels(page);
      expect(errors).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(join(EXPORTS, `${name}.zip`), { force: true });
    }
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});

test("browser: an offline ZIP preserves usable companions and reports omissions", async ({ page, context }, testInfo) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript(() => { window.showDirectoryPicker = undefined; });
  const allow = (path) => !/^(?:api|library|\.fixtures|tests)\//.test(path) && !path.includes("..");
  await serveStatic(page, SITE, ROOT, allow, []);
  await page.goto(SITE);
  const chooser = page.waitForEvent("filechooser");
  await page.locator("#stage-empty").getByRole("button", { name: "Choose library folder…" }).click();
  await (await chooser).setFiles(join(TMP, "companion-lib"));
  // The static site also lists its bundled demo assets.
  await page.waitForFunction(() => ["hero", "broken"].every((id) => window.__spineViewer?.CHARACTERS.some((c) => c.id === id)));
  expect(await page.evaluate(() => window.__spineViewer.CHARACTERS.filter((c) => c.variants?.normal?.companion).map((c) => c.variants.normal.companion).sort()))
    .toEqual(["library/broken/broken.spinal.json", "library/hero/hero.spinal.json"]);
  await importSceneSprites(page, "B-030 companion browser", [{ characterId: "hero" }, { characterId: "broken" }]);
  await expectEditorModels(page);

  const closePicker = page.locator("#picker-close");
  if (await closePicker.isVisible()) await closePicker.click();
  const downloading = page.waitForEvent("download");
  await page.locator("#export-btn").click();
  const zip = testInfo.outputPath("companion.zip");
  await (await downloading).saveAs(zip);
  await expect(page.locator("#status")).toContainText("Omitted companion files: broken/broken.spinal.json");
  const files = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n");
  expect(files).toContain("assets/hero/hero.spinal.json");
  expect(files).not.toContain("assets/broken/broken.spinal.json");
  expect(execFileSync("unzip", ["-p", zip, "assets/hero/hero.spinal.json"], { encoding: "utf8" })).toBe(JSON.stringify(RAW));
  const extracted = testInfo.outputPath("companion");
  await mkdir(extracted, { recursive: true });
  execFileSync("unzip", ["-q", zip, "-d", extracted]);

  const wallpaper = await context.newPage();
  await wallpaper.route("**/*", (route) => route.abort());
  await serveStatic(wallpaper, OFFLINE, extracted, (path) => !path.includes(".."), []);
  await wallpaper.goto(OFFLINE);
  await expectWallpaperModels(wallpaper);
  expect(errors).toEqual([]);
});
