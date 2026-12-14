/**
 * Export round-trip (V1): the editor exports the current scene via
 * /api/export; the resulting package is checked on disk — ONE combined folder
 * for Wallpaper Engine (project.json) and Octos (octos.json) plus a ready
 * .zip — and then LOADED and rendered as a fully static wallpaper (no editor,
 * no API, no localStorage). Lively metadata is intentionally NOT shipped
 * (Lively writes its own LivelyInfo.json when a wallpaper folder is added), so
 * the package must NOT contain LivelyInfo.json.
 *
 * INDEX
 *   newestExport   find the latest combined export folder
 *   Combined export: check package metadata, assets, ZIP, and static playback
 *   PNG-only export: check original bytes and edited offline playback
 */
import { test, expect } from "playwright/test";
import { existsSync, readdirSync, statSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { bootEditor, evalIn, waitTruthy, importSceneSprites, expectEditedPngWallpaper } from "./helpers.js";

// The test server exports here (playwright.config.mjs sets LWPG_EXPORTS).
const EXPORTS = join(process.cwd(), ".fixtures", "exports");

function newestExport() {
  if (!existsSync(EXPORTS)) return null;
  return readdirSync(EXPORTS)
    .filter((n) => existsSync(join(EXPORTS, n, "index.html")))
    .sort((a, b) => statSync(join(EXPORTS, b)).mtimeMs - statSync(join(EXPORTS, a)).mtimeMs)[0];
}

test("exports one combined folder (WE + Octos) + .zip that plays back statically", async ({ page }) => {
  await bootEditor(page);
  // Deterministic scene: default spine sprite + an image sprite + colour bg.
  await evalIn(page, `window.__spineViewer.addSprite("samples/sample.png"); true`);
  await waitTruthy(page, `window.__spineViewer.sprites().length >= 2`);
  await evalIn(page, `(() => {
    const s = document.getElementById("background-select");
    s.value = "#123456";
    s.dispatchEvent(new Event("change"));
    return true;
  })()`);
  await page.waitForTimeout(200);

  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  await page.click("#export-btn");
  await expect
    .poll(() => evalIn(page, `document.getElementById("status").textContent`))
    .toMatch(/Exported|Export failed/);
  const status = await evalIn(page, `document.getElementById("status").textContent`);
  expect(status).toContain("Exported");
  // The status reports the folder plus the Octos .zip.
  expect(status).toMatch(/\.zip/);

  const folder = newestExport();
  expect(folder).toBeTruthy();
  const root = join(EXPORTS, folder);
  const rel = (p) => join(root, p);

  // Combined package structure: ONE canonical entry (index.html) + the WE and
  // Octos metadata + a ready Octos .zip next to the folder.
  for (const f of ["index.html", "wallpaper.js", "style.css", "project.json", "octos.json", "cubism/README.md"]) {
    expect(existsSync(rel(f)), `${f} missing`).toBe(true);
  }
  // No LivelyInfo.json: Lively generates its own when a wallpaper folder is
  // imported, so the export must not ship (or fight over) that file.
  expect(existsSync(rel("LivelyInfo.json")), "LivelyInfo.json should NOT be generated").toBe(false);
  // The old Wallpaper-Engine-only entry name is gone.
  expect(existsSync(rel("wallpaper.html")), "wallpaper.html should be renamed to index.html").toBe(false);

  // The default boot sprite is an assets skeleton — copied into assets/.
  const assetFiles = readdirSync(root).length > 0;
  expect(assetFiles).toBe(true);
  // Image sprite copied; nothing from an unreferenced tab may leak, and only
  // the variant in use travels (not its sibling skeletons).
  const walk = (d, acc = []) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p, acc);
      else acc.push(p);
    }
    return acc;
  };
  const files = walk(root).map((p) => p.slice(root.length + 1).split("\\").join("/"));
  expect(files.some((f) => f.endsWith("sample.png") && f.startsWith("assets/"))).toBe(true);
  expect(files.some((f) => f.includes("packs/") || f.includes("legacy/"))).toBe(false);
  expect(files.some((f) => f.endsWith("hero40_00.skel"))).toBe(true);
  expect(files.some((f) => f.endsWith("spineboy.png"))).toBe(true);
  expect(files.some((f) => f.includes("hero40_cover_00") || f.includes("/aim/"))).toBe(false);

  // project.json declares the web wallpaper entry = index.html.
  const project = JSON.parse(readFileSync(rel("project.json"), "utf8"));
  expect(project.file).toBe("index.html");
  expect(project.type).toBe("web");

  // octos.json: entry index.html.
  const octos = JSON.parse(readFileSync(rel("octos.json"), "utf8"));
  expect(octos.entry).toBe("index.html");
  expect(octos.name).toBe(folder);

  // The ready .zip (Octos installs from it) sits next to the folder.
  const zipPath = join(EXPORTS, `${folder}.zip`);
  expect(existsSync(zipPath), ".zip missing").toBe(true);
  expect(statSync(zipPath).size).toBeGreaterThan(0);

  // Load the exported wallpaper: fully static, renders, no page errors.
  await page.goto(`/.fixtures/exports/${encodeURIComponent(folder)}/index.html`);
  await page.waitForFunction(() => window.__lwpg && window.__lwpg.ready === true, undefined, { timeout: 40000 });
  const drawn = await evalIn(page, `(() => { const st = window.__lwpg.stage; st.renderOnce(); return st.canvasPixels().drawn; })()`);
  expect(drawn).toBeGreaterThan(500);
  const baked = await evalIn(page, `(() => {
    try { return JSON.parse(document.getElementById("lwpg-scene").textContent).state.sprites.length; } catch (e) { return -1; }
  })()`);
  expect(baked).toBeGreaterThanOrEqual(1);
  expect(errors).toEqual([]);

  // Cleanup the exported package + zip (kept only if the test fails).
  rmSync(root, { recursive: true, force: true });
  rmSync(zipPath, { force: true });
});

/** In: editor page and its server export fixture directory.
 * Out: assertions for PNG-only server packaging and static playback.
 * Why: without a Spine sprite, the PNG itself must pull in its playback dependency. */
test("B-021: server export of an edited PNG alone draws offline", async ({ page }) => {
  await bootEditor(page);
  const name = "B-021 server PNG replay";
  const characterId = "samples/sample.png";
  const path = `custom_assets/${characterId}`;
  const source = readFileSync(join(".fixtures/library", path));
  const imageEdits = { v: 1, ops: [
    { op: "crop", x: 24, y: 24, w: 48, h: 24 },
    { op: "resize", w: 20, h: 20, method: "future<test" },
  ] };
  await importSceneSprites(page, name, [{ characterId, imageEdits }]);
  await page.waitForFunction(() => !!window.__spineViewer.player?.skeleton);

  const exporting = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/export");
  await page.locator("#export-btn").click();
  expect((await exporting).ok()).toBe(true);
  const root = join(EXPORTS, name);
  expect(readFileSync(join(".fixtures/library", path)).equals(source)).toBe(true);
  expect(readFileSync(join(root, "assets", path)).equals(source)).toBe(true);

  const packageUrl = new URL(`/.fixtures/exports/${encodeURIComponent(name)}/`, page.url()).href;
  await page.route("**/*", (route) => route.request().url().startsWith(packageUrl) ? route.continue() : route.abort());
  await page.goto(`${packageUrl}index.html`);
  await expectEditedPngWallpaper(page, imageEdits, 2);
  expect(readFileSync(join(root, "index.html"), "utf8")).toContain('"method":"future\\u003ctest"');

  rmSync(root, { recursive: true, force: true });
  rmSync(join(EXPORTS, `${name}.zip`), { force: true });
});
