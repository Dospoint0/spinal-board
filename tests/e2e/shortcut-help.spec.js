/**
 * B-055: keyboard-shortcut help popover in the bottom strip.
 *
 * INDEX
 *   Tests: (Node) B-076 groups per view; "?" opens and closes it and it lists the editor
 *     shortcuts but not the configurer's (B-076); "?" typed in a
 *     field does not open it; Escape and an outside click close it; the "?" button
 *     toggles it; the strip does not grow; with the strip hidden (H) "?" still
 *     opens it on its own; B-075: at 1280x800 and 1600x900 it is taller and wider than
 *     the shared popover, inside the window, right-anchored, no sideways scrolling
 *     (also with the strip hidden); B-076 with the configurer open: "?" shows a help inside
 *     the dialog with only the configurer group (not while typing), Escape closes it before
 *     the configurer, closing the configurer hides it.
 *
 * NOTES
 *   Markup and wording are PLACEHOLDER (src/editor/shortcut-help/); the tests check
 *   behaviour and that known shortcuts appear, not the exact phrasing.
 */
import { test } from "playwright/test";
import { bootEditor, expect } from "./helpers.js";
import { groupsForContext } from "../../src/editor/shortcut-help/shortcut-help.js";
import { SHORTCUT_CONTEXTS, SHORTCUT_GROUPS } from "../../src/editor/shortcut-help/shortcuts.js";

test("B-076 (Node): every group names its views; each view lists only its own groups", () => {
  for (const group of SHORTCUT_GROUPS) {
    expect(group.contexts.length, group.title).toBeGreaterThan(0);
    for (const context of group.contexts) expect(SHORTCUT_CONTEXTS).toContain(context);
  }
  const editor = groupsForContext(SHORTCUT_GROUPS, "editor").map((group) => group.title);
  const configurer = groupsForContext(SHORTCUT_GROUPS, "configurer").map((group) => group.title);
  expect(editor).toContain("Editor");
  expect(editor).not.toContain("Asset configurer");
  expect(configurer).toEqual(["Asset configurer"]);
  expect(() => groupsForContext(SHORTCUT_GROUPS, "edtior")).toThrow();
});

test("? opens the shortcut list; ? again, Escape and an outside click close it", async ({ page }) => {
  await bootEditor(page);
  const panel = page.locator("#shortcut-help-panel");
  await expect(panel).toBeHidden();
  const strip = await page.locator("#bottom-bar").boundingBox();
  const stage = await page.locator("#stage").boundingBox();

  await page.keyboard.press("?");
  await expect(panel).toBeVisible();
  // It lists shortcuts from the router, stage keys and zoom.
  for (const key of ["?", "F", "E", "Shift + E", "A", "G", "H", "P", "Ctrl + 0", "Delete / Backspace", "+ / -"]) {
    await expect(panel.locator("kbd", { hasText: key }).first()).toBeVisible();
  }
  // B-076: the editor view does not list the asset configurer's shortcuts.
  await expect(panel.getByRole("heading", { name: "Asset configurer" })).toHaveCount(0);
  await expect(panel.locator("kbd", { hasText: "Ctrl + C / Ctrl + V" })).toHaveCount(0);
  // Opening it does not change the strip or the stage size.
  expect((await page.locator("#bottom-bar").boundingBox()).height).toBe(strip.height);
  expect((await page.locator("#stage").boundingBox()).height).toBe(stage.height);
  // The popover stays inside the window.
  const box = await panel.boundingBox();
  const vw = page.viewportSize().width;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vw);

  await page.keyboard.press("?");
  await expect(panel).toBeHidden();

  await page.keyboard.press("?");
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  await page.keyboard.press("?");
  await expect(panel).toBeVisible();
  // Clicks inside keep it open; a click elsewhere closes it.
  await panel.locator("kbd").first().click();
  await expect(panel).toBeVisible();
  await page.locator("#top-bar .brand").click();
  await expect(panel).toBeHidden();
});

test("? typed into a field does not open the help; the ? button toggles it", async ({ page }) => {
  await bootEditor(page);
  const panel = page.locator("#shortcut-help-panel");
  const zoom = page.locator("#zoom-input");
  await zoom.focus();
  await page.keyboard.press("?");
  await expect(panel).toBeHidden();
  await page.evaluate(() => {
    const el = document.createElement("div");
    el.id = "editable-probe";
    el.contentEditable = "true";
    document.body.append(el);
    el.focus();
  });
  await page.keyboard.press("?");
  await expect(panel).toBeHidden();
  await page.evaluate(() => document.getElementById("editable-probe").remove());

  const btn = page.getByRole("button", { name: "Keyboard shortcuts" });
  await btn.click();
  await expect(panel).toBeVisible();
  await btn.click();
  await expect(panel).toBeHidden();
});

/** In: page, the open help panel locator. Out: its box; asserts it sits inside the window,
 *   is bigger than the shared 260 x 300 popover and no group scrolls sideways.
 * Why: B-075 asks for a taller and wider help that still fits the viewport. */
async function expectRoomyAndInside(page, panel) {
  const box = await panel.boundingBox();
  const vp = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
  expect(box.width).toBeGreaterThan(260);
  expect(box.height).toBeGreaterThan(300);
  const overflow = await panel.evaluate((el) => {
    const list = el.querySelector("#shortcut-help-list");
    return [list, ...list.children].filter((node) => node.scrollWidth > node.clientWidth).length;
  });
  expect(overflow).toBe(0);
  return box;
}

for (const [width, height] of [[1280, 800], [1600, 900]]) {
  test(`B-075: at ${width}x${height} the help is taller and wider, inside the window, anchored at the strip's right end`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await bootEditor(page);
    const panel = page.locator("#shortcut-help-panel");
    await page.keyboard.press("?");
    await expect(panel).toBeVisible();
    const box = await expectRoomyAndInside(page, panel);
    // Still anchored above the "?" button's wrapper at the strip's right end.
    const btn = await page.locator("#shortcut-help-wrap").boundingBox();
    expect(Math.abs(box.x + box.width - (btn.x + btn.width))).toBeLessThanOrEqual(1);
    expect(box.y + box.height).toBeLessThanOrEqual(btn.y);
    // The text size is unchanged (owner): the body font, not shrunk.
    const sizes = await panel.evaluate((el) => [getComputedStyle(el.querySelector("dd")).fontSize, getComputedStyle(document.body).fontSize]);
    expect(sizes[0]).toBe(sizes[1]);

    // With the strip hidden it opens at the bottom-right, same size rules.
    await page.keyboard.press("?");
    await page.keyboard.press("h");
    await page.keyboard.press("?");
    await expect(panel).toBeVisible();
    const hidden = await expectRoomyAndInside(page, panel);
    expect(Math.abs(hidden.x + hidden.width - width)).toBeLessThanOrEqual(1);
  });
}

test("with the bottom strip hidden (H), ? still opens the help on its own", async ({ page }) => {
  await bootEditor(page);
  const panel = page.locator("#shortcut-help-panel");
  await page.keyboard.press("h");
  await expect(page.locator("body")).toHaveClass(/hide-bottom/);
  await expect(page.locator("#zoom-input")).toBeHidden();
  await page.keyboard.press("?");
  await expect(panel).toBeVisible();
  await expect(page.locator("#shortcut-help-btn")).toBeHidden(); // the strip stays hidden
  await expect(page.locator("#zoom-input")).toBeHidden();
  const box = await panel.boundingBox();
  const vp = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
  await page.keyboard.press("?");
  await expect(panel).toBeHidden();
  await page.keyboard.press("h");
  await expect(page.locator("#shortcut-help-btn")).toBeVisible();
});

test("B-076: with the configurer open, ? shows only the configurer shortcuts; Escape closes the help, then the configurer", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#asset-configurer-btn").click();
  const dialog = page.locator("#asset-configurer-dialog");
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  const help = dialog.locator("#asset-configurer-shortcut-help");
  await expect(help).toBeHidden();

  await page.keyboard.press("?");
  await expect(help).toBeVisible();
  await expect(page.locator("#shortcut-help-panel")).toBeHidden(); // the editor's help stays shut
  expect(await help.locator("h3").allTextContents()).toEqual(["Asset configurer"]);
  await expect(help).toContainText("Shift + E");
  await expect(help).not.toContainText("Edit mode on or off");
  const box = await help.boundingBox();
  const vp = page.viewportSize();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
  await page.keyboard.press("?");
  await expect(help).toBeHidden();

  // "?" typed into a configurer text field is text, not the shortcut.
  const field = dialog.getByRole("searchbox", { name: "Filter" }).first(); // the Parts filter
  await field.focus();
  await page.keyboard.press("?");
  await expect(help).toBeHidden();
  await expect(field).toHaveValue("?");
  await field.fill("");
  await field.evaluate((node) => node.blur());

  // Escape order: the help first (the configurer stays), then the configurer.
  await page.keyboard.press("?");
  await expect(help).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(help).toBeHidden();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Closing the configurer another way (Shift+E) also hides its help.
  await page.locator("#asset-configurer-btn").click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("?");
  await expect(help).toBeVisible();
  await page.keyboard.press("Shift+E");
  await expect(dialog).toBeHidden();
  await page.locator("#asset-configurer-btn").click();
  await expect(dialog).toBeVisible();
  await expect(help).toBeHidden();
});
