/**
 * B-078 Spine crop: a `.spinal.json` / per-sprite `spineEdits` crop rectangle (skeleton units)
 * limits every sprite of the model to it: drawing (also turned and mirrored), hit tests
 * (artwork, slots, companion hitboxes), bounds / modelRect, draft preview, reset and the
 * offline export. Two sprites of one Spine asset whose file companion crops away the legs;
 * the right one carries a scene edit without a crop (so it draws whole).
 *
 * INDEX
 *   writeLibrary    temporary one-character library with a cropping file companion
 *   installProbe    page helpers: models left to right, world-grid alpha and hit samples
 *   loadScene       import the two-sprite scene and wait for both companions
 */
import { test, expect } from "playwright/test";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { importSceneSprites } from "./helpers.js";

const ROOT = process.cwd();
const TMP = join(ROOT, ".fixtures", "tmp-spine-crop");
const LIB = join(TMP, "lib");
const EXPORTS = join(ROOT, ".fixtures", "exports");
const CACHE = join(ROOT, ".fixtures", "cache", "4.1");

/** Everything above y = 300 (spineboy stands on y = 0, so the legs are cut away). */
const CROP = { x: -2000, y: 300, width: 4000, height: 4000 };
/** A hitbox on the root bone covering the whole figure. */
const HITBOX = {
  id: "all", name: "All", bone: "root",
  shape: { type: "polygon", points: [-1000, -100, 1000, -100, 1000, 1500, -1000, 1500] },
  action: { steps: [{ animation: { name: "jump" } }] },
};
const FILE = { spinal: 2, hitboxes: [HITBOX], crop: CROP };
const EDIT = { spinal: 2, hitboxes: [HITBOX] };
const SPRITES = [
  { characterId: "hero", animation: "idle", clickAnimation: "none", x: 0.25, y: 0.35, scale: 0.4 },
  { characterId: "hero", animation: "idle", clickAnimation: "none", x: 0.75, y: 0.35, scale: 0.4, spineEdits: EDIT },
];
/** World rectangles: below the crop line (legs) and above it (torso). */
const LEGS = { x0: -120, x1: 120, y0: 20, y1: 260 };
const TORSO = { x0: -120, x1: 120, y0: 360, y1: 560 };

/** In: none. Out: none; writes LIB/hero with the cached 4.1 spineboy and FILE. */
function writeLibrary() {
  const folder = join(LIB, "hero");
  mkdirSync(folder, { recursive: true });
  copyFileSync(join(CACHE, "spineboy-pro.skel"), join(folder, "hero.skel"));
  copyFileSync(join(CACHE, "spineboy.atlas"), join(folder, "hero.atlas"));
  copyFileSync(join(CACHE, "spineboy.png"), join(folder, "spineboy.png"));
  writeFileSync(join(folder, "hero.spinal.json"), JSON.stringify(FILE));
}

/** In: page (before navigation). Out: none; defines window.cropProbe.
 * Why: the editor and the offline package expose models differently; both share these reads. */
async function installProbe(page) {
  await page.addInitScript(() => {
    const models = () => window.__spineViewer?.players ?? window.__lwpg?.stage.drawOrder() ?? [];
    const canvas = () => document.getElementById("stage-canvas");
    const size = () => [canvas().clientWidth, canvas().clientHeight];
    /** Stage points of a world rectangle's 8×8 grid for model m. */
    const grid = (m, r) => {
      const [w, h] = size(), out = [];
      for (let i = 0; i <= 7; i++) for (let j = 0; j <= 7; j++) {
        out.push(m.worldToScreen(r.x0 + ((r.x1 - r.x0) * i) / 7, r.y0 + ((r.y1 - r.y0) * j) / 7, w, h));
      }
      return out;
    };
    window.cropProbe = {
      byX: () => {
        const [w, h] = size();
        return models().slice().sort((a, b) => a.modelRect(w, h).left - b.modelRect(w, h).left);
      },
      ready: () => {
        const all = models();
        return all.length === 2 && all.every((m) => m.skeleton && m.companion && m.modelRect(1, 1));
      },
      /** Max alpha over a world rectangle's grid on model i (stage drawn once first); with
       *  `onCanvas` the number of grid points inside the canvas (so a 0 is not off-screen). */
      alpha: (i, r, onCanvas = false) => {
        const m = window.cropProbe.byX()[i];
        const pts = grid(m, r);
        const c = canvas(), gl = c.getContext("webgl"), ratio = c.width / c.clientWidth;
        if (onCanvas) return pts.filter((p) => p.x >= 0 && p.y >= 0 && p.x < c.clientWidth && p.y < c.clientHeight).length;
        (window.__spineViewer?.scene.stageRenderer ?? window.__lwpg.stage).renderOnce();
        const px = new Uint8Array(4);
        let max = 0;
        for (const p of pts) {
          gl.readPixels(Math.round(p.x * ratio), Math.round(c.height - p.y * ratio), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          max = Math.max(max, px[3]);
        }
        return max;
      },
      /** Counts of grid points of a world rectangle that hit artwork, slots and hitboxes on model i. */
      hits: (i, r) => {
        const [w, h] = size(), m = window.cropProbe.byX()[i];
        const pts = grid(m, r);
        return {
          art: pts.filter((p) => m.hitTest(p.x, p.y, w, h)).length,
          slots: pts.filter((p) => m.slotsAtPoint(p.x, p.y, w, h).length).length,
          hitbox: pts.filter((p) => m.companionHitboxAt(p.x, p.y, w, h)).length,
        };
      },
      /** Slots in the stage box around a world rectangle on model i. */
      slotsIn: (i, r) => {
        const [w, h] = size(), m = window.cropProbe.byX()[i];
        const pts = grid(m, r), xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
        return m.slotsInRect(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), w, h);
      },
      geometry: (i) => {
        const [w, h] = size(), m = window.cropProbe.byX()[i];
        return { crop: m.crop, bounds: { ...m.bounds }, setup: { ...m.setupBounds }, rect: m.modelRect(w, h) };
      },
    };
  });
}

/** In: page on the editor with LIB as content. Out: [croppedId, editedId] sprite ids once both companions loaded. */
async function loadScene(page, name) {
  await page.waitForFunction(() => window.__spineViewer?.CHARACTERS.length === 1);
  await importSceneSprites(page, name, SPRITES);
  await expect.poll(() => page.evaluate(() => window.cropProbe.ready()), { timeout: 40000 }).toBe(true);
  return page.evaluate(() => {
    const scene = window.__spineViewer.scene;
    return window.cropProbe.byX().map((m) => scene.findSpriteByModel(m).id);
  });
}

test.beforeAll(() => {
  rmSync(TMP, { recursive: true, force: true });
  writeLibrary();
});
test.afterAll(() => rmSync(TMP, { recursive: true, force: true }));

test("a companion crop limits drawing, hit tests and bounds; turned and mirrored too", async ({ page, request }) => {
  await request.post("/api/content", { data: { dir: LIB } });
  try {
    await installProbe(page);
    await page.goto("/");
    const [cropped] = await loadScene(page, "B-078 crop");
    const probe = (fn, ...args) => page.evaluate(([f, a]) => window.cropProbe[f](...a), [fn, args]);

    // Bounds: the setup bounds above the crop line; modelRect has the same aspect.
    const g = await probe("geometry", 0);
    expect(g.crop).toEqual(CROP);
    expect(g.bounds.y).toBeCloseTo(300, 3);
    expect(g.bounds.h).toBeCloseTo(g.setup.y + g.setup.h - 300, 3);
    expect(g.bounds.w).toBeCloseTo(g.setup.w, 3);
    const aspect = (g.rect.right - g.rect.left) / (g.rect.bottom - g.rect.top);
    expect(aspect).toBeCloseTo(g.bounds.w / g.bounds.h, 2);
    const whole = await probe("geometry", 1);
    expect(whole.crop).toBeNull();
    expect(whole.bounds).toEqual(whole.setup);

    // Pixels and hits: no legs on the cropped sprite, legs on the whole one.
    expect(await probe("alpha", 0, LEGS, true)).toBe(64); // the legs area is on screen, just not drawn
    expect(await probe("alpha", 0, LEGS)).toBe(0);
    expect(await probe("alpha", 1, LEGS)).toBeGreaterThan(0);
    expect(await probe("alpha", 0, TORSO)).toBeGreaterThan(0);
    expect(await probe("hits", 0, LEGS)).toEqual({ art: 0, slots: 0, hitbox: 0 });
    const wholeLegs = await probe("hits", 1, LEGS);
    expect(wholeLegs.art).toBeGreaterThan(0);
    expect(wholeLegs.slots).toBeGreaterThan(0);
    expect(wholeLegs.hitbox).toBe(64);
    const torso = await probe("hits", 0, TORSO);
    expect(torso.art).toBeGreaterThan(0);
    expect(torso.hitbox).toBe(64);
    expect(await probe("slotsIn", 0, LEGS)).toEqual([]);
    expect((await probe("slotsIn", 1, LEGS)).length).toBeGreaterThan(0);

    // Turned and mirrored: the crop turns with the sprite.
    await page.evaluate((id) => {
      const scene = window.__spineViewer.scene;
      scene.setSpriteRotation(id, 90);
      scene.sprites.get(id).model.setMirror(true);
    }, cropped);
    expect(await probe("alpha", 0, LEGS, true)).toBe(64);
    expect(await probe("alpha", 0, LEGS)).toBe(0);
    expect(await probe("alpha", 0, TORSO)).toBeGreaterThan(0);
    expect((await probe("hits", 0, LEGS)).art).toBe(0);
    expect((await probe("hits", 0, TORSO)).art).toBeGreaterThan(0);

    // Through the blend compositor (depth haze draws the sprite offscreen first).
    expect(await page.evaluate((id) => window.__spineViewer.scene.setSpriteHaze(id, { color: "#8090a0", strength: 0.5 }) !== false, cropped)).toBe(true);
    expect(await page.evaluate((id) => !!window.__spineViewer.scene.sprites.get(id).model.haze, cropped)).toBe(true);
    expect(await probe("alpha", 0, LEGS)).toBe(0);
    expect(await probe("alpha", 0, TORSO)).toBeGreaterThan(0);
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});

test("draft crop previews and clears; spineEdits crop and reset; saved file without crop", async ({ page, request }) => {
  await request.post("/api/content", { data: { dir: LIB } });
  try {
    await installProbe(page);
    await page.goto("/");
    const [cropped, edited] = await loadScene(page, "B-078 crop edits");
    const probe = (fn, ...args) => page.evaluate(([f, a]) => window.cropProbe[f](...a), [fn, args]);
    const call = (fn, ...args) => page.evaluate(([f, a]) => window.__spineViewer.scene[f](...a), [fn, args]);

    // Draft: null previews uncropped, a rect previews it, invalid drafts are refused; clear goes back.
    expect(await call("setSpineDraftCrop", cropped, null)).toBe(true);
    expect((await probe("geometry", 0)).crop).toBeNull();
    expect((await probe("hits", 0, LEGS)).art).toBeGreaterThan(0);
    expect(await call("setSpineDraftCrop", cropped, { x: 0, y: 0, width: 0, height: 10 })).toBe(false);
    expect(await call("setSpineDraftCrop", cropped, { x: "a", y: 0, width: 5, height: 10 })).toBe(false);
    expect(await call("setSpineDraftCrop", edited, CROP)).toBe(true);
    expect((await probe("hits", 1, LEGS)).art).toBe(0);
    expect(await call("clearSpineDraftCrop", edited)).toBe(true);
    expect(await call("clearSpineDraftCrop", cropped)).toBe(true);
    expect(await call("clearSpineDraftCrop", cropped)).toBe(false);
    expect((await probe("geometry", 0)).crop).toEqual(CROP);
    expect(await page.evaluate((id) => window.__spineViewer.scene.getSpriteSpineEdits(id), edited)).toMatchObject({ crop: null });

    // spineEdits with a crop crop that sprite; saved with the scene; null resets to the file (cropped).
    expect(await call("setSpriteSpineEdits", edited, { ...EDIT, crop: { x: -2000, y: 0, width: 4000, height: 200 } })).toBe(true);
    expect((await probe("geometry", 1)).crop).toEqual({ x: -2000, y: 0, width: 4000, height: 200 });
    expect((await probe("hits", 1, TORSO)).art).toBe(0);
    expect(await call("setSpriteSpineEdits", edited, { ...EDIT, crop: { x: 0, y: 0, width: -1, height: 1 } })).toBe(false);
    expect(await call("setSpriteSpineEdits", edited, null)).toBe(true);
    expect((await probe("geometry", 1)).crop).toEqual(CROP);

    // A saved file without the field removes the crop from every sprite of the variant.
    const variant = await page.evaluate((id) => window.__spineViewer.scene.sprites.get(id).variant, cropped);
    expect(await call("replaceFileCompanion", "hero", variant, EDIT)).toBe(2);
    expect((await probe("geometry", 0)).crop).toBeNull();
    expect((await probe("geometry", 1)).crop).toBeNull();
    expect((await probe("hits", 0, LEGS)).art).toBeGreaterThan(0);
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});

test("the crop survives an offline export (file companion and spineEdits)", async ({ page, context, request }) => {
  const name = "B-078 crop export";
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await request.post("/api/content", { data: { dir: LIB } });
  try {
    await installProbe(page);
    await page.goto("/");
    const [, edited] = await loadScene(page, name);
    const EDGE = { x: -2000, y: 0, width: 4000, height: 200 };
    await page.evaluate(([id, edit]) => window.__spineViewer.scene.setSpriteSpineEdits(id, edit), [edited, { ...EDIT, crop: EDGE }]);
    const exporting = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/export");
    await page.locator("#export-btn").click();
    expect((await exporting).ok()).toBe(true);
    const root = join(EXPORTS, name);
    try {
      const packageUrl = new URL(`/.fixtures/exports/${encodeURIComponent(name)}/`, page.url()).href;
      const offline = await context.newPage();
      offline.on("pageerror", (e) => errors.push(String(e)));
      await offline.route("**/*", (route) => (route.request().url().startsWith(packageUrl) ? route.continue() : route.abort()));
      await installProbe(offline);
      await offline.goto(`${packageUrl}index.html`);
      await offline.waitForFunction(() => window.__lwpg?.ready === true, undefined, { timeout: 40000 });
      await expect.poll(() => offline.evaluate(() => window.cropProbe.ready()), { timeout: 40000 }).toBe(true);
      const probe = (fn, ...args) => offline.evaluate(([f, a]) => window.cropProbe[f](...a), [fn, args]);
      expect((await probe("geometry", 0)).crop).toEqual(CROP);
      expect((await probe("geometry", 1)).crop).toEqual(EDGE);
      expect(await probe("alpha", 0, LEGS, true)).toBe(64);
      expect(await probe("alpha", 0, LEGS)).toBe(0);
      expect(await probe("alpha", 0, TORSO)).toBeGreaterThan(0);
      expect(await probe("alpha", 1, TORSO)).toBe(0);
      expect(errors).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(join(EXPORTS, `${name}.zip`), { force: true });
    }
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});
