import { test } from "playwright/test";
import { bootEditor, expect } from "./helpers.js";

const boxOfActive = (page) => page.evaluate(() => {
  const c = document.querySelector("#stage-canvas");
  return window.__spineViewer.player.modelRect(c.clientWidth, c.clientHeight);
});
const boxHeight = (box) => box.bottom - box.top;

async function clickStagePoints(page, points) {
  const c = await page.locator("#stage-canvas").boundingBox();
  for (const [x, y] of points) await page.mouse.click(c.x + c.width * x, c.y + c.height * y);
}

async function applyStreet(page) {
  await page.locator("#background-select").selectOption("anime:bg-street.jpg");
  await page.waitForFunction(() => window.__spineViewer.perspective.frame.kind === "image");
}

test("height posts size sprites by depth, keep their feet fixed, and flag the sky", async ({ page }) => {
  await bootEditor(page);
  await applyStreet(page);
  await page.locator("#perspective-btn").click();
  await page.getByRole("button", { name: "Two 6 ft posts" }).click();
  await clickStagePoints(page, [[.57, .79], [.57, .49], [.78, .57], [.78, .45]]);
  await expect(page.locator("#persp-status")).toContainText("Solved");
  await expect(page.locator("#scale-value")).toContainText("standing");

  const before = await boxOfActive(page);
  await page.keyboard.press("Shift+ArrowUp");
  const farther = await boxOfActive(page);
  expect(farther.bottom).toBeCloseTo(before.bottom - 10, 1);
  expect(boxHeight(farther)).toBeLessThan(boxHeight(before));

  await page.locator("#scale-range").fill("0.5");
  await expect(page.locator("#scale-value")).toHaveText("0.50× · sitting");
  const sitting = await boxOfActive(page);
  expect(sitting.bottom).toBeCloseTo(farther.bottom, 1);
  expect(boxHeight(sitting)).toBeCloseTo(boxHeight(farther) * .5, 1);

  await page.evaluate(() => {
    const viewer = window.__spineViewer;
    const c = document.querySelector("#stage-canvas");
    viewer.perspective.placeActiveFeet(c.clientWidth * .6, c.clientHeight * .15);
  });
  await expect(page.locator(".edit-overlay.persp-invalid.warning-only")).toBeVisible();
  const invalid = await boxOfActive(page);
  expect(boxHeight(invalid)).toBeCloseTo(boxHeight(sitting), 1);

  // Moving back to the ground recovers auto-sizing. Changing the crop must
  // keep the feet at the same point in the actual backdrop, not the window.
  await page.evaluate(() => {
    const c = document.querySelector("#stage-canvas");
    window.__spineViewer.perspective.placeActiveFeet(c.clientWidth * .6, c.clientHeight * .68);
  });
  const grounded = await boxOfActive(page);
  const frame = () => page.evaluate(() => window.__spineViewer.perspective.frame);
  const old = await frame();
  const footInImage = (grounded.bottom - old.oy) / old.s;
  await page.setViewportSize({ width: 1510, height: 715 });
  await expect.poll(async () => {
    const [box, f] = await Promise.all([boxOfActive(page), frame()]);
    return Math.abs((box.bottom - f.oy) / f.s - footInImage);
  }).toBeLessThan(1);
});

test("a ground rectangle plus an eye test calibrates heights, and backdrop defaults travel in scene JSON", async ({ page }) => {
  await bootEditor(page);
  await applyStreet(page);
  await page.locator("#perspective-btn").click();
  await page.getByRole("button", { name: "Ground rectangle", exact: true }).click();
  await clickStagePoints(page, [[.45, .82], [.82, .82], [.70, .61], [.57, .61]]);
  await expect(page.locator("#persp-status")).toContainText("Relative");
  await page.locator("[data-add=eyetest]").click();
  await page.locator("#persp-eyetest-use").click();
  await expect(page.locator("#persp-status")).toContainText("Solved");
  await expect(page.locator("#perspective-panel")).toContainText("second eye-test reference");
  await page.locator("#persp-save-default").click();

  await page.evaluate(() => window.__spineViewer.scenes.create("Guide demo"));
  await applyStreet(page);
  await expect(page.locator(".persp-source")).toContainText("default for backdrop");
  await expect(page.locator("#persp-status")).toContainText("Solved");
  const sceneFile = await page.evaluate(() => window.__spineViewer.scenes.fileObject());
  expect(sceneFile.background).toEqual({ preset: "anime:bg-street.jpg" });
  expect(sceneFile.state.sprites).toEqual([]);
  expect(sceneFile.state.perspective.guides.elements.map((e) => e.type)).toEqual(["rect", "post"]);
  await page.locator("#scenes-import-file").setInputFiles({
    name: "example.spinal-scene.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sceneFile)),
  });
  await expect(page.locator("#status")).toContainText("Imported scene");
  await expect(page.locator(".persp-source")).toContainText("this scene's own");
  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.perspective?.solved?.status === "absolute");
  expect(await page.evaluate(() => window.__spineViewer.perspective.source)).toBe("scene");
});

test("a packaged guide example is available once without replacing the current scene", async ({ page }) => {
  await page.route("**/assets/examples/examples.json", (route) => route.fulfill({ json: { scenes: [{
    id: "guide-test", format: "spinal-board-scene", version: 1, name: "Guide tutorial",
    backdropDefault: true, background: { preset: "anime:bg-street.jpg" },
    state: { sprites: [], perspective: { guides: { elements: [
      { id: "near", type: "post", foot: { u: .4, v: .8 }, head: { u: .4, v: .5 }, heightCm: 182.88 },
      { id: "far", type: "post", foot: { u: .6, v: .58 }, head: { u: .6, v: .46 }, heightCm: 182.88 },
    ] } } },
  }] } }));
  await bootEditor(page);
  const listed = () => page.evaluate(() => window.__spineViewer.scenes.list());
  await expect.poll(listed).toContainEqual({ id: "example-guide-test", name: "Guide tutorial" });
  expect(await page.evaluate(() => window.__spineViewer.scenes.current())).not.toBe("example-guide-test");
  await page.evaluate(() => window.__spineViewer.scenes.switch("example-guide-test"));
  await page.waitForFunction(() => window.__spineViewer.perspective.solved?.status === "absolute");
  expect(await page.evaluate(() => window.__spineViewer.sprites())).toEqual([]);
  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.perspective?.solved?.status === "absolute");
  expect((await listed()).filter(({ id }) => id === "example-guide-test")).toHaveLength(1);
});
