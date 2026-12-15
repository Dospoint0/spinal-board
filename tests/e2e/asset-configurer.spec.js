/** Embedded asset configurer: preview-only transforms and file draft identity. */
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
