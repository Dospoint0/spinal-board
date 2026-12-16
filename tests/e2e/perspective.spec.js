/**
 * perspective.spec.js: editor behavior for perspective guides and scene settings.
 *
 * INDEX
 *   boxOfActive, boxHeight      measure the active sprite's box
 *   clickStagePoints           place guide marks via canvas clicks
 *   applyStreet                choose the bundled street backdrop
 *   presetById                 look up expected preset values
 *   perspectiveState           read guides and their preset match from the editor
 *   solvedCamera               measure the solved camera
 *   expectPresetSolve          assert the expected camera for a preset
 *   importScene                import a scene file and wait for the switch
 */
import { test } from "playwright/test";
import { bootEditor, expect, selectBackground } from "./helpers.js";
import { PERSPECTIVE_PRESETS } from "../../src/guides/presets.js";

/** In: page with a loaded active sprite.
 * Out: promise of its bounding box in canvas px.
 * Why: sizing assertions must measure the rendered result, not just a setting. */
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
  await selectBackground(page, "anime:bg-street.jpg");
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
  const enabled = page.locator("#perspective-panel #persp-enabled");
  // B-082: the toggle names what pressing it does.
  await expect(enabled).toHaveText("Disable perspective");
  await enabled.click();
  await expect(page.locator(".edit-overlay.warning-only")).toHaveCount(0);
  await expect(page.locator("#perspective-panel #persp-enabled")).toHaveText("Enable perspective");
  await enabled.click();
  await expect(page.locator("#perspective-panel #persp-enabled")).toHaveText("Disable perspective");
  await expect(page.locator(".edit-overlay.persp-invalid.warning-only")).toBeVisible();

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

  // Get b within a single nudge of passing a, then turn off the master switch.
  const stageHeight = await page.locator("#stage-canvas").evaluate((c) => c.clientHeight);
  await place(b, .45, .9 - 5 / stageHeight);
  expect(await order()).toEqual([b, a]);
  const anchors = () => page.evaluate(async () => {
    const { state } = await window.__spineViewer.scenes.fileObject();
    return state.sprites.map((s) => s.groundAnchor);
  });
  const anchored = await anchors();
  expect(anchored.every(Boolean)).toBe(true);
  expect(await page.evaluate(() => window.__spineViewer.activeId)).toBe(b);
  const box = await boxOfActive(page);
  const enabled = page.locator("#perspective-panel #persp-enabled");
  await page.locator("#persp-visible").check();
  await enabled.click();
  await expect(enabled).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#persp-auto")).toBeChecked();
  await expect(page.locator("#persp-depth")).toBeChecked();
  await expect(page.locator("#perspective-overlay")).toBeHidden();
  await expect(page.locator("#persp-depth-note")).toHaveCount(0);
  expect(await anchors()).toEqual(anchored);
  expect(await order()).toEqual([b, a]);

  // While off, crossing a is a manual move: b keeps its size and draw order.
  await page.keyboard.press("Shift+ArrowDown");
  const moved = await boxOfActive(page);
  expect(moved.bottom).toBeCloseTo(box.bottom + 10, 1);
  expect(boxHeight(moved)).toBeCloseTo(boxHeight(box), 1);
  expect(await order()).toEqual([b, a]);

  await enabled.click();
  await expect(page.locator("#perspective-overlay")).toBeVisible();
  expect(boxHeight(await boxOfActive(page))).toBeGreaterThan(boxHeight(moved));
  expect(await order()).toEqual([a, b]);
  await page.locator("#persp-visible").uncheck();
  await place(b, .55, .95);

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

/** In: page and a scene file object.
 * Out: promise resolved when a different scene becomes current.
 * Why: sprite loading can overwrite the import status before assertions see it. */
async function importScene(page, sceneFile) {
  const current = () => page.evaluate(() => window.__spineViewer.scenes.current());
  const before = await current();
  await page.locator("#scenes-import-file").setInputFiles({
    name: "perspective.spinal-scene.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sceneFile)),
  });
  await expect.poll(current).not.toBe(before);
}

test("the panel only opens; the master switch applies eye level and persists with the chosen preset", async ({ page }) => {
  await bootEditor(page);
  expect(await page.evaluate(() => window.__spineViewer.background.bgMode)).toBe("transparent");
  const enabled = page.locator("#perspective-panel #persp-enabled");
  const select = page.getByRole("combobox", { name: "Preset" });
  await page.locator("#perspective-btn").click();
  await expect(enabled).toHaveAttribute("aria-pressed", "true");
  expect((await perspectiveState(page)).guides).toBeNull();
  await expect(select).toHaveCount(0);

  // The button is reachable during placement and aborts it without adding a guide.
  await page.locator("[data-add=post]").click();
  await expect(page.locator("#persp-step-text")).toBeVisible();
  await enabled.click();
  await expect(page.locator("#persp-step-text")).toHaveCount(0);
  await expect(page.locator("[data-add=post]")).toBeDisabled();
  await expect(page.locator("[data-add=eyetest]")).toBeDisabled();
  await expect(page.locator("#persp-calibrate")).toBeDisabled();
  expect((await perspectiveState(page)).guides).toBeNull();

  await enabled.click();
  const eye = await perspectiveState(page);
  expect(eye).toMatchObject({ source: "scene", presetId: "eyeLevel" });
  expect(eye.guides.elements.map((e) => e.type)).toEqual(["post", "post", "post"]);
  await expectPresetSolve(page, "eyeLevel");
  await expect(select).toHaveValue("eyeLevel");

  await select.selectOption("lowAngle");
  const low = await perspectiveState(page);
  expect(low.presetId).toBe("lowAngle");
  await expectPresetSolve(page, "lowAngle");
  await enabled.click();
  await expect(select).toHaveValue("lowAngle");
  await expect(select).toBeDisabled();
  expect((await perspectiveState(page)).guides).toEqual(low.guides);

  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.perspective?.presetId === "lowAngle");
  await page.locator("#perspective-btn").click();
  await expect(enabled).toHaveAttribute("aria-pressed", "false");
  const sceneFile = await page.evaluate(() => window.__spineViewer.scenes.fileObject());
  expect(sceneFile.state.perspective).toMatchObject({ enabled: false, auto: true, guides: low.guides });

  // Import must restore off rather than carry over this active scene's on state.
  await enabled.click();
  await expect(enabled).toHaveAttribute("aria-pressed", "true");
  await importScene(page, sceneFile);
  await expect(enabled).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => perspectiveState(page)).toEqual(low);
  await enabled.click();
  await expect(enabled).toHaveAttribute("aria-pressed", "true");
  expect(await perspectiveState(page)).toEqual(low);
  await expectPresetSolve(page, "lowAngle");
});

test("no preset is applied over a bundled image backdrop, nor when the backdrop empties while perspective is on", async ({ page }) => {
  await bootEditor(page);
  await applyStreet(page);
  await page.locator("#perspective-btn").click();
  const enabled = page.locator("#persp-enabled");
  await enabled.click();
  await enabled.click();
  await expect(enabled).toHaveAttribute("aria-pressed", "true");
  expect(await perspectiveState(page)).toEqual({ source: "none", presetId: null, guides: null });
  await expect(page.locator("#persp-preset")).toHaveCount(0);

  await selectBackground(page, "transparent");
  await page.waitForFunction(() => window.__spineViewer.perspective.frame.kind === "stage");
  await expect(page.locator("#persp-preset")).toHaveCount(0);
  expect(await perspectiveState(page)).toEqual({ source: "none", presetId: null, guides: null });
});

test("a modified preset is retained; clearing guides on a solid colour waits for another off→on transition", async ({ page }) => {
  await bootEditor(page);
  await selectBackground(page, "#ffffff");
  await page.locator("#perspective-btn").click();
  const enabled = page.locator("#persp-enabled");
  await enabled.click();
  await enabled.click();
  const own = (await perspectiveState(page)).guides;
  own.elements[0].heightCm += 1;
  await page.evaluate((g) => window.__spineViewer.perspective.setGuides(g), own);
  await expect(page.locator("#persp-preset")).toHaveCount(0);

  await enabled.click();
  await enabled.click();
  expect(await perspectiveState(page)).toEqual({ source: "scene", presetId: null, guides: own });
  await expect(page.locator("#persp-preset")).toHaveCount(0);

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Clear guides" }).click();
  await page.locator("#perspective-btn").click();
  await page.locator("#perspective-btn").click();
  await expect(page.locator("#persp-preset")).toHaveCount(0);
  expect((await perspectiveState(page)).guides.elements).toHaveLength(0);
  await enabled.click();
  await enabled.click();
  await expect(page.locator("#persp-preset")).toHaveValue("eyeLevel");
  await expectPresetSolve(page, "eyeLevel");
});

test("legacy scene imports map auto to the master switch without changing independent settings", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#perspective-btn").click();
  const enabled = page.locator("#persp-enabled");
  const base = await page.evaluate(() => window.__spineViewer.scenes.fileObject());
  base.state.sprites = [];
  for (const auto of [false, true]) {
    const perspective = { auto, depthOrder: true, override: 1.5 };
    await importScene(page, { ...base, name: `Legacy auto ${auto}`, state: { ...base.state, perspective } });
    await expect(enabled).toHaveAttribute("aria-pressed", String(auto));
    await expect.poll(() => page.evaluate(() => window.__spineViewer.perspective.settings)).toMatchObject({
      enabled: auto, auto, depthOrder: true, override: 1.5, guides: null,
    });
    const saved = await page.evaluate(() => window.__spineViewer.scenes.fileObject());
    expect(saved.state.perspective.enabled).toBe(auto);
  }
  await importScene(page, { ...base, name: "Before perspective", state: { ...base.state, perspective: undefined } });
  await expect(enabled).toHaveAttribute("aria-pressed", "false");
  await enabled.click();
  await expect(enabled).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#persp-auto")).not.toBeChecked();
  await expect(page.locator("#persp-preset")).toHaveValue("eyeLevel");
});
