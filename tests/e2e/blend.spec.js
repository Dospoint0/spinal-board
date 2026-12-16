/**
 * B-032a: check blend math in the actual editor framebuffer.
 * INDEX
 *   openBlendScene   import a scene of solid test swatches over a backdrop
 *   rgbaAt           read a premultiplied WebGL pixel in stage coordinates
 *   screenshotPixels sample the painted CSS backdrop through a stage screenshot
 *   settledScreenshotPixels  screenshotPixels once two samples in a row agree
 *   freezeVideoFrame pause the backdrop video at a fixed frame and wait until it is presented
 *   setBlend         change the current sprite through the runtime test hook
 */
import { test, expect } from "playwright/test";
import { bootEditor } from "./helpers.js";

const BACKDROP = "#5078a0";
const SPRITE = { characterId: "samples/sample.png", x: 0.5, y: 0.5, fw: 0.30, fh: 0.30, tint: "#80c040" };

/** In: editor page, scene name, sprite records and background settings.
 * Out: resolves after every sprite in this scene is loaded.
 * Why: use an opaque white texture so tint and blending have known inputs. */
async function openBlendScene(page, name, sprites, bg = { mode: "custom", color: BACKDROP }) {
  const encoded = await page.evaluate(() => {
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    return c.toDataURL().split(",")[1];
  });
  await page.route("**/sample.png", (route) => route.fulfill({ contentType: "image/png", body: Buffer.from(encoded, "base64") }));
  await bootEditor(page);
  await page.evaluate(async ({ name, sprites, bg }) => {
    const { scenes } = window.__spineViewer;
    const file = await scenes.fileObject();
    await scenes.addFromFile({ ...file, name, background: null, state: { sprites, bg } });
  }, { name, sprites, bg });
  await page.waitForFunction((count) => {
    const { players } = window.__spineViewer;
    return players.length === count && players.every((model) => model.skeleton);
  }, sprites.length);
}

/** In: page and stage fractions x, y from the top-left.
 * Out: [r,g,b,a] read from WebGL after drawing synchronously.
 * Why: framebuffer pixels distinguish a WebGL backdrop from the CSS layer behind it. */
function rgbaAt(page, x, y) {
  return page.evaluate(({ x, y }) => {
    const { stage } = window.__spineViewer || window.__lwpg;
    stage.renderOnce();
    const gl = document.querySelector("#stage-canvas").getContext("webgl");
    const pixel = new Uint8Array(4);
    gl.readPixels(Math.floor(x * gl.drawingBufferWidth), gl.drawingBufferHeight - 1 - Math.floor(y * gl.drawingBufferHeight), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return [...pixel];
  }, { x, y });
}

const PROBES = [[0.10, 0.14], [0.27, 0.23], [0.86, 0.22], [0.12, 0.78], [0.88, 0.83]];

/** In: editor page. Out: RGBA screenshot samples away from the sprite.
 * Why: computed styles alone cannot verify the browser's painted cover crop. */
async function screenshotPixels(page) {
  const screenshot = await page.locator("#stage-content").screenshot();
  return page.evaluate(async ({ png, points }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const c = document.createElement("canvas");
    c.width = image.naturalWidth;
    c.height = image.naturalHeight;
    const ctx = c.getContext("2d");
    ctx.drawImage(image, 0, 0);
    return points.map(([x, y]) => [...ctx.getImageData(Math.floor(x * c.width), Math.floor(y * c.height), 1, 1).data]);
  }, { png: screenshot.toString("base64"), points: PROBES });
}

/** In: editor page. Out: screenshotPixels once two samples 250 ms apart agree (up to 20 tries).
 * Why: a video frame reported presented by requestVideoFrameCallback can still be missing from
 * the next stage screenshot under load (B-091); the stale frame clears within ~100 ms. */
async function settledScreenshotPixels(page) {
  let previous = await screenshotPixels(page);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await page.waitForTimeout(250);
    const next = await screenshotPixels(page);
    if (JSON.stringify(next) === JSON.stringify(previous)) return next;
    previous = next;
  }
  return previous;
}

/** In: the backdrop <video> element (runs in the page via locator.evaluate).
 * Out: resolves once the video is paused at duration / 3 AND that frame is on screen.
 * Why: `seeked` can fire before the compositor presents the new frame (B-091); a screenshot
 * taken then shows an older frame than the one WebGL uploads. The 0.1 s window is one frame
 * of tests/fixtures/media/sample.webm (10 fps). */
async function freezeVideoFrame(video) {
  if (video.readyState < 2) await new Promise((resolve) => video.addEventListener("loadeddata", resolve, { once: true }));
  video.pause();
  const target = video.duration / 3;
  const presented = new Promise((resolve) => {
    const check = (now, meta) => (meta.mediaTime <= target + 1e-3 && target - meta.mediaTime < 0.1 ? resolve() : video.requestVideoFrameCallback(check));
    video.requestVideoFrameCallback(check);
  });
  const seeked = new Promise((resolve) => video.addEventListener("seeked", resolve, { once: true }));
  video.currentTime = target;
  await Promise.all([seeked, presented]);
  video.dataset.probeTime = video.currentTime;
}

/** In: editor page and requested mode. Out: whether it changed.
 * Why: exercise the same setter the future inspector uses. */
function setBlend(page, mode) {
  return page.evaluate((value) => {
    const { activeId, elements, stage } = window.__spineViewer;
    const changed = elements.setBlendMode(activeId, value);
    stage.renderOnce();
    return changed;
  }, mode);
}

for (const [mode, pixel] of [
  ["normal", [128, 192, 64, 255]],
  ["multiply", [40, 90, 40, 255]],
  ["screen", [168, 222, 184, 255]],
  ["additive", [208, 255, 224, 255]],
]) {
  test(`${mode} produces the expected sprite colour and backdrop path`, async ({ page }) => {
    await openBlendScene(page, `Blend ${mode}`, [{ ...SPRITE, blendMode: mode }]);
    const expectedBackground = mode === "normal" ? [0, 0, 0, 0] : [80, 120, 160, 255];
    await expect.poll(async () => Math.max(...(await rgbaAt(page, 0.5, 0.5)).map((value, i) => Math.abs(value - pixel[i]))), { timeout: 2200 }).toBeLessThanOrEqual(1);
    expect(await rgbaAt(page, 0.05, 0.05)).toEqual(expectedBackground);
  });
}

test("multiply composites the whole partially transparent sprite over another sprite", async ({ page }) => {
  await openBlendScene(page, "Translucent multiply", [
    { ...SPRITE, tint: "#ff0000", opacity: 0.5 },
    { ...SPRITE, tint: "#00ff00", opacity: 0.5, blendMode: "multiply" },
  ], { mode: "transparent", color: "#000000" });
  // Each transparent-only contribution is 0.5 × (1 − 0.5); red × green is black.
  const result = await rgbaAt(page, 0.5, 0.5);
  for (const [i, expected] of [64, 64, 0, 191].entries()) expect(Math.abs(result[i] - expected)).toBeLessThanOrEqual(1);
});

test("Normal sprites above a blended sprite still use normal compositing", async ({ page }) => {
  await openBlendScene(page, "Normal above multiply", [
    { ...SPRITE, blendMode: "multiply" },
    { ...SPRITE, tint: "#ff0000", opacity: 0.5 },
  ]);
  const result = await rgbaAt(page, 0.5, 0.5);
  for (const [i, expected] of [148, 45, 20, 255].entries()) expect(Math.abs(result[i] - expected)).toBeLessThanOrEqual(1);
});

for (const kind of ["image", "video"]) {
  test(`${kind} backdrop keeps the CSS cover framing when the stage switches to WebGL and back`, async ({ page }) => {
    await openBlendScene(page, `Backdrop ${kind}`, [SPRITE]);
    const stage = page.locator("#stage-content");
    const input = page.locator("#background-file");
    if (kind === "image") {
      const png = await page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 540;
        c.height = 100;
        const ctx = c.getContext("2d");
        for (let y = 0; y < c.height; y += 50) {
          for (let x = 0; x < c.width; x += 10) {
            ctx.fillStyle = `rgb(${x % 253}, ${y ? 215 : 30}, ${255 - x % 251})`;
            ctx.fillRect(x, y, 10, 50);
          }
        }
        return c.toDataURL().split(",")[1];
      });
      await input.setInputFiles({ name: "pattern.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
      await stage.evaluate(async (el) => {
        const image = new Image();
        image.src = el.style.backgroundImage.slice(5, -2);
        await image.decode();
      });
    } else {
      await input.setInputFiles("tests/fixtures/media/sample.webm");
      await stage.locator("video.bg-video").evaluate(freezeVideoFrame);
    }
    const cssBefore = await settledScreenshotPixels(page);
    expect(new Set(cssBefore.map((rgba) => rgba.join(","))).size).toBeGreaterThan(1);
    expect(await rgbaAt(page, ...PROBES[0])).toEqual([0, 0, 0, 0]);
    expect(await setBlend(page, "screen")).toBe(true);
    await expect.poll(async () => (await rgbaAt(page, ...PROBES[0]))[3]).toBe(255);
    if (kind === "image") await expect(stage).toHaveCSS("background-image", "none");
    else await expect(stage.locator("video.bg-video")).toHaveCSS("visibility", "hidden");
    for (const [i, point] of PROBES.entries()) {
      const gl = await rgbaAt(page, ...point);
      const difference = Math.max(...gl.map((value, c) => Math.abs(value - cssBefore[i][c])));
      expect(difference, `${kind} cover at ${point}`).toBeLessThanOrEqual(kind === "video" ? 8 : 3);
    }
    const saved = await page.evaluate(async () => (await window.__spineViewer.scenes.fileObject()).state.sprites[0]);
    expect(saved.blendMode).toBe("screen");
    expect(await setBlend(page, "normal")).toBe(true);
    expect(await rgbaAt(page, ...PROBES[0])).toEqual([0, 0, 0, 0]);
    expect(await settledScreenshotPixels(page)).toEqual(cssBefore);
    if (kind === "video") {
      const reused = await stage.locator("video.bg-video").evaluate((video) => video.dataset.probeTime === String(video.currentTime));
      expect(reused).toBe(true);
    }
  });
}

test("offline export uses WebGL backdrop and saved blend modes", async ({ page, request }, info) => {
  const name = `B-032a blend ${info.retry}`;
  const response = await request.post("/api/export", { data: {
    name, scene: { sprites: [{ ...SPRITE, blendMode: "multiply" }], bg: { mode: "custom", color: BACKDROP } },
  } });
  expect(response.ok()).toBe(true);
  const dir = `/.fixtures/exports/${encodeURIComponent(name)}/`;
  await page.route("**/*", (route) => new URL(route.request().url()).pathname.startsWith(dir) ? route.continue() : route.abort());
  await page.goto(`${dir}index.html`);
  await page.waitForFunction(() => window.__lwpg?.ready);
  expect(await rgbaAt(page, 0.05, 0.05)).toEqual([80, 120, 160, 255]);
  expect(await page.evaluate(() => window.__lwpg.stage.drawOrder()[0].blendMode)).toBe("multiply");
});
