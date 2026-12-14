/**
 * B-037 auto-match colour (runtime part): backdrop sampling and the tint / grade mapping.
 *
 * INDEX
 *   openScene    import a scene of white PNG sprites over a given backdrop
 *   halvesPng    base64 PNG with a red left half and a blue right half
 *   sampleOf     sampled backdrop colour around one sprite (by list index)
 *   savedSprite  saved settings of one sprite (tint, grade)
 */
import { test, expect } from "playwright/test";
import { bootEditor } from "./helpers.js";
import { averageColour, matchLook, MATCH_GRADE_STRENGTH } from "../../src/runtime/colour-match.js";
import { normaliseGrade } from "../../src/runtime/scene-look.js";
import { sampleArea } from "../../src/runtime/backdrop-sample.js";

const RED = [200, 50, 50];
const BLUE = [50, 80, 200];

/** In: page, sprite records, scene bg. Out: resolves once every sprite is loaded.
 * Why: sampling needs laid-out sprite boxes; the texture itself does not matter. */
async function openScene(page, sprites, bg) {
  await bootEditor(page);
  await page.evaluate(async ({ sprites, bg }) => {
    const { scenes } = window.__spineViewer;
    const file = await scenes.fileObject();
    await scenes.addFromFile({ ...file, name: "Auto match", background: null, state: { sprites, bg } });
  }, { sprites, bg });
  await page.waitForFunction((n) => {
    const { players } = window.__spineViewer;
    return players.length === n && players.every((m) => m.skeleton);
  }, sprites.length);
}

/** In: page. Out: base64 PNG, 200×100, left half RED, right half BLUE.
 * Why: a sprite on one side must sample that side's colour only. */
function halvesPng(page) {
  return page.evaluate(({ RED, BLUE }) => {
    const c = document.createElement("canvas");
    c.width = 200;
    c.height = 100;
    const ctx = c.getContext("2d");
    ctx.fillStyle = `rgb(${RED})`;
    ctx.fillRect(0, 0, 100, 100);
    ctx.fillStyle = `rgb(${BLUE})`;
    ctx.fillRect(100, 0, 100, 100);
    return c.toDataURL().split(",")[1];
  }, { RED, BLUE });
}

/** In: page, sprite index. Out: { r, g, b } or null. */
const sampleOf = (page, i = 0) => page.evaluate((i) => {
  const v = window.__spineViewer;
  return v.elements.backdropColourAround(v.sprites()[i].id);
}, i);

/** In: page, sprite index. Out: saved sprite settings. */
const savedSprite = (page, i = 0) => page.evaluate(async (i) => (await window.__spineViewer.scenes.fileObject()).state.sprites[i], i);

const near = (c, rgb, tol = 2) => [c.r, c.g, c.b].every((v, i) => Math.abs(v - rgb[i]) <= tol);

test("averageColour: alpha-weighted, ignores transparent pixels, honours the rect", () => {
  const px = new Uint8ClampedArray([
    255, 0, 0, 255, /**/ 0, 0, 255, 255,
    0, 255, 0, 0, /**/ 0, 0, 255, 85,
  ]);
  expect(averageColour(px, 2, 2, { left: 0, top: 0, right: 1, bottom: 1 })).toEqual({ r: 255, g: 0, b: 0 });
  expect(averageColour(px, 2, 2, { left: 1, top: 0, right: 2, bottom: 2 })).toEqual({ r: 0, g: 0, b: 255 });
  // Red at weight 255 and blue at 255 + 85 (the transparent green adds nothing).
  expect(averageColour(px, 2, 2)).toEqual({ r: Math.round((255 * 255) / 595), g: 0, b: Math.round((255 * 340) / 595) });
  expect(averageColour(px, 2, 2, { left: 0, top: 1, right: 1, bottom: 2 })).toBeNull();
  expect(averageColour(px, 2, 2, { left: -5, top: -5, right: 9, bottom: 9 })).toEqual(averageColour(px, 2, 2));
  expect(averageColour(new Uint8ClampedArray(0), 0, 0)).toBeNull();
});

test("matchLook: predictable tint and grade; grey, black and white give a neutral grade", () => {
  expect(matchLook({ r: 51, g: 102, b: 153 })).toEqual({ tint: "#ccd9e6", grade: { color: "#55aaff", strength: MATCH_GRADE_STRENGTH } });
  expect(matchLook({ r: 0, g: 0, b: 40 })).toEqual({ tint: "#bfbfc9", grade: { color: "#0000ff", strength: MATCH_GRADE_STRENGTH } });
  for (const [colour, tint] of [[{ r: 0, g: 0, b: 0 }, "#bfbfbf"], [{ r: 3, g: 1, b: 1 }, "#c0c0c0"], [{ r: 128, g: 128, b: 128 }, "#dfdfdf"], [{ r: 255, g: 255, b: 255 }, "#ffffff"]]) {
    const look = matchLook(colour);
    expect(look).toEqual({ tint, grade: { color: "#ffffff", strength: 0 } });
    expect(normaliseGrade(look.grade)).toBeNull(); // grade off, nothing saved
  }
  const look = matchLook({ r: 200, g: 50, b: 50 });
  expect(normaliseGrade(look.grade)).toEqual(look.grade);
  expect(look.tint).toMatch(/^#[\da-f]{6}$/);
});

test("solid colour backdrop: samples the colour and applies the mapped tint and grade once", async ({ page }) => {
  const sprite = { characterId: "samples/sample.png", x: 0.5, y: 0.5, fw: 0.2, fh: 0.2 };
  await openScene(page, [sprite], { mode: "custom", color: "#336699" });
  const colour = await sampleOf(page);
  expect(near(colour, [0x33, 0x66, 0x99]), JSON.stringify(colour)).toBe(true);

  const changed = await page.evaluate(() => window.__spineViewer.elements.autoMatch(window.__spineViewer.activeId));
  expect(changed).toBe(true);
  const expected = matchLook(colour);
  const saved = await savedSprite(page);
  expect(saved.tint).toBe(expected.tint);
  expect(saved.grade).toEqual(expected.grade);
  expect(expected).toEqual({ tint: "#ccd9e6", grade: { color: "#55aaff", strength: MATCH_GRADE_STRENGTH } });
  await expect(page.locator("#tint-color")).toHaveValue(expected.tint);
  // One-shot: a second press on the same backdrop changes nothing.
  expect(await page.evaluate(() => window.__spineViewer.elements.autoMatch(window.__spineViewer.activeId))).toBe(false);
});

test("image backdrop with two halves: each sprite samples its own side, adjusted placement too", async ({ page }) => {
  const sprites = [
    { characterId: "samples/sample.png", x: 0.2, y: 0.5, fw: 0.1, fh: 0.2 },
    { characterId: "samples/sample.png", x: 0.8, y: 0.5, fw: 0.1, fh: 0.2 },
  ];
  await openScene(page, sprites, { mode: "transparent", color: "#000000" });
  const png = await halvesPng(page);
  await page.locator("#background-file").setInputFiles({ name: "halves.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.waitForFunction(() => window.__spineViewer.background.bgMode === "image");
  const left = await sampleOf(page, 0), right = await sampleOf(page, 1);
  expect(near(left, RED), JSON.stringify(left)).toBe(true);
  expect(near(right, BLUE), JSON.stringify(right)).toBe(true);

  // Half turn on the painter path: the halves swap sides.
  expect(await page.evaluate(() => window.__spineViewer.background.setAdjust({ rotation: 180 }))).toBe(true);
  await expect.poll(async () => near((await sampleOf(page, 0)) ?? { r: -9 }, BLUE)).toBe(true);
  expect(near(await sampleOf(page, 1), RED)).toBe(true);

  expect(await page.evaluate(() => window.__spineViewer.elements.autoMatch(window.__spineViewer.sprites()[1].id))).toBe(true);
  expect((await savedSprite(page, 1)).grade).toEqual(matchLook(await sampleOf(page, 1)).grade);
});

test("video backdrop: samples the current frame with the cover crop", async ({ page }) => {
  await openScene(page, [{ characterId: "samples/sample.png", x: 0.3, y: 0.4, fw: 0.2, fh: 0.2 }], { mode: "transparent", color: "#000000" });
  await page.locator("#background-file").setInputFiles("tests/fixtures/media/sample.webm");
  await page.locator("video.bg-video").evaluate(async (video) => {
    if (video.readyState < 2) await new Promise((resolve) => video.addEventListener("loadeddata", resolve, { once: true }));
    video.pause();
    await new Promise((resolve) => {
      video.addEventListener("seeked", resolve, { once: true });
      video.currentTime = video.duration / 3;
    });
  });
  const { rect, w, h } = await page.evaluate(() => {
    const v = window.__spineViewer;
    v.elements.setHidden(v.activeId, true); // the screenshot must show only the backdrop
    v.stage.renderOnce();
    const w = v.activeCanvas.clientWidth, h = v.activeCanvas.clientHeight;
    return { rect: v.players[0].modelRect(w, h), w, h };
  });
  const area = sampleArea(rect, w, h);
  const png = (await page.locator("#stage-content").screenshot()).toString("base64");
  const shown = await page.evaluate(async ({ png, area, w }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const k = image.naturalWidth / w;
    const c = document.createElement("canvas");
    [c.width, c.height] = [image.naturalWidth, image.naturalHeight];
    const ctx = c.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const x = Math.round(area.left * k), y = Math.round(area.top * k);
    const d = ctx.getImageData(x, y, Math.round(area.right * k) - x, Math.round(area.bottom * k) - y).data;
    const sum = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) sum[j] += d[i + j];
    return sum.map((s) => s / (d.length / 4));
  }, { png, area, w });
  const colour = await sampleOf(page);
  expect(near(colour, shown, 6), `${JSON.stringify(colour)} vs ${shown}`).toBe(true);
});

test("transparent backdrop: nothing to sample, nothing changes", async ({ page }) => {
  const sprite = { characterId: "samples/sample.png", x: 0.5, y: 0.5, fw: 0.2, fh: 0.2, tint: "#80c040" };
  await openScene(page, [sprite], { mode: "transparent", color: "#336699" });
  expect(await sampleOf(page)).toBeNull();
  expect(await page.evaluate(() => window.__spineViewer.elements.autoMatch(window.__spineViewer.activeId))).toBe(false);
  const saved = await savedSprite(page);
  expect(saved.tint).toBe("#80c040");
  expect(saved.grade).toBeUndefined();
});
