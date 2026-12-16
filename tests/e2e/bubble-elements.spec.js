/**
 * B-056 speech-bubble elements in the runtime: per-bubble look (fill colour, opacity, free
 * scale), own eye/lock, the element list and its event, pinning for Edit mode, the stage hit
 * test and stage placement, persistence through reload, and the exported package (look
 * applied, eye/lock ignored).
 *
 * INDEX
 *   scene / addBubble        run code on the editor's SceneController; give the active sprite a bubble
 *   bubbleEl                 locator of a sprite's bubble on the editor stage
 *   exportedBubble           build a package for a bubble config, click its sprite, read the bubble
 */
import { test, expect } from "playwright/test";
import { join, relative } from "node:path";
import { bootEditor } from "./helpers.js";
import { buildPackage } from "../../scripts/export-package.mjs";
import { normaliseBubble, withKeptBubbleFields, BUBBLE_SCALE_RANGE } from "../../src/runtime/bubble-config.js";

/** In: editor page, function (scene, id, arg) run in the page, optional arg. Out: its result. */
const scene = (page, fn, arg) =>
  page.evaluate(([src, a]) => {
    const s = window.__spineViewer.scene;
    return new Function("scene", "id", "arg", `return (${src})(scene, id, arg);`)(s, s.activeSpriteId, a);
  }, [fn.toString(), arg ?? null]);

/** In: editor page, extra bubble fields. Out: the active sprite id; it has a two-line speech bubble. */
const addBubble = (page, extra = {}) =>
  scene(page, (s, id, more) => {
    s.setSpriteBubble(id, { shape: "speech", theme: "comic", lines: ["One", "Two"], ...more });
    return id;
  }, extra);

/** In: editor page, sprite id. Out: locator of that sprite's (current) bubble on the editor stage. */
const bubbleEl = (page, id) => page.locator(`#stage-content .sb-bubble[data-key="${id}"]:not(.sb-out)`);

test("bubble look and flags are validated, omitted at defaults and kept by content edits", () => {
  const base = { shape: "speech", lines: ["a"] };
  expect(normaliseBubble({ ...base, colour: "#ABCDEF", opacity: 0.4, scale: 2, hidden: true, locked: true }))
    .toMatchObject({ colour: "#abcdef", opacity: 0.4, scale: 2, hidden: true, locked: true });
  const defaults = normaliseBubble({ ...base, colour: "red", opacity: 1, scale: 1, hidden: "yes", locked: 1 });
  for (const key of ["colour", "opacity", "scale", "hidden", "locked"]) expect(defaults).not.toHaveProperty(key);
  expect(normaliseBubble({ ...base, opacity: "", scale: -3 })).not.toHaveProperty("opacity");
  expect(normaliseBubble({ ...base, opacity: 7, scale: 99 })).toMatchObject({ scale: BUBBLE_SCALE_RANGE.max });
  expect(normaliseBubble({ ...base, opacity: 7 })).not.toHaveProperty("opacity"); // clamped to 1 = default
  expect(normaliseBubble({ ...base, opacity: -1 }).opacity).toBe(0);
  const previous = normaliseBubble({ ...base, colour: "#112233", hidden: true });
  expect(normaliseBubble(withKeptBubbleFields({ ...base, lines: ["b"] }, previous))).toMatchObject({ lines: ["b"], colour: "#112233", hidden: true });
  expect(normaliseBubble(withKeptBubbleFields({ ...base, colour: null }, previous))).not.toHaveProperty("colour");
  expect(withKeptBubbleFields(null, previous)).toBeNull();
});

test("bubble elements: list, event, look setter, eye/lock and persistence", async ({ page }) => {
  await bootEditor(page);
  await page.evaluate(() => {
    window.__bubbleEvents = 0;
    window.__spineViewer.scene.on("bubbleElementsChanged", () => window.__bubbleEvents++);
  });
  const events = () => page.evaluate(() => window.__bubbleEvents);
  expect(await scene(page, (s) => s.bubbleElements())).toEqual([]);
  const id = await addBubble(page);
  expect(await events()).toBe(1);
  expect(await scene(page, (s) => s.bubbleElements())).toEqual([{
    spriteId: id, layer: await scene(page, (s, i) => s.sprites.get(i).layer), hidden: false, locked: false,
    visible: true, colour: null, opacity: 1, scale: 1, place: null,
  }]);

  // Look: valid partial updates change; invalid values or no change are refused.
  expect(await scene(page, (s, i) => s.setSpriteBubbleLook(i, { colour: "#FF0000", opacity: 0.5 }))).toBe(true);
  expect(await scene(page, (s, i) => s.setSpriteBubbleLook(i, { scale: 1.5 }))).toBe(true);
  expect(await scene(page, (s, i) => s.setSpriteBubbleLook(i, { scale: 1.5 }))).toBe(false);
  expect(await scene(page, (s, i) => s.setSpriteBubbleLook(i, { opacity: "x" }))).toBe(false);
  expect(await scene(page, (s, i) => s.setSpriteBubbleLook(i, { colour: "blue", scale: 3 }))).toBe(false);
  expect(await scene(page, (s) => s.setSpriteBubbleLook("nope", { scale: 2 }))).toBe(false);
  expect(await events()).toBe(3);
  // Flags.
  expect(await scene(page, (s, i) => s.setBubbleHidden(i, true))).toBe(true);
  expect(await scene(page, (s, i) => s.setBubbleHidden(i, true))).toBe(false);
  expect(await scene(page, (s, i) => s.setBubbleLocked(i, true))).toBe(true);
  expect(await events()).toBe(5);
  expect((await scene(page, (s) => s.bubbleElements()))[0])
    .toMatchObject({ hidden: true, locked: true, visible: false, colour: "#ff0000", opacity: 0.5, scale: 1.5 });

  // A content edit without look/flag fields (the configurer's shape) keeps them.
  await scene(page, (s, i) => s.setSpriteBubble(i, { shape: "box", theme: "vn", lines: ["New"], order: "cycle", size: "l", seconds: 0, place: null, bone: "" }));
  expect(await scene(page, (s, i) => s.sprites.get(i).bubble))
    .toMatchObject({ shape: "box", lines: ["New"], colour: "#ff0000", opacity: 0.5, scale: 1.5, hidden: true, locked: true });

  // Saved with the sprite and restored on reload.
  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton);
  expect((await scene(page, (s) => s.bubbleElements()))[0])
    .toMatchObject({ hidden: true, locked: true, colour: "#ff0000", opacity: 0.5, scale: 1.5 });

  // Colour null goes back to the theme fill; removing the bubble removes the element.
  expect(await scene(page, (s, i) => s.setSpriteBubbleLook(i, { colour: null }))).toBe(true);
  expect(await scene(page, (s, i) => s.sprites.get(i).bubble)).not.toHaveProperty("colour");
  await scene(page, (s, i) => s.setSpriteBubble(i, null));
  expect(await scene(page, (s) => s.bubbleElements())).toEqual([]);
});

test("pinned bubbles render the look, hide with their eye or sprite, and are hit-tested", async ({ page }) => {
  await bootEditor(page);
  const id = await addBubble(page);
  await scene(page, (s) => s.pinBubbleElements(true));
  await expect(bubbleEl(page, id)).toHaveCount(1);
  const box = () => scene(page, (s, i) => s.bubbleBox(i));
  await expect.poll(box).not.toBeNull();
  const plain = await box();
  await expect(bubbleEl(page, id).locator("svg path").first()).toHaveAttribute("fill", "#ffffff");

  // Look: fill colour, whole-bubble opacity, free scale, re-drawn in place while pinned.
  await scene(page, (s, i) => s.setSpriteBubbleLook(i, { colour: "#3366cc", opacity: 0.4, scale: 2 }));
  await expect(bubbleEl(page, id).locator("svg path").first()).toHaveAttribute("fill", "#3366cc");
  await expect(bubbleEl(page, id)).toHaveCSS("filter", "opacity(0.4)");
  await expect.poll(async () => (await box()).hx / plain.hx).toBeGreaterThan(1.7);
  expect((await box()).hx / plain.hx).toBeLessThan(2.3);
  await page.waitForTimeout(400);
  await expect(bubbleEl(page, id)).toHaveCount(1); // pinned: no timeout

  // Hit test in stage px, skipping locked and hidden bubbles.
  const b = await box();
  expect(await scene(page, (s, _i, p) => s.bubbleAtPoint(p.x, p.y), b)).toBe(id);
  expect(await scene(page, (s, _i, p) => s.bubbleAtPoint(p.x + p.hx + 5, p.y), b)).toBeNull();
  await scene(page, (s, i) => s.setBubbleLocked(i, true));
  expect(await scene(page, (s, _i, p) => s.bubbleAtPoint(p.x, p.y), b)).toBeNull();
  await scene(page, (s, i) => s.setBubbleLocked(i, false));
  await scene(page, (s, i) => s.setBubbleHidden(i, true));
  await expect(bubbleEl(page, id)).toHaveCount(0);
  expect(await scene(page, (s, _i, p) => s.bubbleAtPoint(p.x, p.y), b)).toBeNull();
  expect(await scene(page, (s, i) => s.showSpriteBubble(s.sprites.get(i)))).toBeNull();
  await scene(page, (s, i) => s.setBubbleHidden(i, false));
  await expect(bubbleEl(page, id)).toHaveCount(1);

  // The sprite's own hidden flag (and group flags) hide its bubble too.
  await scene(page, (s, i) => s.setSpriteHidden(i, true));
  await expect(bubbleEl(page, id)).toHaveCount(0);
  expect((await scene(page, (s) => s.bubbleElements()))[0]).toMatchObject({ hidden: false, visible: false });
  await scene(page, (s, i) => s.setSpriteHidden(i, false));
  await expect(bubbleEl(page, id)).toHaveCount(1);
  await scene(page, (s, i) => s.setLayerHidden(s.sprites.get(i).layer, true));
  await expect(bubbleEl(page, id)).toHaveCount(0);
  await scene(page, (s, i) => s.setLayerHidden(s.sprites.get(i).layer, false));
  await expect(bubbleEl(page, id)).toHaveCount(1);

  // Unpinning removes it.
  await scene(page, (s) => s.pinBubbleElements(false));
  await expect(bubbleEl(page, id)).toHaveCount(0);
});

test("B-089: Overlays eye, lock and only reach bubbles; the sprite's own flags still hide its bubble", async ({ page }) => {
  await bootEditor(page);
  const id = await addBubble(page);
  await scene(page, (s) => s.pinBubbleElements(true));
  await expect(bubbleEl(page, id)).toHaveCount(1);
  const box = () => scene(page, (s, i) => s.bubbleBox(i));
  await expect.poll(box).not.toBeNull();
  const b = await box();
  const element = async () => (await scene(page, (s) => s.bubbleElements()))[0];
  const spriteHidden = () => scene(page, (s, i) => s.sprites.get(i).model.hidden);

  // Overlays eye: every bubble goes, the sprite stays; own flags unchanged.
  expect(await scene(page, (s) => s.setCategoryHidden("overlays", true))).toBe(true);
  await expect(bubbleEl(page, id)).toHaveCount(0);
  expect(await element()).toMatchObject({ hidden: false, visible: false });
  expect(await spriteHidden()).toBe(false);
  expect(await scene(page, (s, i) => s.showSpriteBubble(s.sprites.get(i)))).toBeNull();
  await scene(page, (s) => s.setCategoryHidden("overlays", false));
  await expect(bubbleEl(page, id)).toHaveCount(1);
  expect((await element()).visible).toBe(true);

  // Overlays lock: no pick, no place, no "Position on stage" drag; own lock unchanged.
  await scene(page, (s) => s.setCategoryLocked("overlays", true));
  expect(await scene(page, (s, _i, p) => s.bubbleAtPoint(p.x, p.y), b)).toBeNull();
  expect(await scene(page, (s, i, p) => s.setBubblePlace(i, { body: { x: p.x + 20, y: p.y } }), b)).toBe(false);
  expect((await element()).locked).toBe(false);
  await scene(page, (s) => s.pinBubbleElements(false));
  await scene(page, (s, i) => s.editSpriteBubble(s.sprites.get(i)));
  const handle = await page.locator(".sb-handle-body").boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x - 40, handle.y + 30, { steps: 3 });
  await page.mouse.up();
  expect(await scene(page, (s, i) => s.sprites.get(i).bubble.place)).toBeNull();
  await scene(page, (s) => { s.stopBubbleEdit(); s.setCategoryLocked("overlays", false); s.pinBubbleElements(true); });
  await expect(bubbleEl(page, id)).toHaveCount(1);
  await expect.poll(async () => scene(page, (s, _i, p) => s.bubbleAtPoint(p.x, p.y), await box())).toBe(id);

  // Overlays "only": sprites hidden, their bubbles shown and pickable.
  expect(await scene(page, (s) => s.setViewOnly({ category: "overlays" }))).toBe(true);
  expect(await spriteHidden()).toBe(true);
  await expect(bubbleEl(page, id)).toHaveCount(1);
  expect((await element()).visible).toBe(true);
  expect(await scene(page, (s, _i, p) => s.bubbleAtPoint(p.x, p.y), await box())).toBe(id);
  // ... but a sprite hidden by its own eye, its layer or its category still hides its bubble.
  for (const [hide, show] of [
    [(s, i) => s.setSpriteHidden(i, true), (s, i) => s.setSpriteHidden(i, false)],
    [(s, i) => s.setLayerHidden(s.sprites.get(i).layer, true), (s, i) => s.setLayerHidden(s.sprites.get(i).layer, false)],
    [(s) => s.setCategoryHidden("models", true), (s) => s.setCategoryHidden("models", false)],
  ]) {
    await scene(page, hide);
    await expect(bubbleEl(page, id)).toHaveCount(0);
    expect((await element()).visible).toBe(false);
    await scene(page, show);
    await expect(bubbleEl(page, id)).toHaveCount(1);
  }
  // Models "only" leaves the bubble out (it belongs to Overlays); a layer "only" keeps it with its sprite.
  await scene(page, (s) => s.setViewOnly({ category: "models" }));
  expect(await spriteHidden()).toBe(false);
  await expect(bubbleEl(page, id)).toHaveCount(0);
  await scene(page, (s, i) => s.setViewOnly({ layerId: s.sprites.get(i).layer }));
  await expect(bubbleEl(page, id)).toHaveCount(1);
  await scene(page, (s) => s.setViewOnly(null));
  expect((await element()).visible).toBe(true);
});

test("setBubblePlace moves a bubble in stage px, follows the sprite and respects the lock", async ({ page }) => {
  await bootEditor(page);
  const id = await addBubble(page);
  await scene(page, (s) => s.pinBubbleElements(true));
  const box = () => scene(page, (s, i) => s.bubbleBox(i));
  await expect.poll(box).not.toBeNull();
  const rect = await scene(page, (s, i) => s.sprites.get(i).model.modelRect(s.canvas.clientWidth, s.canvas.clientHeight));
  const target = { x: Math.round(rect.left + 20), y: Math.round(rect.top + 40) };
  expect(await scene(page, (s, i, p) => s.setBubblePlace(i, { body: p }), target)).toBe(true);
  await expect.poll(async () => Math.round((await box()).x)).toBe(target.x);
  expect(Math.round((await box()).y)).toBe(target.y);
  const place = await scene(page, (s, i) => s.sprites.get(i).bubble.place);
  expect(place.tip).toBeNull();
  expect(place.body.u).toBeCloseTo((target.x - rect.left) / (rect.right - rect.left), 3);
  expect(await scene(page, (s, i, p) => s.setBubblePlace(i, { body: p }), target)).toBe(false); // no change
  expect(await scene(page, (s, i) => s.setBubblePlace(i, { body: { x: "a", y: 1 } }))).toBe(false);

  // Tail target kept when left out, set explicitly otherwise.
  const tip = { x: Math.round((rect.left + rect.right) / 2), y: Math.round((rect.top + rect.bottom) / 2) };
  expect(await scene(page, (s, i, p) => s.setBubblePlace(i, { body: p.target, tip: p.tip }), { target, tip })).toBe(true);
  await expect.poll(async () => Math.round((await box()).tip.x)).toBe(tip.x);
  expect(await scene(page, (s, i, p) => s.setBubblePlace(i, { body: { x: p.x + 10, y: p.y } }), target)).toBe(true);
  await expect.poll(async () => Math.round((await box()).tip.x)).toBe(tip.x);

  // Locked bubbles refuse; null goes back to automatic placement; saved through reload.
  await scene(page, (s, i) => s.setBubbleLocked(i, true));
  expect(await scene(page, (s, i) => s.setBubblePlace(i, null))).toBe(false);
  await scene(page, (s, i) => s.setBubbleLocked(i, false));
  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.player?.skeleton);
  expect(await scene(page, (s, i) => s.sprites.get(i).bubble.place?.tip)).not.toBeNull();
  expect(await scene(page, (s, i) => s.setBubblePlace(i, null))).toBe(true);
  expect(await scene(page, (s, i) => s.sprites.get(i).bubble.place)).toBeNull();
});

test("a locked bubble does not move by dragging it while positioned on stage", async ({ page }) => {
  await bootEditor(page);
  const id = await addBubble(page);
  await scene(page, (s) => {
    window.movedEvents = 0;
    s.on("bubbleMoved", () => { window.movedEvents++; });
  });
  const box = () => scene(page, (s, i) => s.bubbleBox(i));
  const place = () => scene(page, (s, i) => s.sprites.get(i).bubble.place);
  const dragBody = async () => {
    const b = await page.locator(".sb-handle-body").boundingBox();
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 30, y + 20);
    await page.mouse.move(x - 60, y + 40);
    await page.mouse.up();
  };
  // Locked before "Position on stage", and locked while positioning: neither drag moves it.
  for (const lockFirst of [true, false]) {
    if (lockFirst) await scene(page, (s, i) => s.setBubbleLocked(i, true));
    await scene(page, (s, i) => s.editSpriteBubble(s.sprites.get(i)));
    await expect(page.locator(".sb-handle-body")).toBeVisible();
    if (!lockFirst) await scene(page, (s, i) => s.setBubbleLocked(i, true));
    const before = await box();
    await dragBody();
    await page.waitForTimeout(100);
    expect(await place()).toBeNull();
    expect(await box()).toEqual(before);
    expect(await page.evaluate(() => window.movedEvents)).toBe(0);
    await scene(page, (s, i) => { s.stopBubbleEdit(); s.setBubbleLocked(i, false); });
  }
  // Unlocked, the same drag moves it (the test drives a working drag path).
  await scene(page, (s, i) => s.editSpriteBubble(s.sprites.get(i)));
  await expect(page.locator(".sb-handle-body")).toBeVisible();
  await dragBody();
  await expect.poll(place).not.toBeNull();
  expect(await page.evaluate(() => window.movedEvents)).toBe(1);
});

/**
 * In: page, testInfo, bubble config. Out: { fill, filter, hx } of the bubble shown after a click
 *   on the exported package's sprite.
 * Why: exports apply the look but ignore eye/lock (owner, B-056).
 */
async function exportedBubble(page, testInfo, bubble, name, sceneExtra = {}) {
  const manifest = await (await page.request.get("/api/manifest")).json();
  const hero = manifest.characters.find((c) => c.id === "hero40");
  const pkg = await buildPackage({
    contentDir: join(process.cwd(), ".fixtures", "library"),
    exportDir: testInfo.outputPath("exports"),
    name,
    scene: { sprites: [{ characterId: hero.id, x: 0.5, y: 0.6, fw: 0.3, fh: 0.5, bubble }], ...sceneExtra },
  });
  const served = relative(process.cwd(), join(pkg.folder, "index.html")).split("\\").join("/");
  await page.goto(`/${served.split("/").map(encodeURIComponent).join("/")}`);
  await page.waitForFunction(() => window.__lwpg?.ready && window.__lwpg.stage.drawOrder()[0]?.skeleton);
  await page.waitForTimeout(300);
  const canvas = await page.locator("#stage-canvas").boundingBox();
  const rect = await page.evaluate(() => {
    const c = document.getElementById("stage-canvas");
    return window.__lwpg.stage.drawOrder()[0].modelRect(c.clientWidth, c.clientHeight);
  });
  await page.mouse.click(canvas.x + (rect.left + rect.right) / 2, canvas.y + (rect.top + rect.bottom) / 2);
  const el = page.locator(".sb-bubble:not(.sb-out)");
  await expect(el).toHaveCount(1);
  const id = await page.evaluate(() => window.__lwpg.stage.spriteIds()[0]);
  await expect.poll(() => page.evaluate((i) => window.__lwpg.stage.bubbleBox(i), id)).not.toBeNull();
  return {
    fill: await el.locator("svg path").first().getAttribute("fill"),
    filter: await el.evaluate((e) => getComputedStyle(e).filter),
    hx: (await page.evaluate((i) => window.__lwpg.stage.bubbleBox(i), id)).hx,
  };
}

test("exported wallpapers apply bubble colour, opacity and scale but ignore eye and lock", async ({ page }, testInfo) => {
  const base = { shape: "speech", theme: "comic", lines: ["Look!"] };
  const plain = await exportedBubble(page, testInfo, base, "Bubble plain");
  expect(plain).toMatchObject({ fill: "#ffffff", filter: "none" });
  const styled = await exportedBubble(page, testInfo, { ...base, colour: "#22aa66", opacity: 0.6, scale: 2, hidden: true, locked: true }, "Bubble styled",
    { categoryFlags: { overlays: { hidden: true, locked: true } } }); // B-089: Overlays flags ignored too
  expect(styled.fill).toBe("#22aa66");
  expect(styled.filter).toBe("opacity(0.6)");
  expect(styled.hx / plain.hx).toBeGreaterThan(1.7);
  expect(styled.hx / plain.hx).toBeLessThan(2.3);
});
