/**
 * B-055: keyboard-shortcut help popover in the bottom strip.
 *
 * INDEX
 *   Tests: "?" opens and closes it and it lists the editor shortcuts; "?" typed in a
 *     field does not open it; Escape and an outside click close it; the "?" button
 *     toggles it; the strip does not grow; with the strip hidden (H) "?" still
 *     opens it on its own.
 *
 * NOTES
 *   Markup and wording are PLACEHOLDER (src/editor/shortcut-help/); the tests check
 *   behaviour and that known shortcuts appear, not the exact phrasing.
 */
import { test } from "playwright/test";
import { bootEditor, expect } from "./helpers.js";

test("? opens the shortcut list; ? again, Escape and an outside click close it", async ({ page }) => {
  await bootEditor(page);
  const panel = page.locator("#shortcut-help-panel");
  await expect(panel).toBeHidden();
  const strip = await page.locator("#bottom-bar").boundingBox();
  const stage = await page.locator("#stage").boundingBox();

  await page.keyboard.press("?");
  await expect(panel).toBeVisible();
  // It lists shortcuts from the router, stage keys, zoom and the configurer.
  for (const key of ["?", "F", "E", "A", "G", "H", "P", "Ctrl + 0", "Delete / Backspace", "+ / -", "Ctrl + C / Ctrl + V"]) {
    await expect(panel.locator("kbd", { hasText: key }).first()).toBeVisible();
  }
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
