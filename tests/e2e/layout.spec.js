import { test } from "playwright/test";
import { bootEditor, expect } from "./helpers.js";

const rect = (page, sel) => page.locator(sel).boundingBox();

test("desktop: panel tabs hide and restore the bars and the settings panel", async ({ page }) => {
  await bootEditor(page);
  await expect(page.locator("body")).toHaveAttribute("data-layout", "desktop");
  const stageBefore = await rect(page, "#stage");

  await page.locator('#ui-tabs [data-ui="top"]').click();
  await page.locator('#ui-tabs [data-ui="bottom"]').click();
  await expect(page.locator("#top-bar")).toBeHidden();
  await expect(page.locator("#scenes-btn")).toBeHidden();
  await expect(page.locator('#ui-tabs [data-ui="top"]')).toHaveAttribute("aria-pressed", "false");
  await expect.poll(async () => (await rect(page, "#stage")).height).toBeGreaterThan(stageBefore.height + 60);

  // Messages still reach the user while the bottom bar is hidden.
  await page.evaluate(() => (document.getElementById("status").textContent = "Hello"));
  await expect(page.locator("#status")).toBeVisible();

  // The settings tab and the panel's own collapse button share one state.
  await page.locator("#panel-toggle").click();
  await expect(page.locator('#ui-tabs [data-ui="panel"]')).toHaveAttribute("aria-pressed", "false");
  await page.locator('#ui-tabs [data-ui="panel"]').click();
  await expect(page.locator("#settings-panel")).toBeVisible();

  // Remembered across reloads; H shows everything again.
  await page.reload();
  await page.waitForFunction(() => !!window.__spineViewer);
  await expect(page.locator("#top-bar")).toBeHidden();
  await page.locator("#stage-canvas").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("h");
  await expect(page.locator("#top-bar")).toBeVisible();
  await expect(page.locator("#scenes-btn")).toBeVisible();
  await expect(page.locator("#settings-panel")).toBeVisible();
  await page.keyboard.press("h");
  await expect(page.locator("#top-bar")).toBeHidden();
  await expect(page.locator("#settings-panel")).toBeHidden();
});

test("portrait phone: toolbar above the board, settings and bottom bar below", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await bootEditor(page);
  await expect(page.locator("body")).toHaveAttribute("data-layout", "portrait");
  const [top, stage, panel, bottom] = await Promise.all(["#top-bar", "#stage", "#settings-panel", "#bottom-bar"].map((s) => rect(page, s)));
  expect(top.y + top.height).toBeLessThanOrEqual(stage.y + 1);
  expect(stage.y + stage.height).toBeLessThanOrEqual(panel.y + 1);
  expect(panel.y + panel.height).toBeLessThanOrEqual(bottom.y + 1);
  expect(panel.width).toBeGreaterThan(380);
  // Bars are single rows rather than wrapping into tall blocks.
  expect(top.height).toBeLessThan(70);
  expect(bottom.height).toBeLessThan(70);
  expect(stage.height).toBeGreaterThan(300);
  // Nothing overflows the viewport sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  // Popups from the scrolling bottom bar stay on screen.
  await page.locator("#scenes-btn").click();
  const pop = await rect(page, "#scenes-panel");
  expect(pop.y).toBeGreaterThanOrEqual(0);
  expect(pop.x + pop.width).toBeLessThanOrEqual(390);
});

test("landscape phone: hideable tabs give the board the room, per layout", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await bootEditor(page);
  await expect(page.locator("body")).toHaveAttribute("data-layout", "landscape");
  const before = await rect(page, "#stage");
  for (const part of ["top", "bottom", "panel"]) await page.locator(`#ui-tabs [data-ui="${part}"]`).click();
  await expect.poll(async () => (await rect(page, "#stage")).height).toBeGreaterThanOrEqual(388);
  expect((await rect(page, "#stage")).width).toBeGreaterThan(before.width + 200);
  await expect(page.locator("#ui-tabs")).toBeVisible();

  // The desktop layout keeps its own state.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator("body")).toHaveAttribute("data-layout", "desktop");
  await expect(page.locator("#top-bar")).toBeVisible();
  await expect(page.locator("#settings-panel")).toBeVisible();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator("#top-bar")).toBeHidden();
});
