/**
 * Library folder handling: the scanner accepts whatever folder level people
 * pick (a pack of character folders, a single character, loose files, Unity
 * .skel.bytes/.atlas.txt rips), the editor previews a folder before switching
 * and explains an empty result, and the local server refuses requests that
 * did not come from the editor.
 */
import { test, expect } from "playwright/test";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scanContentRoot } from "../../scripts/scan-assets.mjs";
import { FIXTURE_LIBRARY } from "../../scripts/fetch-fixtures.mjs";
import { evalIn, waitTruthy } from "./helpers.js";

const ROOT = process.cwd();
const TMP = join(ROOT, ".fixtures", "tmp-library");
const CACHE = join(ROOT, ".fixtures", "cache");

/** A spine skeleton from the download cache, placed as `<dir>/<stem>.<ext>`. */
function spine(dir, stem, { skelExt = "skel", atlasExt = "atlas", branch = "4.1" } = {}) {
  mkdirSync(dir, { recursive: true });
  copyFileSync(join(CACHE, branch, "spineboy-pro.skel"), join(dir, `${stem}.${skelExt}`));
  copyFileSync(join(CACHE, branch, "spineboy.atlas"), join(dir, `${stem}.${atlasExt}`));
  copyFileSync(join(CACHE, branch, "spineboy.png"), join(dir, "spineboy.png"));
}

const summary = (dir) =>
  scanContentRoot(dir).characters.map((c) => ({
    id: c.id,
    tab: c.tab,
    subtab: c.subtab,
    variants: c.variants ? Object.keys(c.variants) : undefined,
  }));

test.beforeEach(() => rmSync(TMP, { recursive: true, force: true }));
test.afterAll(() => rmSync(TMP, { recursive: true, force: true }));

test("scanner: a pack of character folders is one tab of characters", () => {
  const pack = join(TMP, "BD2 Spines");
  spine(join(pack, "char000101"), "char000101");
  spine(join(pack, "char000102"), "char000102");
  expect(summary(pack)).toEqual([
    { id: "char000101", tab: "BD2 Spines", subtab: null, variants: ["normal"] },
    { id: "char000102", tab: "BD2 Spines", subtab: null, variants: ["normal"] },
  ]);
});

test("scanner: a single character folder and loose skeletons at the root work", () => {
  const one = join(TMP, "char000101");
  spine(one, "char000101");
  expect(summary(one)).toEqual([{ id: "char000101", tab: "char000101", subtab: null, variants: ["normal"] }]);

  const flat = join(TMP, "flat");
  spine(flat, "alpha");
  spine(flat, "beta");
  expect(summary(flat).map((c) => c.id)).toEqual(["alpha", "beta"]);
  expect(summary(flat).every((c) => c.tab === "flat")).toBe(true);
});

test("scanner: Unity-style .skel.bytes + .atlas.txt are recognised", () => {
  const dir = join(TMP, "rip");
  spine(join(dir, "char000201"), "char000201", { skelExt: "skel.bytes", atlasExt: "atlas.txt" });
  const [c] = scanContentRoot(dir).characters;
  expect(c.id).toBe("char000201");
  expect(c.variants.normal).toEqual({
    skel: "char000201/char000201.skel.bytes",
    atlas: "char000201/char000201.atlas.txt",
  });
});

test("scanner: companion files do not change picker items or variants", () => {
  const dir = join(TMP, "with-companions");
  const hero = join(dir, "hero");
  spine(hero, "hero");
  spine(join(hero, "aim"), "hero_aim", { skelExt: "skel.bytes", atlasExt: "atlas.txt" });
  const mage = join(dir, "mage");
  mkdirSync(mage, { recursive: true });
  writeFileSync(join(mage, "mage.json"), '{"skeleton":{"spine":"4.1.00"}}');
  writeFileSync(join(mage, "mage.atlas"), "mage.png\n");
  const before = summary(dir);
  expect(before).toEqual([
    { id: "hero", tab: "with-companions", subtab: null, variants: ["normal", "aim"] },
    { id: "mage", tab: "with-companions", subtab: null, variants: ["normal"] },
  ]);

  // The payload is deliberately arbitrary: this only pins scanner compatibility.
  writeFileSync(join(hero, "hero.spinal.json"), "{}");
  writeFileSync(join(hero, "aim", "hero_aim.spinal.json"), "{}");
  writeFileSync(join(dir, "mage", "mage.spinal.json"), "malformed");
  // Orphans: a companion without a skeleton, and one whose name mimics a JSON
  // skeleton with an atlas, must not become items either.
  writeFileSync(join(dir, "orphan.spinal.json"), '{"spinal":1}');
  writeFileSync(join(mage, "extra.spinal.json"), '{"skeleton":{"spine":"4.1.00"}}');
  writeFileSync(join(mage, "extra.spinal.atlas"), "mage.png\n");
  expect(summary(dir)).toEqual(before);
  expect(scanContentRoot(dir).warnings).toEqual([]);

  // Each skeleton variant knows its own companion (B-030); variants without one have no field.
  const byId = Object.fromEntries(scanContentRoot(dir).characters.map((c) => [c.id, c.variants]));
  expect(byId.hero.normal).toEqual({ skel: "hero/hero.skel", atlas: "hero/hero.atlas", companion: "hero/hero.spinal.json" });
  expect(byId.hero.aim).toEqual({
    skel: "hero/aim/hero_aim.skel.bytes",
    atlas: "hero/aim/hero_aim.atlas.txt",
    companion: "hero/aim/hero_aim.spinal.json",
  });
  expect(byId.mage.normal).toEqual({ skel: "mage/mage.json", atlas: "mage/mage.atlas", companion: "mage/mage.spinal.json" });
  rmSync(join(hero, "hero.spinal.json"));
  expect(scanContentRoot(dir).characters.find((c) => c.id === "hero").variants.normal).not.toHaveProperty("companion");
});

test("scanner: the fixture library keeps tab-relative ids and variant names", () => {
  const byId = Object.fromEntries(summary(FIXTURE_LIBRARY).map((c) => [c.id, c]));
  expect(byId.hero40).toMatchObject({ tab: "characters", variants: ["normal", "aim", "cover"] });
  expect(byId.char000101).toMatchObject({ tab: "packs", subtab: null });
  expect(byId["samples/sample.png"]).toMatchObject({ tab: "custom_assets", subtab: "samples" });
  expect(byId["Haru/Haru"]).toMatchObject({ tab: "live2d" });
});

test("scanner: a missing atlas is reported, not silently dropped", () => {
  const dir = join(TMP, "broken");
  mkdirSync(join(dir, "x"), { recursive: true });
  writeFileSync(join(dir, "x", "x.skel"), "not really");
  const { characters, warnings } = scanContentRoot(dir);
  expect(characters).toEqual([]);
  expect(warnings.join("\n")).toContain("atlas missing for x.skel");
});

test("library: preview explains an empty folder and switching loads a pack", async ({ page, request }) => {
  const pack = join(TMP, "BD2 Spines");
  spine(join(pack, "char000101"), "char000101");
  const empty = join(TMP, "nothing here");
  mkdirSync(join(empty, "sub"), { recursive: true });
  writeFileSync(join(empty, "sub", "readme.txt"), "hi");

  const preview = await (await request.get(`/api/content/preview?dir=${encodeURIComponent(pack)}`)).json();
  expect(preview).toMatchObject({ ok: true, items: 1, tabs: ["BD2 Spines"] });

  try {
    page.on("dialog", (d) => d.accept());
    await page.goto("/");
    await page.waitForFunction(() => !!window.__spineViewer);
    await page.click("#add-char-btn");
    // Browser build: "Choose folder…" opens the path entry.
    await page.click("#picker-folder-btn");
    await expect(page.locator("#picker-folder-row")).toBeVisible();

    await page.fill("#picker-folder-input", empty);
    await page.click("#picker-folder-apply");
    await expect(page.locator("#picker-folder-status")).toContainText("Nothing usable found");
    await expect(page.locator("#picker-folder-status")).toHaveClass(/error/);

    const boot = await evalIn(page, `window.__spineViewer.bootId`);
    await page.fill("#picker-folder-input", `"${pack}"`); // Explorer's "Copy as path" quotes
    await page.click("#picker-folder-apply");
    await waitTruthy(
      page,
      `window.__spineViewer && window.__spineViewer.bootId !== ${JSON.stringify(boot)} && window.__spineViewer.CHARACTERS.length === 1`
    );
    await expect(page.locator("#status")).toContainText("Library loaded: 1 item");
    await page.click("#add-char-btn");
    await expect(page.locator("#picker-library-path")).toContainText("BD2 Spines");
    await expect(page.locator('.picker-cell[data-id="char000101"]')).toBeVisible();
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});

test("library: an empty library shows guidance on the stage and in the picker", async ({ page, request }) => {
  const empty = join(TMP, "empty");
  mkdirSync(empty, { recursive: true });
  await request.post("/api/content", { data: { dir: empty } });
  try {
    await page.goto("/");
    await page.waitForFunction(() => !!window.__spineViewer);
    await expect(page.locator("#stage-empty")).toContainText("Choose library folder");
    await page.click("#stage-empty button.primary");
    await expect(page.locator("#picker .library-empty")).toContainText("No characters found");
    await expect(page.locator("#picker-folder-row")).toBeVisible();
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});

test("server: foreign hosts and cross-site writes are refused", async ({ request, baseURL }) => {
  const evilHost = await request.get("/api/content", { headers: { Host: "attacker.example" } });
  expect(evilHost.status()).toBe(403);
  const crossSite = await request.post("/api/content", {
    headers: { Origin: "https://attacker.example" },
    data: { dir: "/" },
  });
  expect(crossSite.status()).toBe(403);
  const sameSite = await request.get("/api/content", { headers: { Origin: baseURL } });
  expect(sameSite.ok()).toBe(true);
});
