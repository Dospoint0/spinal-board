/** Embedded asset configurer: preview-only transforms, file draft identity and pointer tools;
 *  B-052 per-sprite Spine edits/tint (test.fixme until the editor wiring lands). */
import { test, expect } from "playwright/test";
import { bootEditor, importSceneSprites } from "./helpers.js";

const SPINE_TOOLS = ["animations", "parts", "hitboxes", "actions", "colour"];
const PNG_TOOLS = ["crop", "resize", "rotate-flip", "colour-adjust", "colour-key", "fill"];

/** In: the dialog. Out: ordered tool identifiers.
 * Why: both hosts must use the approved D4 sequence. */
function tools(dialog) {
  return dialog.locator("[data-viewer-tool]").evaluateAll((nodes) => nodes.map((node) => node.dataset.viewerTool));
}

/** In: a native field locator and its new value. Out: dispatched user input.
 * Why: Chromium's colour picker and range controls also emit input as they change. */
function change(field, value) {
  return field.evaluate((node, next) => {
    node.value = next;
    node.dispatchEvent(new Event("input", { bubbles: true }));
    node.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

test("exact variant, preview-only transforms and per-asset draft survive switching editor entries", async ({ page }) => {
  await bootEditor(page);
  await importSceneSprites(page, "Asset configurer", [
    { characterId: "hero40", variant: "normal" },
    { characterId: "hero40", variant: "cover", rotation: 37, scale: 0.75 },
    { characterId: "samples/sample.png" },
  ]);
  const rows = page.locator("#layers-list .element-item");
  await expect(rows).toHaveCount(3);
  await page.waitForFunction(() => window.__spineViewer.players.every((player) => !!player.skeleton));
  const [normal, cover, png] = await page.evaluate(() => window.__spineViewer.sprites().map((sprite) => sprite.id));
  const row = (id) => page.locator(`#layers-list .element-item[data-sprite-id="${id}"]`);
  await row(cover).locator(".element-name").click();
  const open = page.locator("#asset-configurer-btn");
  const dialog = page.locator("#asset-configurer-dialog");
  const close = page.locator("#asset-configurer-close");
  const animation = dialog.locator("[data-viewer-animation]");
  const zoom = dialog.locator("[data-viewer-zoom]");
  const rotation = dialog.locator("[data-viewer-rotation]");
  const colour = dialog.locator("[data-viewer-colour]");
  const scene = () => page.evaluate(async () => JSON.stringify((await window.__spineViewer.scenes.fileObject()).state));
  const before = await scene();

  await open.click();
  await expect(dialog).toBeVisible();
  await expect(animation.locator("option")).toHaveCount(8); // cover, not the 11-animation normal variant
  expect(await tools(dialog)).toEqual(SPINE_TOOLS);
  const initialZoom = await zoom.inputValue();
  await expect(rotation).toHaveValue("0"); // not the scene's 37°
  const initialColour = await colour.inputValue();
  await change(zoom, String(Number(initialZoom) * 1.5));
  await change(rotation, "63");
  await change(colour, "#25a649");
  await expect(colour).toHaveValue("#25a649");
  await page.keyboard.press("Delete");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(await scene()).toBe(before);

  await row(normal).locator(".element-edit").click();
  await expect(animation.locator("option")).toHaveCount(11);
  await expect(colour).toHaveValue(initialColour);
  await close.click();
  await row(png).locator(".element-edit").click();
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  expect(await tools(dialog)).toEqual(PNG_TOOLS);
  await close.click();

  await row(cover).locator(".element-edit").click();
  await expect(animation.locator("option")).toHaveCount(8);
  await expect(colour).toHaveValue("#25a649");
  await expect(zoom).toHaveValue(initialZoom);
  await expect(rotation).toHaveValue("0");
  await close.click();
  expect(await scene()).toBe(before);
  expect(await page.evaluate(() => window.__spineViewer.activeId)).toBe(cover);
});

test("Escape closes the configurer before it reaches a pending perspective tool", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#perspective-btn").click();
  await page.getByRole("button", { name: "Two 6 ft posts" }).click();
  const placement = page.locator("#persp-step-text");
  await expect(placement).toBeVisible();

  await page.locator("#asset-configurer-btn").click();
  const dialog = page.locator("#asset-configurer-dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(placement).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(placement).toBeHidden();
});

test("embedded Spine part and action drafts survive returning to the scene, without editing either sprite", async ({ page }) => {
  await bootEditor(page);
  await importSceneSprites(page, "Spine drafts", [{ characterId: "hero40", variant: "normal" }, { characterId: "hero40", variant: "cover" }]);
  await page.waitForFunction(() => window.__spineViewer.players.length === 2 && window.__spineViewer.players.every((p) => !!p.skeleton));
  const scene = () => page.evaluate(async () => JSON.stringify((await window.__spineViewer.scenes.fileObject()).state));
  const before = await scene();
  const dialog = page.locator("#asset-configurer-dialog");
  const edit = page.locator("#layers-list .element-edit");
  const part = dialog.locator("[data-viewer-spine-part]").first();
  const steps = dialog.locator("[data-viewer-action-step]");
  const close = page.locator("#asset-configurer-close");

  await edit.nth(0).click();
  await expect(part).toBeChecked();
  await part.uncheck();
  await dialog.locator("[data-viewer-action-add]").click();
  await expect(steps).toHaveCount(1);
  await close.click();
  expect(await scene()).toBe(before);

  await edit.nth(1).click();
  await expect(part).toBeChecked();
  await expect(steps).toHaveCount(0);
  await close.click();
  await edit.nth(0).click();
  await expect(part).not.toBeChecked();
  await expect(steps).toHaveCount(1);
  await close.click();
  expect(await scene()).toBe(before);
});

test("embedded pointer tools: Interact by default, part picking, wheel zoom and a box that takes the first Escape", async ({ page }) => {
  await bootEditor(page);
  await importSceneSprites(page, "Pointer tools", [{ characterId: "hero40", variant: "normal" }]);
  await page.waitForFunction(() => window.__spineViewer.players.length === 1 && !!window.__spineViewer.players[0].skeleton);
  const dialog = page.locator("#asset-configurer-dialog");
  const tool = (id) => dialog.locator(`[data-viewer-pointer-tool="${id}"]`);
  const scene = () => page.evaluate(async () => JSON.stringify((await window.__spineViewer.scenes.fileObject()).state));
  const before = await scene();
  await page.locator("#layers-list .element-edit").first().click();
  await expect(dialog.locator("[data-viewer-status]")).toHaveText(/^loaded/);
  await expect(tool("interact")).toHaveAttribute("aria-pressed", "true");
  const canvas = await dialog.locator("[data-viewer-stage] canvas").boundingBox();
  const cx = canvas.x + canvas.width / 2;
  const cy = canvas.y + canvas.height / 2;

  await tool("select").click();
  await page.mouse.click(cx, cy);
  await expect(dialog.locator('[data-viewer-spine-parts] li[aria-current="true"]')).toHaveCount(1);
  const zoom = dialog.locator("[data-viewer-zoom]");
  const initialZoom = Number(await zoom.inputValue());
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, -200);
  await expect.poll(async () => Number(await zoom.inputValue())).toBeGreaterThan(initialZoom);

  const parts = dialog.locator("[data-viewer-spine-part]");
  const all = await parts.count();
  await page.mouse.move(cx - 10, cy - 10);
  await page.mouse.down();
  await page.mouse.move(cx, cy);
  await page.mouse.move(cx + 10, cy + 10);
  await page.mouse.up();
  await expect(dialog.locator("[data-viewer-part-box]")).toBeVisible();
  expect(await dialog.locator("[data-viewer-spine-part]:visible").count()).toBeLessThan(all);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("[data-viewer-part-box]")).toBeHidden();
  await expect(dialog.locator("[data-viewer-spine-part]:visible")).toHaveCount(all);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.locator("#layers-list .element-edit").first().click();
  await expect(tool("interact")).toHaveAttribute("aria-pressed", "true");
  await expect(zoom).toHaveValue(String(initialZoom));
  await page.locator("#asset-configurer-close").click();
  expect(await scene()).toBe(before);
});

// PROVISIONAL: needs editor wiring (B-052). The viewer contract is tested in viewer.spec.js
// ("B-052 host contract"); these check the editor passes and stores per-sprite values.
test.fixme("B-052: Spine edits and tint stay on the originating sprite; two sprites of one asset do not share them", async ({ page }) => {
  await bootEditor(page);
  await importSceneSprites(page, "Per-sprite Spine edits", [{ characterId: "hero40", variant: "normal" }, { characterId: "hero40", variant: "normal" }]);
  await page.waitForFunction(() => window.__spineViewer.players.length === 2 && window.__spineViewer.players.every((p) => !!p.skeleton));
  const scene = () => page.evaluate(async () => JSON.stringify((await window.__spineViewer.scenes.fileObject()).state));
  const before = await scene();
  const dialog = page.locator("#asset-configurer-dialog");
  const edit = page.locator("#layers-list .element-edit");
  const part = dialog.locator("[data-viewer-spine-part]").first();
  const colour = dialog.locator("[data-viewer-colour]");
  const close = page.locator("#asset-configurer-close");

  await edit.nth(0).click();
  await part.uncheck();
  await change(colour, "#25a649");
  await close.click();
  await expect.poll(scene).not.toBe(before); // stored on the sprite in the scene

  await edit.nth(1).click();
  await expect(part).toBeChecked();
  await expect(colour).toHaveValue("#ffffff");
  await close.click();
  await edit.nth(0).click();
  await expect(part).not.toBeChecked();
  await expect(colour).toHaveValue("#25a649");
  await close.click();
});

test.fixme("B-052: an in-place Spine companion save clears the sprite's Spine edits", async ({ page }) => {
  // PROVISIONAL: needs editor wiring (B-052): onFileSaved must clear the sprite's spineEdits
  // (setSpriteSpineEdits(id, null)); then reopening shows the saved file companion with no sprite edits.
  await bootEditor(page);
  await importSceneSprites(page, "Spine save clears edits", [{ characterId: "hero40", variant: "normal" }]);
  await page.waitForFunction(() => window.__spineViewer.players.every((p) => !!p.skeleton));
  const dialog = page.locator("#asset-configurer-dialog");
  await page.locator("#layers-list .element-edit").first().click();
  await dialog.locator("[data-viewer-spine-part]").first().uncheck();
  await dialog.locator("[data-viewer-save-mode]").selectOption("inplace");
  await dialog.locator("[data-viewer-save-btn]").click();
  await expect(dialog.locator("[data-viewer-save-status]")).not.toHaveText(/Saving|failed/);
  const id = await page.evaluate(() => window.__spineViewer.sprites()[0].id);
  expect(await page.evaluate((spriteId) => window.__spineViewer.scene?.getSpriteSpineEdits?.(spriteId) ?? null, id)).toBeNull();
});
