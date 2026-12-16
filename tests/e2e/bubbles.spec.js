/**
 * Speech bubbles on click: content edited in the asset configurer's Speech bubble
 * menu (B-056), on-stage placement in the inspector, line cycling, persistence, and
 * the exported wallpaper (fonts packaged under fonts/ with their OFL texts).
 *
 * INDEX
 *   liveText / clickActiveSprite   bubble text on the editor stage; click the active sprite
 *   openBubbleMenu / closeConfigurer   the configurer's Speech bubble menu for the active sprite
 *   setBubble                      give the active sprite a bubble through that menu
 *   setZoom / placedBox            B-042 zoom helpers
 */
import { test, expect } from "playwright/test";
import { existsSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { bootEditor, ASSET_VIEW, openMenus } from "./helpers.js";
import { buildPackage } from "../../scripts/export-package.mjs";
import { normaliseBubble, bubbleFontFiles } from "../../src/runtime/bubble-config.js";

/** In: page, scope (editor stage by default, so the configurer's preview bubble never counts; "" on a wallpaper). */
const liveText = (page, scope = "#stage-content ") => page.locator(`${scope}.sb-bubble:not(.sb-out) .sb-text`);

/** In: editor page, optional trigger (locator; default: the sprite panel's Configure asset).
 * Out: locator factory for the menu's controls (`control(name)`) and the menu.
 * Why: B-056 moved the bubble content controls into the configurer opened on the sprite. */
async function openBubbleMenu(page, trigger = page.locator("#asset-configurer-btn")) {
  await trigger.click();
  const menu = page.locator(`${ASSET_VIEW} [data-viewer-tool="bubble"]`);
  await expect(menu).toBeVisible();
  await openMenus(page.locator(ASSET_VIEW), "bubble"); // Q3: starts collapsed
  return { menu, control: (name) => menu.locator(`[data-viewer-bubble-${name}]`) };
}

/** In: editor page. Out: none; the configurer is closed. */
async function closeConfigurer(page) {
  await page.locator("#view-scene").click();
  await expect(page.locator(ASSET_VIEW)).toBeHidden();
}

/** In: editor page, shape and text. Out: none; the active sprite has that bubble, configurer closed. */
async function setBubble(page, shape, text) {
  const { control } = await openBubbleMenu(page);
  await control("shape").selectOption(shape);
  await control("lines").fill(text);
  await closeConfigurer(page);
}

async function clickActiveSprite(page) {
  const c = await page.evaluate(() => window.__spineViewer.activeCenter);
  const box = await page.locator("#stage-canvas").boundingBox();
  await page.mouse.click(box.x + c.x, box.y + c.y);
}

/** In: editor page. Out: none; the active sprite's bubble element is selected (bubble panel shown).
 * Why: B-056 placement lives in the bubble panel; setup goes through the test hook
 *   (bubble-panel.spec.js covers the real row and stage selection). */
async function selectBubble(page) {
  expect(await page.evaluate(() => window.__spineViewer.bubbles.select(window.__spineViewer.activeId))).toBe(true);
  await expect(page.locator("#bubble-panel")).toBeVisible();
}

test("bubble config is normalised and only themed fonts are requested", () => {
  expect(normaliseBubble({ shape: "nope", lines: ["x"] })).toBeNull();
  expect(normaliseBubble({ shape: "speech", lines: ["  hi  ", "", 3], theme: "??", seconds: -1 })).toEqual({
    lines: ["hi", "3"], shape: "speech", theme: "comic", order: "cycle", size: "m", seconds: 0, place: null, bone: "",
  });
  expect(normaliseBubble({ shape: "box", place: { body: { u: 0.5, v: -9 }, tip: { u: "x" } } }).place)
    .toEqual({ body: { u: 0.5, v: -3 }, tip: null });
  const files = (sprites) => bubbleFontFiles(sprites).map((f) => f.file).sort();
  expect(files([{ bubble: { shape: "box", theme: "vn", lines: ["a"] } }])).toEqual([]);
  expect(files([{ bubble: { shape: "box", theme: "pixel", lines: [] } }])).toEqual([]);
  expect(files([{ bubble: { shape: "sfx", theme: "pixel", lines: ["POW"] } }, { bubble: { shape: "speech", lines: ["a"] } }]))
    .toEqual(["Bangers-Regular.woff2", "ComicNeue-Bold.woff2", "PressStart2P-Regular.woff2", "VT323-Regular.woff2"]);
});

test("a clicked sprite shows its bubble lines in turn and keeps them after reload", async ({ page }) => {
  await bootEditor(page);
  await expect(page.locator("#bubble-section")).toBeHidden(); // placement only shows with a bubble
  let { menu, control } = await openBubbleMenu(page);
  await expect(control("theme")).toBeHidden();
  await control("shape").selectOption("thought");
  // Picking a shape fills in a sample line and previews it in the configurer.
  await expect(control("lines")).toHaveValue("Hmm…");
  const previewText = page.locator(`${ASSET_VIEW} .sb-bubble:not(.sb-out) .sb-text`);
  await expect(previewText).toHaveText("Hmm…");
  await expect(page.locator(`${ASSET_VIEW} .sb-bubble.sb-shape-thought svg path`).first()).toBeVisible();
  await control("theme").selectOption("pixel");
  await control("lines").fill("First line\nSecond line");
  await closeConfigurer(page);
  await expect(page.locator("#bubble-section")).toBeHidden(); // the sprite is selected, not its bubble
  await selectBubble(page);
  await expect(page.locator("#bubble-section")).toBeVisible();

  for (const expected of ["First line", "Second line", "First line"]) {
    await clickActiveSprite(page);
    await expect(liveText(page)).toHaveText(expected);
  }
  await expect(page.locator("#stage-content .sb-bubble.sb-theme-pixel svg")).toHaveAttribute("shape-rendering", "crispEdges");

  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton);
  const saved = await page.evaluate(() => window.__spineViewer.sprites()[0].bubble);
  expect(saved).toMatchObject({ shape: "thought", theme: "pixel", lines: ["First line", "Second line"] });
  ({ menu, control } = await openBubbleMenu(page));
  await expect(control("shape")).toHaveValue("thought");
  await expect(control("lines")).toHaveValue("First line\nSecond line");

  await control("shape").selectOption("");
  await expect(control("theme")).toBeHidden();
  await expect(menu).toBeVisible();
  await closeConfigurer(page);
  expect(await page.evaluate(() => window.__spineViewer.sprites()[0].bubble)).toBeNull();
  await expect(page.locator("#bubble-section")).toBeHidden();
  await clickActiveSprite(page);
  await page.waitForTimeout(300);
  await expect(liveText(page)).toHaveCount(0);
});

test("a bubble is dragged into place relative to its sprite and follows it", async ({ page }) => {
  await bootEditor(page);
  await setBubble(page, "speech", "Over here");
  await selectBubble(page);
  await expect(page.locator("#bubble-place-reset")).toBeDisabled();
  await page.click("#bubble-place");
  const body = page.locator(".sb-handle-body");
  const tip = page.locator(".sb-handle-tip");
  await expect(body).toBeVisible();
  await expect(tip).toBeVisible();

  const id = await page.evaluate(() => window.__spineViewer.activeId);
  const layout = () => page.evaluate((key) => window.__spineViewer.bubbleBox(key), id);
  const rect = () => page.evaluate(() => {
    const c = document.querySelector("#stage-canvas");
    return window.__spineViewer.player.modelRect(c.clientWidth, c.clientHeight);
  });
  const drag = async (locator, dx, dy) => {
    const b = await locator.boundingBox();
    const x = b.x + b.width / 2;
    const y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx / 2, y + dy / 2);
    await page.mouse.move(x + dx, y + dy);
    await page.mouse.up();
  };

  const r = await rect();
  // Put the bubble left of the sprite and the tail on its middle.
  await drag(body, (r.left - 40) - ((await layout()).x), (r.top + 60) - (await layout()).y);
  const mid = { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  const t0 = (await layout()).tip;
  await drag(tip, mid.x - t0.x, mid.y - t0.y);
  await expect.poll(async () => Math.round((await layout()).tip.x)).toBe(Math.round(mid.x));
  const saved = await page.evaluate(() => window.__spineViewer.sprites()[0].bubble.place);
  expect(saved.tip.u).toBeCloseTo(0.5, 1);
  expect(saved.tip.v).toBeCloseTo(0.5, 1);
  expect(saved.body.u).toBeLessThan(0);
  await expect(page.locator("#bubble-place-reset")).toBeEnabled();
  await page.click("#bubble-place");
  await expect(body).toHaveCount(0);

  // The saved spot is relative to the sprite: move the sprite, then click it.
  const before = await rect();
  await page.evaluate(() => {
    const s = window.__spineViewer.player;
    s.layoutConfig.x += 0.1;
    window.__spineViewer.stage.resize();
  });
  const after = await rect();
  expect(after.left - before.left).toBeGreaterThan(50);
  const c = await page.evaluate(() => window.__spineViewer.activeCenter);
  const box = await page.locator("#stage-canvas").boundingBox();
  await page.mouse.click(box.x + c.x, box.y + c.y);
  await expect(liveText(page)).toHaveText("Over here");
  const shown = await layout();
  expect(shown.tip.x).toBeCloseTo((after.left + after.right) / 2, 0);
  expect(shown.tip.y).toBeCloseTo((after.top + after.bottom) / 2, 0);

  // Mirroring flips the placement with the sprite.
  await page.locator("#mirror-check").check();
  await expect.poll(async () => (await layout())?.x > (await rect()).right).toBe(true);

  // Spine sprites can follow a bone (chosen in the configurer); the placement is kept.
  const { control } = await openBubbleMenu(page);
  const bones = await control("bone").locator("option").allTextContents();
  expect(bones.length).toBeGreaterThan(1);
  await control("bone").selectOption({ index: bones.length - 1 });
  await closeConfigurer(page);
  const anchored = await page.evaluate(() => window.__spineViewer.sprites()[0].bubble);
  expect(anchored.bone.length).toBeGreaterThan(0);
  expect(anchored.place.tip.u).toBeCloseTo(0.5, 1);

  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton);
  const reloaded = await page.evaluate(() => window.__spineViewer.sprites()[0].bubble);
  expect(reloaded.place.tip.u).toBeCloseTo(0.5, 1);
  expect(reloaded.bone.length).toBeGreaterThan(0);
  await selectBubble(page);
  await page.click("#bubble-place-reset");
  expect(await page.evaluate(() => window.__spineViewer.sprites()[0].bubble.place)).toBeNull();
});

/** In: page, zoom percentage.
 * Out: promise resolved once the zoom field's change event has been handled.
 * Why: B-042 checks bubbles under the editor's CSS view zoom (src/editor/view-zoom/). */
async function setZoom(page, percent) {
  await page.evaluate((p) => {
    const field = document.getElementById("zoom-input");
    field.value = String(p);
    field.dispatchEvent(new Event("change"));
  }, percent);
}

/** In: page, sprite id.
 * Out: the bubble box after "Position on stage" is switched on (handles shown).
 * Why: placing mode re-shows the bubble, so it is measured at the current zoom. */
async function placedBox(page, id) {
  if ((await page.evaluate(() => window.__spineViewer.bubbles.selected)) === null) await selectBubble(page);
  await page.click("#bubble-place");
  await expect(page.locator(".sb-handle-body")).toBeVisible();
  return page.evaluate((key) => window.__spineViewer.bubbleBox(key), id);
}

test("B-056: a bubble being positioned shows the settings changed in the configurer", async ({ page }) => {
  await bootEditor(page);
  await setBubble(page, "speech", "Before");
  await selectBubble(page);
  await page.click("#bubble-place");
  await expect(page.locator(".sb-handle-body")).toBeVisible();
  await expect(liveText(page)).toHaveText("Before");
  // The sprite panel (Configure asset) is hidden while the bubble is selected; the
  // sprite's layer row opens the same configurer without changing the selection.
  const id = await page.evaluate(() => window.__spineViewer.activeId);
  const { control } = await openBubbleMenu(page, page.locator(`.element-item[data-sprite-id="${id}"] .element-edit`).first());
  await control("lines").fill("After");
  await control("theme").selectOption("pixel");
  await closeConfigurer(page);
  await expect(page.locator("#bubble-place")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".sb-handle-body")).toBeVisible();
  await expect(liveText(page)).toHaveText("After");
  await expect(page.locator("#stage-content .sb-bubble.sb-theme-pixel:not(.sb-out)")).toHaveCount(1);
});

test("bubbles keep their size and drag in stage px while the view is zoomed (B-042)", async ({ page }) => {
  await bootEditor(page);
  await setBubble(page, "speech", "A line long enough to wrap inside the bubble at least once");
  const id = await page.evaluate(() => window.__spineViewer.activeId);
  const atFit = await placedBox(page, id);
  await page.click("#bubble-place");
  await expect(page.locator(".sb-handle-body")).toHaveCount(0);

  await setZoom(page, 200);
  await expect.poll(() => page.evaluate(() => {
    const c = document.getElementById("stage-canvas");
    return c.getBoundingClientRect().width / c.clientWidth;
  })).toBeCloseTo(2, 2);
  const zoomed = await placedBox(page, id);
  expect(Math.abs(zoomed.hx - atFit.hx)).toBeLessThanOrEqual(1);
  expect(Math.abs(zoomed.hy - atFit.hy)).toBeLessThanOrEqual(1);

  // 40 screen px at 200% are 20 stage px; drag towards the middle so nothing clamps.
  const body = page.locator(".sb-handle-body");
  await body.scrollIntoViewIfNeeded();
  const W = await page.evaluate(() => document.getElementById("stage-canvas").clientWidth);
  const dx = zoomed.x < W / 2 ? 40 : -40;
  const b = await body.boundingBox();
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y);
  await page.mouse.move(x + dx, y);
  await page.mouse.up();
  const moved = async () => (await page.evaluate((key) => window.__spineViewer.bubbleBox(key), id)).x - zoomed.x;
  await expect.poll(moved).not.toBe(0);
  expect(Math.abs((await moved()) - dx / 2)).toBeLessThanOrEqual(1);
});

test("exported wallpapers package bubble fonts and show the bubble on click", async ({ page, request }, testInfo) => {
  const manifest = await (await request.get("/api/manifest")).json();
  const hero = manifest.characters.find((c) => c.id === "hero40");
  expect(hero).toBeDefined();
  const opts = { contentDir: join(process.cwd(), ".fixtures", "library"), exportDir: testInfo.outputPath("exports") };
  const sprite = { characterId: hero.id, x: 0.5, y: 0.6, fw: 0.3, fh: 0.5 };
  const plain = await buildPackage({ ...opts, name: "No bubble", scene: { sprites: [sprite] } });
  expect(existsSync(join(plain.folder, "fonts"))).toBe(false);

  const pkg = await buildPackage({
    ...opts,
    name: "Comic bubble",
    scene: { sprites: [{ ...sprite, bubble: { shape: "shout", theme: "comic", lines: ["Over here!"] } }] },
  });
  expect(readdirSync(join(pkg.folder, "fonts")).sort()).toEqual([
    "Bangers-Regular.woff2", "ComicNeue-Bold.woff2", "OFL-Bangers.txt", "OFL-ComicNeue.txt",
  ]);

  const fonts = [];
  page.on("request", (req) => { if (req.url().includes(".woff2")) fonts.push(req.url()); });
  const served = relative(process.cwd(), join(pkg.folder, "index.html")).split("\\").join("/");
  await page.goto(`/${served.split("/").map(encodeURIComponent).join("/")}`);
  await page.waitForFunction(() => window.__lwpg?.ready && window.__lwpg.stage.drawOrder()[0]?.skeleton);
  await page.waitForTimeout(300);
  const box = await page.locator("#stage-canvas").boundingBox();
  const rect = await page.evaluate(() => {
    const c = document.getElementById("stage-canvas");
    return window.__lwpg.stage.drawOrder()[0].modelRect(c.clientWidth, c.clientHeight);
  });
  await page.mouse.click(box.x + (rect.left + rect.right) / 2, box.y + (rect.top + rect.bottom) / 2);
  await expect(liveText(page, "")).toHaveText("Over here!");
  expect(fonts.some((url) => url.includes("/fonts/Bangers-Regular.woff2"))).toBe(true);
});
