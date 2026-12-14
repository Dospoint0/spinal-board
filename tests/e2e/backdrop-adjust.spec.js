/**
 * B-033a: backdrop image adjustments (colour, scale, offset, rotation) in the
 * runtime: saved values, CSS ↔ WebGL pixel match, guides on the same image
 * features, reset, reload and an offline export.
 *
 * INDEX
 *   patternPng      a 400x200 PNG: red left half, blue right half
 *   stagePixels     sample #stage-content (or the wallpaper #stage) through a screenshot
 *   glPixels        sample the WebGL framebuffer at the same stage fractions
 *   framePoints     stage fractions of image uv points through the editor's guide frame
 */
import { test, expect } from "playwright/test";
import { bootEditor } from "./helpers.js";
import { normaliseBackdropAdjust } from "../../src/runtime/backdrop-adjust.js";
import { imageFrame, uvToCanvas } from "../../src/guides/backdrop-frame.js";

const SURROUND = [80, 120, 160];
const RED = [200, 40, 40];
const BLUE = [40, 40, 200];
const ADJUST = { scale: 0.5, x: 0.1, y: 0, rotation: 90, tint: "#ff8000" };
const tinted = (c) => [c[0], Math.round(c[1] * 128 / 255), 0];

/** In: page. Out: base64 PNG. Why: two flat halves make image features easy to find. */
function patternPng(page) {
  return page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 400;
    c.height = 200;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "rgb(200,40,40)";
    ctx.fillRect(0, 0, 200, 200);
    ctx.fillStyle = "rgb(40,40,200)";
    ctx.fillRect(200, 0, 200, 200);
    return c.toDataURL().split(",")[1];
  });
}

/** In: page, selector, [x, y] stage fractions. Out: [r, g, b] per point.
 * Why: the CSS path (painted canvas) is only visible in a real screenshot. */
async function stagePixels(page, selector, points) {
  const png = (await page.locator(selector).screenshot()).toString("base64");
  return page.evaluate(async ({ png, points }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const c = document.createElement("canvas");
    c.width = image.naturalWidth;
    c.height = image.naturalHeight;
    const ctx = c.getContext("2d");
    ctx.drawImage(image, 0, 0);
    return points.map(([x, y]) => [...ctx.getImageData(Math.floor(x * c.width), Math.floor(y * c.height), 1, 1).data].slice(0, 3));
  }, { png, points });
}

/** In: page and stage fractions. Out: [r, g, b, a] per point from WebGL. */
function glPixels(page, points) {
  return page.evaluate((points) => {
    const { stage } = window.__spineViewer || window.__lwpg;
    stage.renderOnce();
    const gl = document.querySelector("#stage-canvas").getContext("webgl");
    return points.map(([x, y]) => {
      const px = new Uint8Array(4);
      gl.readPixels(Math.floor(x * gl.drawingBufferWidth), gl.drawingBufferHeight - 1 - Math.floor(y * gl.drawingBufferHeight), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return [...px];
    });
  }, points);
}

/** In: page and image uv points. Out: stage fractions via the perspective tool's frame.
 * Why: guides store uv on the picture; they must land on the same features. */
async function framePoints(page, uvs) {
  const { frame, w, h } = await page.evaluate(() => {
    const c = window.__spineViewer.activeCanvas;
    return { frame: window.__spineViewer.perspective.frame, w: c.clientWidth, h: c.clientHeight };
  });
  return uvs.map(([u, v]) => {
    const p = uvToCanvas({ u, v }, frame);
    return [p.x / w, p.y / h];
  });
}

const close = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

test("normaliseBackdropAdjust: neutral is null, values are clamped and canonical", () => {
  expect(normaliseBackdropAdjust(null)).toBeNull();
  expect(normaliseBackdropAdjust({ scale: 1, rotation: 360, tint: "#FFFFFF" })).toBeNull();
  expect(normaliseBackdropAdjust({ scale: 50, x: -9, rotation: 270, brightness: "x", tint: "#FF0000", rgb: { g: 3 } })).toEqual({
    tint: "#ff0000", brightness: 1, rgb: { r: 1, g: 2, b: 1 }, scale: 10, x: -2, y: 0, rotation: -90,
  });
});

test("adjusted image backdrop: colour, placement and guides match on the CSS and WebGL paths", async ({ page }) => {
  await bootEditor(page);
  await page.evaluate(async () => {
    const { scenes } = window.__spineViewer;
    const file = await scenes.fileObject();
    const sprites = [{ characterId: "samples/sample.png", x: 0.95, y: 0.95, fw: 0.04, fh: 0.04 }];
    await scenes.addFromFile({ ...file, name: "Adjusted backdrop", background: null, state: { sprites, bg: { mode: "custom", color: "#5078a0" } } });
  });
  await page.waitForFunction(() => window.__spineViewer.players[0]?.skeleton);
  const png = await patternPng(page);
  await page.locator("#background-file").setInputFiles({ name: "pattern.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  expect(await page.evaluate((a) => window.__spineViewer.background.setAdjust(a), ADJUST)).toBe(true);
  await expect.poll(() => page.evaluate(() => !!window.__spineViewer.perspective.frame.sin)).toBe(true);

  const features = await framePoints(page, [[0.25, 0.5], [0.75, 0.5]]);
  const probes = [...features, [0.02, 0.02], [0.98, 0.5]];
  const expected = [tinted(RED), tinted(BLUE), SURROUND, SURROUND];
  await expect.poll(async () => (await stagePixels(page, "#stage-content", probes)).every((c, i) => close(c, expected[i], 6))).toBe(true);
  await expect(page.locator("#stage-content")).toHaveCSS("background-image", "none");
  // Quarter turn clockwise: the red (left) half lies above the blue half.
  expect(features[0][1]).toBeLessThan(features[1][1]);
  expect(features[0][0]).toBeCloseTo(0.6, 2);

  const css = await stagePixels(page, "#stage-content", probes);
  expect(await page.evaluate(() => {
    const v = window.__spineViewer;
    return v.elements.setBlendMode(v.activeId, "screen");
  })).toBe(true);
  await expect.poll(async () => (await glPixels(page, [probes[2]]))[0][3]).toBe(255);
  await expect(page.locator("canvas.bg-image")).toHaveCSS("visibility", "hidden");
  const gl = await glPixels(page, probes);
  gl.forEach((c, i) => expect(close(c.slice(0, 3), css[i], 3), `probe ${i}: gl ${c} css ${css[i]}`).toBe(true));

  const saved = await page.evaluate(async () => (await window.__spineViewer.scenes.fileObject()).state.bg);
  expect(saved.adjust).toEqual(normaliseBackdropAdjust(ADJUST));
  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.background.state.adjust);
  await expect.poll(async () => close((await glPixels(page, [probes[0]]))[0], [...tinted(RED), 255], 6)).toBe(true);

  expect(await page.evaluate(() => window.__spineViewer.background.setAdjust(null))).toBe(true);
  await expect(page.locator("canvas.bg-image")).toHaveCount(0);
  expect((await page.evaluate(async () => (await window.__spineViewer.scenes.fileObject()).state.bg)).adjust).toBeUndefined();
});

test("offline export draws the adjusted backdrop at the same image features", async ({ page, request }, info) => {
  await page.goto("/");
  const png = await patternPng(page);
  const name = `B-033a backdrop ${info.retry}`;
  const scene = { sprites: [], bg: { mode: "image", color: "#5078a0", adjust: ADJUST } };
  const res = await request.post("/api/export", { data: { name, scene, bgFile: { ext: "png", video: false, data: png } } });
  expect(res.ok()).toBe(true);
  const dir = `/.fixtures/exports/${encodeURIComponent(name)}/`;
  await page.route("**/*", (route) => new URL(route.request().url()).pathname.startsWith(dir) ? route.continue() : route.abort());
  await page.goto(`${dir}index.html`);
  await page.waitForFunction(() => window.__lwpg?.ready);
  const { w, h } = await page.evaluate(() => ({ w: document.getElementById("stage").clientWidth, h: document.getElementById("stage").clientHeight }));
  const f = imageFrame(w, h, 400, 200, normaliseBackdropAdjust(ADJUST));
  const probes = [[0.25, 0.5], [0.75, 0.5]].map(([u, v]) => {
    const p = uvToCanvas({ u, v }, f);
    return [p.x / w, p.y / h];
  });
  probes.push([0.02, 0.02]);
  const expected = [tinted(RED), tinted(BLUE), SURROUND];
  await expect.poll(async () => (await stagePixels(page, "#stage", probes)).every((c, i) => close(c, expected[i], 6))).toBe(true);
});
