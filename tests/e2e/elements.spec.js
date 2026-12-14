/**
 * Element lock and visibility flags (B-007a), driven through the
 * `window.__spineViewer.elements` hook (the layers list's eye and lock buttons
 * are covered by layers-elements.spec.js) and real
 * pointer and keyboard input on the stage.
 *
 * INDEX
 *   spriteIds            sprite ids in stage order
 *   sceneFile            the current scene file after a JSON round trip
 *   flagsByCharacter     every sprite's flags keyed by characterId
 *   layoutOf             a sprite's layout fractions { x, y, fw, fh }
 *   centreOnPage         a sprite's rendered centre in page px
 *   frame                render one frame; drawn pixel count + pixel signature
 *   pauseActive          freeze the active sprite's pose (deterministic pixels)
 *   addImageSprite       add the sample image sprite and wait until it is loaded
 *   realDrag             a real mouse drag (down, two moves, up)
 *   scaleOf              a sprite's layout scale multiplier
 *   enterScale           type a value into the numeric scale field and commit it
 *   bottomOf             a sprite's rendered box bottom in canvas px
 *
 * The editor builds its SceneController with { applyHidden: true }, so hidden
 * sprites and parts are neither drawn nor hit there; wallpapers keep drawing them.
 */
import { test, expect } from "playwright/test";
import { existsSync, readdirSync, statSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { bootEditor, evalIn, waitTruthy, selectBackground } from "./helpers.js";

const FLAG_KEYS = ["locked", "hidden", "hiddenParts", "lockedParts"];
// The test server exports here (playwright.config.mjs sets LWPG_EXPORTS).
const EXPORTS = join(process.cwd(), ".fixtures", "exports");

/** In: page. Out: sprite ids in stage order.
 * Why: sprite ids change on reload and scene switches; tests re-read them. */
const spriteIds = (page) => page.evaluate(() => window.__spineViewer.sprites().map((s) => s.id));

/** In: page. Out: { [characterId]: { locked, hidden, hiddenParts, lockedParts } }.
 * Why: after a reload or import the ids differ, but each test sprite has its own character. */
const flagsByCharacter = (page) =>
  page.evaluate(() => {
    const v = window.__spineViewer;
    return Object.fromEntries(v.sprites().map((s) => [s.characterId, v.elements.flags(s.id)]));
  });

/** In: page. Out: the current scene file as written to disk (JSON round trip).
 * Why: "serialised" means the JSON text; in memory an unset flag may be an undefined-valued key. */
const sceneFile = (page) =>
  page.evaluate(async () => JSON.parse(JSON.stringify(await window.__spineViewer.scenes.fileObject())));

/** In: page, sprite id. Out: { x, y, fw, fh } of the sprite's layout config.
 * Why: a move or resize shows up as a change in these canvas fractions. */
const layoutOf = (page, id) =>
  page.evaluate((spriteId) => {
    const v = window.__spineViewer;
    const i = v.sprites().findIndex((s) => s.id === spriteId);
    const c = v.players[i].layoutConfig;
    return { x: c.x, y: c.y, fw: c.fw, fh: c.fh };
  }, id);

/** In: page, sprite id. Out: { x, y } centre of the sprite's rendered rect, in page px.
 * Why: real clicks and drags need page coordinates. */
const centreOnPage = (page, id) =>
  page.evaluate((spriteId) => {
    const v = window.__spineViewer;
    const c = v.activeCanvas;
    const i = v.sprites().findIndex((s) => s.id === spriteId);
    const r = v.players[i].modelRect(c.clientWidth, c.clientHeight);
    const box = c.getBoundingClientRect();
    return { x: box.left + (r.left + r.right) / 2, y: box.top + (r.top + r.bottom) / 2 };
  }, id);

/** In: page. Out: { drawn, sig } for one synchronously rendered frame.
 * Why: drawn pixels and the pixel signature show whether a sprite or part is drawn.
 *   The stage is re-fitted first, so a layout pinned by a click is always applied
 *   and two frames of an unchanged, paused scene are identical. */
const frame = (page) =>
  evalIn(page, `(() => {
    const st = window.__spineViewer.stage;
    st.resize();
    st.renderOnce();
    return { drawn: st.canvasPixels().drawn, sig: st.pixelSignature() };
  })()`);

/** In: page (the active sprite is a loaded Spine sprite). Out: promise; the pose is frozen.
 * Why: an animating sprite changes pixels every frame; before/after comparisons need a still pose. */
const pauseActive = (page) =>
  evalIn(page, `(() => { const p = window.__spineViewer.player; if (!p.paused) p.togglePause(); return p.paused; })()`);

/** In: page. Out: id of the new sample image sprite, once every sprite is loaded.
 * Why: a second, static sprite to click, hide or drag next to the default Spine sprite. */
async function addImageSprite(page) {
  const before = await spriteIds(page);
  await evalIn(page, `window.__spineViewer.addSprite("samples/sample.png"); true`);
  await waitTruthy(page, `window.__spineViewer.sprites().length === ${before.length + 1}`);
  await waitTruthy(page, `window.__spineViewer.players.every((p) => !!p.skeleton)`);
  return (await spriteIds(page)).find((id) => !before.includes(id));
}

/** In: page, from { x, y } (page px), dx, dy. Out: promise resolved after mouse up.
 * Why: drags must go through the real pointer path (pointerdown on the canvas, moves on window). */
async function realDrag(page, from, dx, dy) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2);
  await page.mouse.move(from.x + dx, from.y + dy);
  await page.mouse.up();
}

/** In: page, sprite id. Out: the sprite's layoutConfig.scale (1 when unset).
 * Why: the inspector's scale control writes this multiplier outside perspective mode. */
const scaleOf = (page, id) =>
  page.evaluate((spriteId) => {
    const v = window.__spineViewer;
    return v.players[v.sprites().findIndex((s) => s.id === spriteId)].layoutConfig.scale ?? 1;
  }, id);

/** In: page, text. Out: promise resolved after the typed value is committed with Enter.
 * Why: the numeric scale field applies on change, as for a user (see editor-controls.spec.js). */
async function enterScale(page, text) {
  const field = page.locator("#scale-number");
  await field.fill(text, { timeout: 2000 });
  await field.press("Enter");
}

/** In: page, sprite id. Out: bottom of the sprite's rendered box, in canvas px.
 * Why: depth layering compares where feet stand; an unmarked sprite's feet are its box bottom. */
const bottomOf = (page, id) =>
  page.evaluate((spriteId) => {
    const v = window.__spineViewer;
    const c = v.activeCanvas;
    return v.players[v.sprites().findIndex((s) => s.id === spriteId)].modelRect(c.clientWidth, c.clientHeight).bottom;
  }, id);

test("lock and hide flags survive a reload and a scene-file round trip", async ({ page }) => {
  await bootEditor(page);
  const [spine] = await spriteIds(page);
  const image = await addImageSprite(page);
  const spineChar = (await page.evaluate(() => window.__spineViewer.sprites()))[0].characterId;

  // Spine sprites list their slots as parts; media sprites have none.
  const parts = await page.evaluate((id) => window.__spineViewer.elements.parts(id), spine);
  expect(parts.length).toBeGreaterThan(1);
  expect(await page.evaluate((id) => window.__spineViewer.elements.parts(id), image)).toEqual([]);

  await page.evaluate(([s, i, hide, lock]) => {
    const el = window.__spineViewer.elements;
    el.setLocked(s, true);
    el.setPartHidden(s, hide, true);
    el.setPartLocked(s, lock, true);
    el.setHidden(i, true);
  }, [spine, image, parts[0], parts[1]]);
  const expected = {
    [spineChar]: { locked: true, hidden: false, hiddenParts: [parts[0]], lockedParts: [parts[1]] },
    "samples/sample.png": { locked: false, hidden: true, hiddenParts: [], lockedParts: [] },
  };
  expect(await flagsByCharacter(page)).toEqual(expected);

  // Saved in the current scene record, then restored after a reload.
  await expect
    .poll(() => evalIn(page, `(() => {
      const d = JSON.parse(localStorage.getItem("spineViewer.scenes"));
      const s = d.list.find((r) => r.id === d.current).state.sprites;
      return s.map((x) => ({ c: x.characterId, locked: x.locked, hidden: x.hidden }));
    })()`))
    .toEqual([
      { c: spineChar, locked: true, hidden: undefined },
      { c: "samples/sample.png", locked: undefined, hidden: true },
    ]);
  await page.reload();
  await waitTruthy(page, `window.__spineViewer.sprites().length === 2 && window.__spineViewer.players.every((p) => !!p.skeleton)`);
  expect(await flagsByCharacter(page)).toEqual(expected);

  // The scene file carries the flags only on the sprites that have them.
  const file = await sceneFile(page);
  const [fSpine, fImage] = file.state.sprites;
  expect(fSpine.locked).toBe(true);
  expect(fSpine.hiddenParts).toEqual([parts[0]]);
  expect(fSpine.lockedParts).toEqual([parts[1]]);
  expect(fSpine).not.toHaveProperty("hidden");
  expect(fImage.hidden).toBe(true);
  expect(fImage).not.toHaveProperty("locked");
  expect(fImage).not.toHaveProperty("hiddenParts");
  expect(fImage).not.toHaveProperty("lockedParts");

  // Importing that file as a new scene restores the same flags.
  const oldIds = await spriteIds(page);
  const newScene = await page.evaluate((obj) => window.__spineViewer.scenes.addFromFile(obj), file);
  await waitTruthy(page, `window.__spineViewer.scenes.current() === ${JSON.stringify(newScene)}`);
  await waitTruthy(page, `(() => {
    const v = window.__spineViewer, ids = v.sprites().map((s) => s.id);
    return ids.length === 2 && ids.every((id) => !${JSON.stringify(oldIds)}.includes(id)) && v.players.every((p) => !!p.skeleton);
  })()`);
  expect(await flagsByCharacter(page)).toEqual(expected);
});

test("a scene without flags serialises without the flag keys", async ({ page }) => {
  await bootEditor(page);
  const [spine] = await spriteIds(page);
  const keysIn = async () => (await sceneFile(page)).state.sprites.map((s) => FLAG_KEYS.filter((k) => k in s));
  expect(await keysIn()).toEqual([[]]);

  // Setting every flag and clearing it again leaves no keys behind either.
  const part = (await page.evaluate((id) => window.__spineViewer.elements.parts(id), spine))[0];
  await page.evaluate(([s, p]) => {
    const el = window.__spineViewer.elements;
    for (const on of [true, false]) {
      el.setLocked(s, on);
      el.setHidden(s, on);
      el.setPartHidden(s, p, on);
      el.setPartLocked(s, p, on);
    }
  }, [spine, part]);
  expect(await page.evaluate((id) => window.__spineViewer.elements.flags(id), spine))
    .toEqual({ locked: false, hidden: false, hiddenParts: [], lockedParts: [] });
  expect(await keysIn()).toEqual([[]]);
});

test("a hidden sprite is neither drawn nor hit by a click; un-hiding restores it", async ({ page }) => {
  await bootEditor(page);
  const [spine] = await spriteIds(page);
  await pauseActive(page);
  await page.locator("#edit-btn").click(); // clicks select without pressing (no click animation)

  // A static image sprite, dragged to the right of the Spine sprite.
  const image = await addImageSprite(page);
  const canvasBox = await page.locator("#stage-canvas").boundingBox();
  await realDrag(page, await centreOnPage(page, image), canvasBox.width * 0.35, 0);
  const spineAt = await centreOnPage(page, spine);
  const imageAt = await centreOnPage(page, image);
  const active = () => page.evaluate(() => window.__spineViewer.activeId);

  // Visible: a click at each centre selects that sprite.
  await page.mouse.click(imageAt.x, imageAt.y);
  await expect.poll(active).toBe(image);
  await page.mouse.click(spineAt.x, spineAt.y);
  await expect.poll(active, { message: "the image must not cover the Spine sprite's centre" }).toBe(spine);
  const visible = await frame(page);
  expect(visible.drawn).toBeGreaterThan(500);

  // Hidden: not drawn, and a click at its centre does not select it.
  await page.evaluate((id) => window.__spineViewer.elements.setHidden(id, true), image);
  const imageHidden = await frame(page);
  expect(imageHidden.drawn).toBeLessThan(visible.drawn);
  expect(imageHidden.sig).not.toBe(visible.sig);
  await page.mouse.click(imageAt.x, imageAt.y);
  await page.waitForTimeout(100);
  expect(await active()).toBe(spine);

  // With both sprites hidden nothing is drawn at all.
  await page.evaluate((id) => window.__spineViewer.elements.setHidden(id, true), spine);
  expect((await frame(page)).drawn).toBe(0);

  // Un-hiding draws exactly the same frame again, and the image is clickable again.
  await page.evaluate(([a, b]) => {
    window.__spineViewer.elements.setHidden(a, false);
    window.__spineViewer.elements.setHidden(b, false);
  }, [spine, image]);
  expect((await frame(page)).sig).toBe(visible.sig);
  await page.mouse.click(imageAt.x, imageAt.y);
  await expect.poll(active).toBe(image);
});

test("a hidden Spine part changes the drawn pixels; un-hiding restores them", async ({ page }) => {
  await bootEditor(page);
  const [spine] = await spriteIds(page);
  await pauseActive(page);
  const base = await frame(page);
  expect(base.drawn).toBeGreaterThan(500);

  // Parts whose slot shows an attachment in the current pose.
  const candidates = await page.evaluate((id) => {
    const v = window.__spineViewer;
    const parts = new Set(v.elements.parts(id));
    return v.player.skeleton.slots
      .filter((s) => (s.getAttachment ? s.getAttachment() : s.attachment))
      .map((s) => s.data.name)
      .filter((n) => parts.has(n));
  }, spine);
  expect(candidates.length).toBeGreaterThan(0);

  // Some visible slots may be fully covered; hide them one at a time until the pixels change.
  let hiddenPart = null;
  for (const part of candidates.slice(0, 40)) {
    await page.evaluate(([id, p]) => window.__spineViewer.elements.setPartHidden(id, p, true), [spine, part]);
    if ((await frame(page)).sig !== base.sig) {
      hiddenPart = part;
      break;
    }
    await page.evaluate(([id, p]) => window.__spineViewer.elements.setPartHidden(id, p, false), [spine, part]);
  }
  expect(hiddenPart, "hiding a visible part must change the drawn pixels").not.toBeNull();
  expect((await page.evaluate((id) => window.__spineViewer.elements.flags(id), spine)).hiddenParts).toEqual([hiddenPart]);

  await page.evaluate(([id, p]) => window.__spineViewer.elements.setPartHidden(id, p, false), [spine, hiddenPart]);
  expect((await frame(page)).sig).toBe(base.sig);
  expect((await page.evaluate((id) => window.__spineViewer.elements.flags(id), spine)).hiddenParts).toEqual([]);
});

test("a locked sprite is selectable but does not move or resize; an unlocked one does", async ({ page }) => {
  await bootEditor(page);
  const [spine] = await spriteIds(page);
  await page.locator("#edit-btn").click();
  const active = () => page.evaluate(() => window.__spineViewer.activeId);

  // Unlocked: a real drag moves the image sprite (and moves it off the Spine sprite).
  const image = await addImageSprite(page);
  const imageBefore = await layoutOf(page, image);
  const canvasBox = await page.locator("#stage-canvas").boundingBox();
  await realDrag(page, await centreOnPage(page, image), canvasBox.width * 0.35, 0);
  expect((await layoutOf(page, image)).x).not.toBe(imageBefore.x);

  // Locked: a click still selects it.
  await page.evaluate((id) => window.__spineViewer.elements.setLocked(id, true), spine);
  const spineAt = await centreOnPage(page, spine);
  await page.mouse.click(spineAt.x, spineAt.y);
  await expect.poll(active).toBe(spine);
  const locked = await layoutOf(page, spine);

  // …but a pointer drag does not move it,
  await realDrag(page, spineAt, 60, 30);
  expect(await layoutOf(page, spine)).toEqual(locked);
  expect(await active()).toBe(spine);

  // …the resize handle does not resize it,
  const handle = page.locator(`.edit-overlay[data-sprite-id="${spine}"] .edit-resize`);
  const handleBox = await handle.boundingBox();
  const handleAt = { x: handleBox.x + handleBox.width / 2, y: handleBox.y + handleBox.height / 2 };
  await realDrag(page, handleAt, 40, 40);
  expect(await layoutOf(page, spine)).toEqual(locked);

  // …and arrow nudges and +/- do nothing.
  for (const key of ["ArrowRight", "ArrowDown", "Shift+ArrowLeft", "+", "-"]) await page.keyboard.press(key);
  expect(await layoutOf(page, spine)).toEqual(locked);

  // Unlocked again: drag, handle and arrow keys all change the layout.
  await page.evaluate((id) => window.__spineViewer.elements.setLocked(id, false), spine);
  // Upwards, so the bottom resize handle stays on the stage (not under the bottom strip).
  await realDrag(page, spineAt, 60, -30);
  const dragged = await layoutOf(page, spine);
  expect(dragged.x).not.toBe(locked.x);
  const movedHandle = await handle.boundingBox();
  await realDrag(page, { x: movedHandle.x + movedHandle.width / 2, y: movedHandle.y + movedHandle.height / 2 }, 40, 40);
  const resized = await layoutOf(page, spine);
  expect(resized.fw).not.toBe(dragged.fw);
  await page.keyboard.press("ArrowRight");
  expect((await layoutOf(page, spine)).x).not.toBe(resized.x);
});

test("a locked sprite's scale does not change through the scale slider or the numeric field", async ({ page }) => {
  await bootEditor(page);
  const [spine] = await spriteIds(page);
  await expect.poll(() => page.evaluate(() => window.__spineViewer.activeId)).toBe(spine);
  const slider = page.locator("#scale-range");
  const field = page.locator("#scale-number");
  const shown = await slider.inputValue();
  const scale = await scaleOf(page, spine);
  const layout = await layoutOf(page, spine);
  expect(Number(shown)).toBeCloseTo(scale, 5);

  // Locked: the slider and the typed value are refused, and both inputs show the real scale again.
  await page.evaluate((id) => window.__spineViewer.elements.setLocked(id, true), spine);
  await slider.fill("2");
  await expect(slider).toHaveValue(shown);
  await expect(field).toHaveValue(Number(shown).toFixed(2));
  expect(await scaleOf(page, spine)).toBe(scale);
  await enterScale(page, "3");
  await expect(slider).toHaveValue(shown);
  await expect(field).toHaveValue(Number(shown).toFixed(2));
  expect(await scaleOf(page, spine)).toBe(scale);
  expect(await layoutOf(page, spine)).toEqual(layout);

  // Unlocked: the same controls scale it.
  await page.evaluate((id) => window.__spineViewer.elements.setLocked(id, false), spine);
  await slider.fill("2");
  await expect.poll(() => scaleOf(page, spine)).toBe(2);
  await enterScale(page, "1.5");
  await expect.poll(() => scaleOf(page, spine)).toBe(1.5);
});

test("perspective auto-size leaves a locked sprite as it is but resizes an unlocked one; both stack by depth", async ({ page }) => {
  await bootEditor(page);
  const [spine] = await spriteIds(page);
  await page.evaluate(() => window.__spineViewer.addSprite("hero41"));
  // Both sprites loaded and fitted (auto-sizing needs their first fit).
  await page.waitForFunction(() => {
    const ps = window.__spineViewer.players;
    return ps.length === 2 && ps.every((p) => p.skeleton && p.layoutConfig?.fw != null);
  });
  const hero = (await spriteIds(page)).find((id) => id !== spine);
  await expect.poll(() => page.evaluate(() => window.__spineViewer.activeId)).toBe(hero);
  await page.evaluate((id) => window.__spineViewer.elements.setLocked(id, true), hero);
  const heroBefore = await layoutOf(page, hero);
  const spineBefore = await layoutOf(page, spine);

  // Perspective on (as in perspective.spec.js): street backdrop, two height posts, auto-size on.
  await selectBackground(page, "anime:bg-street.jpg");
  await page.waitForFunction(() => window.__spineViewer.perspective.frame.kind === "image");
  await page.evaluate(() => {
    const p = window.__spineViewer.perspective;
    p.setAuto(true);
    p.setGuides({ elements: [
      { id: "near", type: "post", foot: { u: .4, v: .8 }, head: { u: .4, v: .5 }, heightCm: 182.88 },
      { id: "far", type: "post", foot: { u: .6, v: .58 }, head: { u: .6, v: .46 }, heightCm: 182.88 },
    ] });
  });
  await expect.poll(() => page.evaluate(() => window.__spineViewer.perspective.solved?.status)).toBe("absolute");

  // The unlocked sprite is auto-sized; the locked one keeps its layout and scale.
  await expect.poll(async () => (await layoutOf(page, spine)).fh).not.toBe(spineBefore.fh);
  expect(await layoutOf(page, hero)).toEqual(heroBefore);
  const heroScale = await scaleOf(page, hero);

  // The character-scale control (perspective mode) is refused for the locked, selected sprite.
  const slider = page.locator("#scale-range");
  const shown = await slider.inputValue();
  await slider.fill("0.5");
  await expect(slider).toHaveValue(shown);
  await enterScale(page, "1.7");
  await expect(slider).toHaveValue(shown);
  expect(await layoutOf(page, hero)).toEqual(heroBefore);
  expect(await scaleOf(page, hero)).toBe(heroScale);

  // Placing the locked sprite's feet does nothing.
  await page.evaluate((id) => {
    const c = document.querySelector("#stage-canvas");
    window.__spineViewer.perspective.placeSpriteFeet(id, c.clientWidth * .3, c.clientHeight * .9);
  }, hero);
  expect(await layoutOf(page, hero)).toEqual(heroBefore);

  // Depth layering still counts the locked sprite: the unlocked one goes in front of
  // it when its feet stand nearer (lower), behind it when they stand farther back.
  await page.evaluate(() => window.__spineViewer.perspective.setDepthOrder(true));
  const heroFeet = await bottomOf(page, hero);
  const place = (fy) => page.evaluate(([id, y]) => {
    const c = document.querySelector("#stage-canvas");
    window.__spineViewer.perspective.placeSpriteFeet(id, c.clientWidth * .5, y);
  }, [spine, fy]);
  const order = () => page.evaluate(() => window.__spineViewer.perspective.drawOrder());
  const canvasH = await page.evaluate(() => window.__spineViewer.activeCanvas.clientHeight);
  await place(Math.min(canvasH * .99, heroFeet + canvasH * .05));
  await expect.poll(order).toEqual([hero, spine]);
  await place(heroFeet - canvasH * .05);
  await expect.poll(order).toEqual([spine, hero]);
  expect(await layoutOf(page, hero)).toEqual(heroBefore);
});

test("an exported wallpaper still draws a sprite hidden in the editor", async ({ page }) => {
  await bootEditor(page);
  const [spine] = await spriteIds(page);
  await page.evaluate((id) => window.__spineViewer.elements.setHidden(id, true), spine);
  // The editor does not draw it (applyHidden)…
  expect((await frame(page)).drawn).toBe(0);

  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const before = new Set(existsSync(EXPORTS) ? readdirSync(EXPORTS) : []);
  await page.click("#export-btn");
  await expect
    .poll(() => evalIn(page, `document.getElementById("status").textContent`))
    .toMatch(/Exported|Export failed/);
  expect(await evalIn(page, `document.getElementById("status").textContent`)).toContain("Exported");

  // This test's package: new since the click, and its baked scene has the hidden sprite
  // (other specs may export concurrently).
  const folder = readdirSync(EXPORTS)
    .filter((n) => !before.has(n) && existsSync(join(EXPORTS, n, "index.html")))
    .filter((n) => /"hidden"\s*:\s*true/.test(readFileSync(join(EXPORTS, n, "index.html"), "utf8")))
    .sort((a, b) => statSync(join(EXPORTS, b)).mtimeMs - statSync(join(EXPORTS, a)).mtimeMs)[0];
  expect(folder).toBeTruthy();

  // …but the wallpaper (runtime default: hidden elements are shown) does.
  await page.goto(`/.fixtures/exports/${encodeURIComponent(folder)}/index.html`);
  await page.waitForFunction(() => window.__lwpg && window.__lwpg.ready === true, undefined, { timeout: 40000 });
  const baked = await evalIn(page, `JSON.parse(document.getElementById("lwpg-scene").textContent).state.sprites`);
  expect(baked.length).toBe(1);
  expect(baked[0].hidden).toBe(true);
  const drawn = await evalIn(page, `(() => { const st = window.__lwpg.stage; st.renderOnce(); return st.canvasPixels().drawn; })()`);
  expect(drawn).toBeGreaterThan(500);
  expect(errors).toEqual([]);

  rmSync(join(EXPORTS, folder), { recursive: true, force: true });
  rmSync(join(EXPORTS, `${folder}.zip`), { force: true });
});
