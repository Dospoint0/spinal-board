import { test, expect } from "playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { scanContentRoot } from "../../scripts/scan-assets.mjs";
import { PreviewQueue } from "../../src/editor/picker/preview-queue.js";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8AARIQYGRhA3X8ABQACHqv7TQAAAABJRU5ErkJggg==",
  "base64"
);

function fixtureFile(root, file, content = png) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

async function openPicker(page) {
  await page.waitForFunction(() => !!window.__spineViewer);
  await page.click("#add-char-btn");
  await expect(page.locator("#picker")).toBeVisible();
}

async function serveTestGallery(page, characters) {
  const requested = [];
  await page.route("**/api/manifest", (route) => route.fulfill({ json: { characters } }));
  await page.route("**/picker-test/**", (route) => {
    requested.push(route.request().url());
    return route.fulfill({ contentType: "image/png", body: png });
  });
  await page.goto("/");
  return requested;
}

const card = (page, id) => page.locator(`.picker-cell[data-id=${JSON.stringify(id)}]`);
const childFolder = (page, name) => page.locator(`#picker-subtabs [data-subtab=${JSON.stringify(name)}]`);

test("picker loads thumbnails after the first viewport and past the old 60-item cap", async ({ page, request }) => {
  // A far media card and a far Spine card must both render on scroll. Reuse a
  // real fixture for Spine and give each media card its own observable URL.
  const manifest = await (await request.get("/api/manifest")).json();
  const spine = manifest.characters.find((c) => c.id === "hero40");
  expect(spine).toBeDefined();
  const characters = Array.from({ length: 96 }, (_, i) => ({
    id: `card-${i}`, name: `Card ${i}`, tab: "gallery", kind: "image", url: `picker-test/card-${i}.png`,
  }));
  characters.push({ ...spine, id: "far-spine", name: "Far Spine", tab: "gallery", subtab: null });
  const requested = await serveTestGallery(page, characters);
  await openPicker(page);

  const expectDecoded = async (id) => {
    const thumb = card(page, id).locator("img");
    await expect(thumb).toHaveJSProperty("complete", true);
    await expect.poll(() => thumb.evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  };
  await expectDecoded("card-0");
  await expect(card(page, "card-95").locator("img")).toHaveCount(0);
  await expect(card(page, "far-spine").locator("img")).toHaveCount(0);
  expect(requested.some((url) => url.endsWith("/card-95.png"))).toBe(false);

  const scroller = page.locator("#picker-grids");
  await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expectDecoded("card-95");
  await expectDecoded("far-spine");

  await scroller.evaluate((el) => { el.scrollTop = 0; });
  await expectDecoded("card-0");
  expect(requested.filter((url) => url.endsWith("/card-0.png"))).toHaveLength(1);
});

test("thumbnail size adjusts cards and survives reload", async ({ page }) => {
  await serveTestGallery(page, [{ id: "one", name: "One", kind: "image", url: "picker-test/one.png" }]);
  await openPicker(page);
  const zoom = page.getByRole("slider", { name: "Thumbnail size" });
  await expect(zoom).toHaveValue("120");
  await expect(card(page, "one")).toHaveCSS("width", "120px");
  await zoom.focus();
  await zoom.press("End");
  await expect(zoom).toHaveValue("208");
  await expect(card(page, "one")).toHaveCSS("width", "208px");
  await page.reload();
  await openPicker(page);
  await expect(zoom).toHaveValue("208");
  await expect(card(page, "one")).toHaveCSS("width", "208px");
});

test("nested folders preserve direct assets, sibling names and global search", async ({ page }, testInfo) => {
  const root = testInfo.outputPath("library");
  const violet = "animals/night_sky/shared/finish/violet.png";
  const amber = "animals/daylight/shared/amber.png";
  const folderCard = "animals/night_sky/branch.png";
  fixtureFile(root, `alpha/${violet}`);
  fixtureFile(root, `alpha/${amber}`);
  fixtureFile(root, `alpha/${folderCard}`);
  fixtureFile(root, "alpha/root.png");
  fixtureFile(root, "beta/aurora.png");
  // Single-asset subdirectories are cards, and variant subdirectories are not
  // part of the navigation path. Existing tab-relative IDs remain unchanged.
  fixtureFile(root, "alpha/animals/night_sky/shared/Wolf/Wolf.skel", "skeleton");
  fixtureFile(root, "alpha/animals/night_sky/shared/Wolf/Wolf.atlas", "atlas");
  fixtureFile(root, "alpha/animals/night_sky/shared/Wolf/aim/Wolf_aim.skel", "skeleton");
  fixtureFile(root, "alpha/animals/night_sky/shared/Wolf/aim/Wolf_aim.atlas", "atlas");
  const { characters } = scanContentRoot(root);
  expect(characters.find((c) => c.id === "animals/night_sky/shared/Wolf")).toMatchObject({
    tab: "alpha", subtab: "animals", folderPath: ["animals", "night_sky", "shared"],
    variants: { normal: expect.any(Object), aim: expect.any(Object) },
  });
  expect(characters.find((c) => c.id === violet)).toMatchObject({
    tab: "alpha", subtab: "animals", folderPath: ["animals", "night_sky", "shared", "finish"],
  });
  await serveTestGallery(page, characters.map((c) => c.kind === "image" ? {
    ...c, name: c.id === "aurora.png" ? "Morning Glow" : c.name, url: `picker-test/${c.url}`,
  } : c));
  await openPicker(page);
  // A folder lists everything nested below it; subfolders narrow the view.
  for (const id of ["root.png", violet, amber, folderCard]) await expect(card(page, id)).toBeVisible();
  await expect(card(page, "aurora.png")).toBeHidden();
  await childFolder(page, "animals").click();
  await expect(card(page, "root.png")).toBeHidden();
  for (const id of [violet, amber, folderCard]) await expect(card(page, id)).toBeVisible();
  await childFolder(page, "night_sky").click();
  await expect(card(page, folderCard)).toBeVisible();
  await expect(card(page, violet)).toBeVisible();
  await expect(card(page, amber)).toBeHidden();
  await childFolder(page, "shared").click();
  await expect(childFolder(page, "Wolf")).toHaveCount(0);
  await expect(card(page, folderCard)).toBeHidden();
  await childFolder(page, "finish").click();
  await expect(card(page, violet)).toBeVisible();
  await expect(card(page, amber)).toBeHidden();
  await expect(page.locator("#picker-breadcrumbs [aria-current=location]")).toHaveText("Finish");
  // A leaf keeps its sibling filters, with "All" returning to the parent.
  await expect(childFolder(page, "finish")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#picker-subtabs [data-all]")).toHaveAttribute("aria-pressed", "false");

  const search = page.getByRole("searchbox", { name: "Search the library" });
  await search.fill("MORNING glow");
  await expect(page.locator("#picker-status")).toHaveText("1 result across the library");
  await expect(card(page, "aurora.png").locator(".picker-location")).toHaveText("Beta");
  await expect(card(page, violet)).toBeHidden();
  await search.fill("night sky violet");
  await expect(card(page, violet).locator(".picker-location")).toHaveText("Alpha / Animals / Night Sky / Shared / Finish");
  await search.fill("no matching assets");
  await expect(page.locator("#picker-empty")).toHaveText("No assets match your search.");
  await search.clear();
  await expect(page.locator("#picker-breadcrumbs [aria-current=location]")).toHaveText("Finish");
  await expect(card(page, violet)).toBeVisible();

  await page.locator("#picker-breadcrumbs button").filter({ hasText: "Animals" }).click();
  for (const name of ["daylight", "shared"]) await childFolder(page, name).click();
  await expect(card(page, amber)).toBeVisible();
  await expect(card(page, violet)).toBeHidden();
});

test("preview queue drops obsolete waiting jobs and keeps the active render", async () => {
  let release;
  const blocked = new Promise((resolve) => { release = resolve; });
  const rendered = [];
  const queue = new PreviewQueue();
  queue._renderOne = async (id) => {
    rendered.push(id);
    if (id === "active") await blocked;
    return id;
  };
  queue.setTargets(["active", "offscreen", "another stale row"]);
  queue.setTargets(["visible", "active", "nearby", "visible"]);
  expect(queue.pendingCount).toBe(3);
  release();
  await expect.poll(() => queue.pendingCount).toBe(0);
  expect(rendered).toEqual(["active", "visible", "nearby"]);
  queue.setTargets(["visible", "active"]);
  expect(queue.pendingCount).toBe(0);
});
