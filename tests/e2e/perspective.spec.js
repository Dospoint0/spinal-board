import { test } from "playwright/test";
import { bootEditor, expect } from "./helpers.js";
import { PERSPECTIVE_PRESETS } from "../../src/guides/presets.js";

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
  await expect(page.locator("#scale-number")).toHaveValue("0.50");
  await expect(page.locator("#scale-value")).toHaveText("sitting");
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

test("depth layering stacks sprites by how near the camera their feet stand", async ({ page }) => {
  await bootEditor(page);
  await applyStreet(page);
  await page.evaluate(() => window.__spineViewer.addSprite("hero41"));
  // Both sprites loaded and fitted (auto-sizing needs their first fit).
  await page.waitForFunction(() => {
    const ps = window.__spineViewer.players;
    return ps.length === 2 && ps.every((p) => p.skeleton && p.layoutConfig?.fw != null);
  });
  await page.evaluate(() => window.__spineViewer.perspective.setGuides({ elements: [
    { id: "near", type: "post", foot: { u: .4, v: .8 }, head: { u: .4, v: .5 }, heightCm: 182.88 },
    { id: "far", type: "post", foot: { u: .6, v: .58 }, head: { u: .6, v: .46 }, heightCm: 182.88 },
  ] }));
  await expect.poll(() => page.evaluate(() => window.__spineViewer.perspective.solved?.status)).toBe("absolute");

  const ids = await page.evaluate(() => window.__spineViewer.sprites().map((s) => s.id));
  const [a, b] = ids;
  const place = (id, fx, fy) => page.evaluate(([id, fx, fy]) => {
    const c = document.querySelector("#stage-canvas");
    window.__spineViewer.perspective.placeSpriteFeet(id, c.clientWidth * fx, c.clientHeight * fy);
  }, [id, fx, fy]);
  const order = () => page.evaluate(() => window.__spineViewer.perspective.drawOrder());

  // Off: the order is left alone (b was added last, so it is on top).
  await place(a, .45, .9);
  await place(b, .55, .7);
  expect(await order()).toEqual([a, b]);

  // On: a stands nearer (lower on the ground) so it moves in front.
  await page.locator("#perspective-btn").click();
  await page.locator("#persp-depth").check();
  expect(await order()).toEqual([b, a]);
  expect(await page.evaluate(() => window.__spineViewer.perspective.settings.depthOrder)).toBe(true);
  await expect(page.locator("#persp-depth-note")).toBeVisible();

  // Walking b toward the camera re-stacks as soon as it passes a.
  await place(b, .55, .95);
  expect(await order()).toEqual([a, b]);

  // Dragging in edit mode no longer lifts the dragged sprite to the top.
  await page.locator("#perspective-btn").click();
  await page.keyboard.press("e");
  const c = await page.locator("#stage-canvas").boundingBox();
  const boxA = await page.evaluate((id) => {
    const cv = document.querySelector("#stage-canvas");
    const s = window.__spineViewer.players[window.__spineViewer.sprites().findIndex((x) => x.id === id)];
    return s.modelRect(cv.clientWidth, cv.clientHeight);
  }, a);
  // Grab a's head (above b's box, so the hit test cannot pick b) and drag it up.
  const gx = c.x + (boxA.left + boxA.right) / 2;
  const gy = c.y + boxA.top + (boxA.bottom - boxA.top) * .15;
  await page.mouse.move(gx, gy);
  await page.mouse.down();
  await page.mouse.move(gx, gy - 20, { steps: 4 });
  await page.mouse.up();
  expect(await order()).toEqual([a, b]);

  // Layers stay hard groups: a far sprite in a higher layer draws on top.
  const top = await page.evaluate(() => window.__spineViewer.layers.add("Front"));
  await page.evaluate(([id, layer]) => window.__spineViewer.layers.setSprite(id, layer), [a, top]);
  expect(await order()).toEqual([b, a]);

  // The setting is saved with the scene.
  const file = await page.evaluate(() => window.__spineViewer.scenes.fileObject());
  expect(file.state.perspective.depthOrder).toBe(true);
});

// B-011: perspective presets on empty backdrops (transparent or colour).
const presetById = (id) => PERSPECTIVE_PRESETS.find((p) => p.id === id);
const perspectiveState = (page) => page.evaluate(() => {
  const p = window.__spineViewer.perspective;
  return { source: p.source, presetId: p.presetId, guides: p.settings.guides };
});
// Horizon (fraction of the frame height) and camera height (cm) of the current
// solve, measured as in guides-math.spec.js; frame px = canvas px on an empty backdrop.
const solvedCamera = (page) => page.evaluate(() => {
  const p = window.__spineViewer.perspective;
  const solved = p.solved;
  const f = p.frame;
  if (!solved?.horizon) return { status: solved?.status };
  const [a, b, c] = solved.horizon;
  const x = f.W / 2;
  const y = f.H * 0.95;
  const dist = (a * x + b * y + c) / Math.hypot(a, b);
  return { status: solved.status, tilt: Math.abs(a / b), horizonV: -c / b / f.H, cameraCm: (100 * dist) / p.heightAt(x, y, 100) };
});
async function expectPresetSolve(page, id) {
  const cam = await solvedCamera(page);
  expect(cam.status).toBe("absolute");
  expect(cam.tilt).toBeLessThan(1e-6);
  expect(cam.horizonV).toBeCloseTo(presetById(id).horizonV, 4);
  expect(cam.cameraCm).toBeCloseTo(presetById(id).cameraHeightCm, 1);
}

test("turning perspective on over an empty backdrop applies eye level; the preset select switches and the choice is saved", async ({ page }) => {
  await bootEditor(page);
  expect(await page.evaluate(() => window.__spineViewer.background.bgMode)).toBe("transparent");
  expect((await perspectiveState(page)).source).toBe("none");

  await page.locator("#perspective-btn").click();
  const eye = await perspectiveState(page);
  expect(eye.source).toBe("scene");
  expect(eye.presetId).toBe("eyeLevel");
  expect(eye.guides.elements.map((e) => e.type)).toEqual(["post", "post", "post"]);
  await expectPresetSolve(page, "eyeLevel");
  const select = page.getByRole("combobox", { name: "Preset" });
  await expect(select).toHaveValue("eyeLevel");

  await select.selectOption("lowAngle");
  const low = await perspectiveState(page);
  expect(low.presetId).toBe("lowAngle");
  expect(low.guides.elements.map((e) => e.type)).toEqual(["post", "post", "post"]);
  const eyeIds = eye.guides.elements.map((e) => e.id);
  expect(low.guides.elements.some((e) => eyeIds.includes(e.id))).toBe(false);
  await expectPresetSolve(page, "lowAngle");

  // Turning perspective off and on again keeps the chosen guides.
  await page.locator("#perspective-btn").click();
  await page.locator("#perspective-btn").click();
  expect((await perspectiveState(page)).guides).toEqual(low.guides);

  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.perspective?.presetId === "lowAngle");
  expect((await perspectiveState(page)).guides).toEqual(low.guides);

  const sceneFile = await page.evaluate(() => window.__spineViewer.scenes.fileObject());
  expect(sceneFile.state.perspective.guides).toEqual(low.guides);
  const before = await page.evaluate(() => window.__spineViewer.scenes.current());
  await page.locator("#scenes-import-file").setInputFiles({
    name: "preset.spinal-scene.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sceneFile)),
  });
  // Wait on the scene switch, not on #status: the imported scene's sprites
  // load right after and their load status can replace "Imported scene".
  await expect.poll(() => page.evaluate(() => window.__spineViewer.scenes.current())).not.toBe(before);
  await expect.poll(() => perspectiveState(page)).toMatchObject({ source: "scene", presetId: "lowAngle" });
  await expectPresetSolve(page, "lowAngle");
});

test("no preset is applied over a bundled image backdrop, nor when the backdrop empties while perspective is on", async ({ page }) => {
  await bootEditor(page);
  await applyStreet(page);
  await page.locator("#perspective-btn").click();
  expect(await perspectiveState(page)).toEqual({ source: "none", presetId: null, guides: null });
  await expect(page.locator("#persp-preset")).toHaveCount(0);

  await page.locator("#background-select").selectOption("transparent");
  await page.waitForFunction(() => window.__spineViewer.perspective.frame.kind === "stage");
  await expect(page.locator("#persp-preset")).toBeVisible();
  await expect(page.locator("#persp-preset")).toHaveValue("");
  expect(await perspectiveState(page)).toEqual({ source: "none", presetId: null, guides: null });
});

test("turning perspective on keeps a scene's own guides; after clearing them it applies eye level again", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#background-select").selectOption("#ffffff");
  const own = { elements: [
    { id: "near", type: "post", foot: { u: .4, v: .8 }, head: { u: .4, v: .5 }, heightCm: 182.88 },
    { id: "far", type: "post", foot: { u: .6, v: .58 }, head: { u: .6, v: .46 }, heightCm: 182.88 },
  ] };
  await page.evaluate((g) => window.__spineViewer.perspective.setGuides(g), own);

  await page.locator("#perspective-btn").click();
  const kept = await perspectiveState(page);
  expect(kept.guides).toEqual(own);
  expect(kept.presetId).toBe(null);
  await expect(page.locator("#persp-preset")).toHaveValue("");

  await page.evaluate(() => window.__spineViewer.perspective.setGuides({ elements: [] }));
  await page.locator("#perspective-btn").click();
  await page.locator("#perspective-btn").click();
  const again = await perspectiveState(page);
  expect(again.presetId).toBe("eyeLevel");
  expect(again.guides.elements).toHaveLength(3);
  await expectPresetSolve(page, "eyeLevel");
});
