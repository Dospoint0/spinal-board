/**
 * asset-workspace.spec.js: editing a Spine asset in the embedded viewer.
 *
 * INDEX
 *   openHero       open the fixture with a known animation list
 *   dragSplitter   move a divider through the pointer capture path
 *   Tests          animation groups, search and collections, workspace layout, contextual tools
 */
import { test, expect } from "playwright/test";
import { animationRows } from "../../src/viewer/animation-groups.js";
import { ASSET_VIEW, bootEditor, importSceneSprites } from "./helpers.js";

/** In: editor page. Out: active Asset view with the normal hero40 variant.
 * Why: search tests need stable animation IDs across fixture libraries.
 * Side effects: imports a scene and enters the Asset view. */
async function openHero(page) {
  await page.setViewportSize({ width: 1600, height: 900 });
  await bootEditor(page);
  await importSceneSprites(page, "Animation browser", [{ characterId: "hero40", variant: "normal" }]);
  await page.locator("#layers-list .element-edit").first().click();
  const view = page.locator(ASSET_VIEW);
  await expect(view.locator('[data-viewer-animation-option="jump"]')).toBeVisible();
  return view;
}

/** In: page, divider and horizontal movement in CSS pixels. Out: completed drag.
 * Why: resizing should continue when the pointer leaves the divider.
 * Side effects: changes the panel width. */
async function dragSplitter(page, handle, dx) {
  const box = await handle.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 4 });
  await page.mouse.up();
}

test("numbered families sort naturally and folded groups count every matching ID", () => {
  const folder = "poses/" + "long-animation-path-".repeat(15);
  const names = [folder + "/run_10", folder + "/run_2", "other/run_2"];
  const state = { mode: "families", sort: true, aliases: new Map(), collections: new Map() };
  const result = animationRows(names, state, "rn poses", new Set());
  expect(result.count).toBe(2);
  expect(result.rows.filter(row => row.name).map(row => row.name)).toEqual([names[1], names[0]]);
  const family = result.rows.find(row => row.label === "run");
  expect(family.count).toBe(2);
  const folded = animationRows(names, state, "rn poses", new Set([family.id]));
  expect(folded.count).toBe(2);
  expect(folded.rows.at(-1).id).toBe(family.id);
  expect(folded.rows.some(row => row.name)).toBe(false);
});

test("keyboard search, aliases and collections keep the original playback ID", async ({ page }) => {
  const view = await openHero(page);
  const controls = view.locator("[data-viewer-animation-controls]");
  const search = controls.locator("[data-viewer-animation-search]");
  const options = view.locator("[data-viewer-animation-option]");
  const jump = view.locator('[data-viewer-animation-option="jump"]');
  const total = await options.count();
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await search.fill("zzzz-no-such-animation");
  await expect(options).toHaveCount(0);
  await expect(view.locator("[data-viewer-animation-empty]")).toBeVisible();
  await search.fill("jmp");
  await expect(jump.locator("mark").first()).toBeVisible();
  await search.press("Enter");
  await expect(jump).toBeFocused();
  await expect(jump).toHaveAttribute("aria-selected", "true");
  await controls.locator("summary").click();
  await controls.getByLabel("Alias", { exact: true }).fill("Rocket leap");
  await controls.getByRole("button", { name: "Save alias" }).click();
  await controls.getByLabel("Collection name").fill("Shortlist");
  await controls.getByRole("button", { name: "Add", exact: true }).click();
  await controls.getByLabel("All collections").selectOption("Shortlist");
  await search.fill("leap rocket");
  await expect(jump).toContainText("Rocket leap");
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await expect(options).toHaveCount(1);
  await expect(jump).toHaveAttribute("aria-selected", "true");
  await controls.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(options).toHaveCount(total);
  await controls.getByLabel("Recent searches").selectOption("jmp");
  await expect(search).toHaveValue("jmp");
  await controls.getByLabel("Group animations").selectOption("flat");
  await expect(controls.getByRole("button", { name: "Collapse all" })).toBeDisabled();
});

test("panel resize, maximize, focus and reset preserve independent collapse state", async ({ page }) => {
  const view = await openHero(page);
  const side = view.locator("[data-viewer-side]");
  const splitter = view.locator("#asset-resize-left");
  const initial = (await side.boundingBox()).width;
  await dragSplitter(page, splitter, 60);
  const resized = (await side.boundingBox()).width;
  expect(resized).toBeGreaterThan(initial);
  await side.hover();
  await page.keyboard.press("Backquote");
  await expect(view).toHaveAttribute("data-asset-max", "left");
  await page.keyboard.press("Backquote");
  await view.locator("#asset-toggle-right").click();
  await view.locator("#asset-focus").click();
  await expect(side).toBeHidden();
  await view.locator("#asset-focus").click();
  await expect(view.locator("#asset-panel")).toBeHidden();
  await expect(side).toBeVisible();
  expect((await side.boundingBox()).width).toBeCloseTo(resized, 0);
  await view.locator("#asset-toggle-right").click();
  await splitter.dblclick();
  await expect.poll(async () => (await side.boundingBox()).width).toBeCloseTo(initial, 0);
});

test("drawing settings follow the active pointer tool", async ({ page }) => {
  const view = await openHero(page);
  const field = view.locator("[data-viewer-tool-field]");
  const settings = field.locator("[data-viewer-hitbox-draw-settings]");
  const expand = field.locator("[data-viewer-tool-expand]");
  await expand.click();
  await expect(expand).toHaveAttribute("aria-pressed", "true");
  await expect(settings).toBeHidden();
  const canvas = view.locator("[data-viewer-stage] canvas");
  const before = await canvas.boundingBox();
  await field.locator('[data-viewer-pointer-tool="hitboxes"]').click();
  expect(await canvas.boundingBox()).toEqual(before);
  await expect(settings).toBeVisible();
  await settings.locator('[data-viewer-hitbox-control="kind"]').selectOption("stroke");
  await expect(settings.locator('[data-viewer-hitbox-control="width"]')).toBeEnabled();
  await field.locator('[data-viewer-pointer-tool="pan"]').click();
  await expect(settings).toBeHidden();
});

test("personal names survive reload while filters follow the open asset", async ({ page }) => {
  const view = await openHero(page);
  const jump = view.locator('[data-viewer-animation-option="jump"]');
  const search = view.locator("[data-viewer-animation-search]");
  const parts = view.locator("[data-viewer-spine-parts-filter]");
  const controls = view.locator("[data-viewer-animation-controls]");
  await jump.click();
  await controls.locator("summary").click();
  await controls.getByLabel("Alias", { exact: true }).fill("Leap");
  await controls.getByRole("button", { name: "Save alias" }).click();
  await controls.getByLabel("Collection name").fill("Movements");
  await controls.getByRole("button", { name: "Add", exact: true }).click();
  await search.fill("leap");
  await parts.fill("portal");
  await page.locator("#view-scene").click();
  await page.locator("#view-asset").click();
  await expect(search).toHaveValue("leap");
  await expect(parts).toHaveValue("portal");
  await expect(jump).toContainText("Leap");
  await search.fill("unknown-motion");
  await view.getByRole("button", { name: "Clear filters" }).click();
  await expect(search).toHaveValue("");

  await page.reload();
  await page.locator("#layers-list .element-edit").first().click();
  await expect(jump).toContainText("Leap");
  await controls.getByLabel("All collections").selectOption("Movements");
  await expect(view.locator("[data-viewer-animation-option]")).toHaveCount(1);
  await jump.click();
  await expect(view.locator("#asset-breadcrumb")).toContainText("jump");
  await expect(view.locator("#asset-breadcrumb")).not.toContainText("Leap");
});
