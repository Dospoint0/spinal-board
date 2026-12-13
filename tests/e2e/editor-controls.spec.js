import { test, expect } from "playwright/test";
import { bootEditor } from "./helpers.js";

/** In: editor page with a loaded active sprite.
 * Out: active sprite center in viewport pixels.
 * Why: drag tests should use real pointer input on the shared canvas. */
function activeCenterOnPage(page) {
  return page.evaluate(() => {
    const r = document.querySelector("#stage-canvas").getBoundingClientRect();
    const center = window.__spineViewer.activeCenter;
    return { x: r.left + center.x, y: r.top + center.y };
  });
}

/** In: editor page with a loaded active sprite.
 * Out: height of the rendered sprite bounds, in CSS pixels.
 * Why: a stable control value must also keep the rendered size unchanged. */
function activeHeight(page) {
  return page.evaluate(() => {
    const c = document.querySelector("#stage-canvas");
    const r = window.__spineViewer.player.modelRect(c.clientWidth, c.clientHeight);
    return r.bottom - r.top;
  });
}

/** In: page and numeric scale text.
 * Out: promise resolving after committing the typed value.
 * Why: exercise the same keyboard path as the editor user. */
async function enterScale(page, text) {
  const field = page.locator("#scale-number");
  await field.fill(text, { timeout: 2000 });
  await field.press("Enter");
}

test("a scaled sprite keeps its scale and rendered height after drag and reload", async ({ page }) => {
  await bootEditor(page);
  const slider = page.locator("#scale-range");
  await slider.fill("1.35");
  await page.locator("#edit-btn").click();
  const before = await activeHeight(page);
  const { x, y } = await activeCenterOnPage(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 35, y + 20);
  await page.mouse.up();
  await expect(slider).toHaveValue("1.35", { timeout: 2000 });
  expect(await activeHeight(page)).toBeCloseTo(before, 1);

  await page.reload();
  await expect(slider).toHaveValue("1.35");
  await expect.poll(() => activeHeight(page)).toBeCloseTo(before, 1);
});

test("scale accepts numeric input, clamps out-of-range values and restores blank input", async ({ page }) => {
  await bootEditor(page);
  const slider = page.locator("#scale-range");
  await enterScale(page, "1.37");
  await expect(slider).toHaveValue("1.37");
  await enterScale(page, "8");
  await expect(slider).toHaveValue("5");
  await enterScale(page, "");
  await expect(page.locator("#scale-number")).toHaveValue("5.00");
});

test("perspective pose changes do not resize the scale track", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#background-select").selectOption("anime:bg-street.jpg");
  await page.waitForFunction(() => window.__spineViewer.perspective.frame.kind === "image");
  await page.locator("#perspective-btn").click();
  await page.getByRole("button", { name: "Two 6 ft posts" }).click();
  const c = await page.locator("#stage-canvas").boundingBox();
  for (const [x, y] of [[.57, .79], [.57, .49], [.78, .57], [.78, .45]]) {
    await page.mouse.click(c.x + c.width * x, c.y + c.height * y);
  }
  await expect(page.locator("#persp-status")).toContainText("Solved");
  const slider = page.locator("#scale-range");
  const standing = await slider.boundingBox();
  await slider.fill("1.35");
  await expect(page.locator("#scale-value")).toContainText("midair");
  const midair = await slider.boundingBox();
  expect(midair.width).toBeCloseTo(standing.width, 1);
  expect(midair.x).toBeCloseTo(standing.x, 1);
  await enterScale(page, "0.5");
  await expect(slider).toHaveValue("0.5");
  await expect(page.locator("#scale-value")).toContainText("sitting");
});

test("only the selected sprite has an edit box", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#edit-btn").click();
  const boxes = page.locator(".edit-overlay:not(.warning-only)");
  await expect(boxes).toHaveCount(1);
  const first = await boxes.getAttribute("data-sprite-id");
  const second = await page.evaluate(() => window.__spineViewer.addSprite("hero41").id);
  expect(second).not.toBe(first);
  await expect(boxes).toHaveCount(1, { timeout: 2000 });
  await expect(boxes).toHaveAttribute("data-sprite-id", second, { timeout: 2000 });
  await expect(boxes).toBeVisible();
});

test("scene rename works without a native prompt and persists across reload", async ({ page }) => {
  await page.addInitScript(() => { window.prompt = undefined; });
  await bootEditor(page);
  await page.locator("#scenes-btn").click();
  await page.getByTitle("Rename scene").click();
  const field = page.getByRole("textbox", { name: "Scene name" });
  await field.fill("  New scene name  ", { timeout: 2000 });
  await field.press("Enter");
  await expect(page.locator(".scene-item.active .scene-load")).toHaveText("New scene name (current)");
  await page.reload();
  await page.locator("#scenes-btn").click();
  await expect(page.locator(".scene-item.active .scene-load")).toHaveText("New scene name (current)");
  await page.getByTitle("Rename scene").click();
  await field.fill("Discard this");
  await field.press("Escape");
  await expect(page.locator(".scene-item.active .scene-load")).toHaveText("New scene name (current)");
});
