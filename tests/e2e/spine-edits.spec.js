/**
 * B-052 per-sprite Spine edits (`spineEdits`) and B-061 hitboxes outside the
 * artwork. Two sprites of the same Spine asset with a `.spinal.json`: one
 * carries a scene edit that replaces the file companion for it only (slot
 * defaults, hitboxes, actions); the sibling keeps the file companion. Driven
 * through `window.__spineViewer.scene` (the SceneController) and, for the
 * export, the offline package's `window.__lwpg` probe.
 *
 * INDEX
 *   writeLibrary    temporary one-character library with a file companion
 *   installProbe    page helpers: sprites, visible slots, hitbox-only points, track
 *   loadScene       import the two-sprite scene and wait for both companions
 */
import { test, expect } from "playwright/test";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { importSceneSprites } from "./helpers.js";

const ROOT = process.cwd();
const TMP = join(ROOT, ".fixtures", "tmp-spine-edits");
const LIB = join(TMP, "lib");
const EXPORTS = join(ROOT, ".fixtures", "exports");
const CACHE = join(ROOT, ".fixtures", "cache", "4.1");

/** File companion: head hitbox -> jump, no default parts. */
const FILE = {
  spinal: 2,
  hitboxes: [{
    id: "h1", name: "Head", bone: "head",
    shape: { type: "polygon", points: [-150, -150, 150, -150, 150, 150, -150, 150] },
    action: { steps: [{ type: "animation", name: "jump" }] },
  }],
};
/** Scene edit: hides the gun and puts a wide hitbox (reaching past the artwork) on the head -> run. */
const EDIT = {
  spinal: 2,
  parts: { hidden: ["gun"] },
  defaultAction: null,
  hitboxes: [{
    id: "e1", name: "Aura", bone: "head",
    shape: { type: "polygon", points: [-450, -450, 450, -450, 450, 450, -450, 450] },
    action: { steps: [{ type: "animation", name: "run" }], endIdle: null },
  }],
};
const SPRITES = [
  { characterId: "hero", animation: "idle", clickAnimation: "none", x: 0.25, y: 0.6, scale: 0.5, spineEdits: EDIT },
  { characterId: "hero", animation: "idle", clickAnimation: "none", x: 0.75, y: 0.6, scale: 0.5 },
];

/** In: none. Out: none; writes LIB/hero with the cached 4.1 spineboy and FILE. */
function writeLibrary() {
  const folder = join(LIB, "hero");
  mkdirSync(folder, { recursive: true });
  copyFileSync(join(CACHE, "spineboy-pro.skel"), join(folder, "hero.skel"));
  copyFileSync(join(CACHE, "spineboy.atlas"), join(folder, "hero.atlas"));
  copyFileSync(join(CACHE, "spineboy.png"), join(folder, "spineboy.png"));
  writeFileSync(join(folder, "hero.spinal.json"), JSON.stringify(FILE));
}

/** In: page (before navigation). Out: none; defines window.editProbe.
 * Why: the editor and the offline package expose models differently; both share these reads. */
async function installProbe(page) {
  await page.addInitScript(() => {
    const models = () => window.__spineViewer?.players ?? window.__lwpg?.stage.drawOrder() ?? [];
    const size = () => { const c = document.getElementById("stage-canvas"); return [c.clientWidth, c.clientHeight]; };
    window.editProbe = {
      /** Models ordered left to right (the edited sprite is on the left). */
      byX: () => {
        const [w, h] = size();
        return models().slice().sort((a, b) => a.modelRect(w, h).left - b.modelRect(w, h).left);
      },
      ready: () => {
        const all = models();
        return all.length === 2 && all.every((m) => m.skeleton && m.companion && m.modelRect(1, 1));
      },
      /** Visible slot names anywhere on the stage, per model left to right. */
      visibleSlots: () => {
        const [w, h] = size();
        return window.editProbe.byX().map((m) => m.slotsInRect(0, 0, w, h, w, h));
      },
      /** Effective hitbox ids per model, left to right. */
      hitboxIds: () => window.editProbe.byX().map((m) => m.effectiveCompanion?.hitboxes.map((b) => b.id) ?? null),
      /** A stage point inside model i's effective hitbox but on no artwork of any model, or null. */
      outsidePoint: (i) => {
        const [w, h] = size(), all = models(), m = window.editProbe.byX()[i];
        for (let y = 5; y < h; y += 6) {
          for (let x = 5; x < w; x += 6) {
            if (m.companionHitboxAt(x, y, w, h) && !all.some((o) => o.hitTest(x, y, w, h))) return { x, y };
          }
        }
        return null;
      },
      /** A stage point on model i's artwork inside its effective hitbox, or null. */
      insidePoint: (i) => {
        const [w, h] = size(), m = window.editProbe.byX()[i], r = m.modelRect(w, h);
        for (let y = r.top; y < r.bottom; y += 4) {
          for (let x = r.left; x < r.right; x += 4) if (m.hitTest(x, y, w, h) && m.companionHitboxAt(x, y, w, h)) return { x, y };
        }
        return null;
      },
      track: (i) => window.editProbe.byX()[i].state.tracks[0]?.animation?.name ?? null,
    };
  });
}

/** In: page on the editor with LIB as content. Out: [editedId, siblingId] sprite ids once both companions loaded. */
async function loadScene(page, name) {
  await page.waitForFunction(() => window.__spineViewer?.CHARACTERS.length === 1);
  await importSceneSprites(page, name, SPRITES);
  await expect.poll(() => page.evaluate(() => window.editProbe.ready()), { timeout: 40000 }).toBe(true);
  return page.evaluate(() => {
    const scene = window.__spineViewer.scene;
    return window.editProbe.byX().map((m) => scene.findSpriteByModel(m).id);
  });
}

test.beforeAll(() => {
  rmSync(TMP, { recursive: true, force: true });
  writeLibrary();
});
test.afterAll(() => rmSync(TMP, { recursive: true, force: true }));

test("spineEdits replace the file companion for one sprite and survive save/reload", async ({ page, request }) => {
  await request.post("/api/content", { data: { dir: LIB } });
  try {
    await installProbe(page);
    await page.goto("/");
    const [edited, sibling] = await loadScene(page, "B-052 spine edits");

    // Per sprite: the edited one acts on EDIT, the sibling on the file; `companion` stays the file.
    expect(await page.evaluate(() => window.editProbe.hitboxIds())).toEqual([["e1"], ["h1"]]);
    expect(await page.evaluate(() => window.editProbe.byX().map((m) => m.companion.hitboxes[0].id))).toEqual(["h1", "h1"]);
    const stored = await page.evaluate(([a, b]) => {
      const s = window.__spineViewer.scene;
      return [s.getSpriteSpineEdits(a), s.getSpriteSpineEdits(b)];
    }, [edited, sibling]);
    expect(stored[0].parts.hidden).toEqual(["gun"]);
    expect(stored[0].hitboxes[0].id).toBe("e1");
    expect(stored[1]).toBeNull();

    // Slot defaults: only the edited sprite hides the gun.
    let slots = await page.evaluate(() => window.editProbe.visibleSlots());
    expect(slots[0]).not.toContain("gun");
    expect(slots[1]).toContain("gun");

    // Clicks: each sprite plays its own effective hitbox action.
    // Find and press in one evaluate: the hitbox follows an animated bone, so a point found
    // in an earlier evaluate can fall outside it by the time of the press.
    for (const [i, track] of [[0, "run"], [1, "jump"]]) {
      const pressed = await page.evaluate((i) => {
        const s = window.__spineViewer.scene, m = window.editProbe.byX()[i], p = window.editProbe.insidePoint(i);
        if (p) s.pressSprite(s.findSpriteByModel(m), p.x, p.y);
        return p !== null;
      }, i);
      expect(pressed, `point ${i}`).toBe(true);
      expect(await page.evaluate((i) => window.editProbe.track(i), i)).toBe(track);
    }

    // Saved in the scene file (sibling without the key), and restored after a reload.
    const file = await page.evaluate(async () => JSON.parse(JSON.stringify(await window.__spineViewer.scenes.fileObject())));
    const saved = file.state.sprites.map((s) => s.spineEdits ?? null);
    expect(saved.filter(Boolean)).toHaveLength(1);
    expect(saved.filter(Boolean)[0]).toEqual(JSON.parse(JSON.stringify(stored[0])));
    await page.reload();
    await expect.poll(() => page.evaluate(() => window.editProbe.ready()), { timeout: 40000 }).toBe(true);
    expect(await page.evaluate(() => window.editProbe.hitboxIds())).toEqual([["e1"], ["h1"]]);
    slots = await page.evaluate(() => window.editProbe.visibleSlots());
    expect(slots[0]).not.toContain("gun");
    expect(slots[1]).toContain("gun");

    // Setter: invalid edits are refused; null clears back to the file companion.
    const result = await page.evaluate(() => {
      const s = window.__spineViewer.scene, [a] = window.editProbe.byX().map((m) => s.findSpriteByModel(m).id);
      const flags = [s.setSpriteSpineEdits(a, { spinal: 1 }), s.setSpriteSpineEdits(a, { spinal: 2, hitboxes: [{ id: "" }] })];
      let emitted = 0;
      const off = s.on("settingsApplied", () => emitted++);
      flags.push(s.setSpriteSpineEdits(a, null), s.getSpriteSpineEdits(a));
      off();
      return { flags, emitted };
    });
    expect(result).toEqual({ flags: [false, false, true, null], emitted: 1 });
    expect(await page.evaluate(() => window.editProbe.hitboxIds())).toEqual([["h1"], ["h1"]]);
    expect((await page.evaluate(() => window.editProbe.visibleSlots()))[0]).toContain("gun");
    const after = await page.evaluate(async () => (await window.__spineViewer.scenes.fileObject()).state.sprites);
    expect(after.some((s) => "spineEdits" in s)).toBe(false);
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});

test("B-061: a hitbox outside the artwork receives the press through spriteForPress", async ({ page, request }) => {
  await request.post("/api/content", { data: { dir: LIB } });
  try {
    await installProbe(page);
    await page.goto("/");
    const [edited] = await loadScene(page, "B-061 hitbox outside artwork");
    // Point lookup and press share one evaluate: the hitbox follows an animated bone.
    const out = await page.evaluate(() => {
      const s = window.__spineViewer.scene, p = window.editProbe.outsidePoint(0);
      if (!p) return null;
      // The bug: the artwork hit test finds nothing there, so the old routing pressed nothing.
      const byArtwork = s.spriteAtPoint(p.x, p.y);
      const target = s.spriteForPress(p.x, p.y);
      s.pressSprite(target, p.x, p.y);
      return { byArtwork: byArtwork?.id ?? null, target: target?.id ?? null, track: window.editProbe.track(0) };
    });
    expect(out).toEqual({ byArtwork: null, target: edited, track: "run" });

    // Off every hitbox, spriteForPress falls back to the artwork hit test.
    const fallback = await page.evaluate(() => {
      const s = window.__spineViewer.scene;
      return [s.spriteForPress(1, 1), s.spriteAtPoint(1, 1)].map((x) => x?.id ?? null);
    });
    expect(fallback).toEqual([null, null]);

    // A hidden sprite (applyHidden in the editor) does not take presses on its hitbox.
    const hidden = await page.evaluate((id) => {
      const s = window.__spineViewer.scene, p = window.editProbe.outsidePoint(0);
      if (!p) return "no point";
      s.setSpriteHidden(id, true);
      const r = s.spriteForPress(p.x, p.y)?.id ?? null;
      s.setSpriteHidden(id, false);
      return r;
    }, edited);
    expect(hidden).toBeNull();
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});

test("spineEdits survive an offline export", async ({ page, context, request }) => {
  const name = "B-052 spine edits export";
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await request.post("/api/content", { data: { dir: LIB } });
  try {
    await installProbe(page);
    await page.goto("/");
    await loadScene(page, name);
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
      await expect.poll(() => offline.evaluate(() => window.editProbe.ready()), { timeout: 40000 }).toBe(true);
      expect(await offline.evaluate(() => window.editProbe.hitboxIds())).toEqual([["e1"], ["h1"]]);
      const slots = await offline.evaluate(() => window.editProbe.visibleSlots());
      expect(slots[0]).not.toContain("gun");
      expect(slots[1]).toContain("gun");
      expect(errors).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(join(EXPORTS, `${name}.zip`), { force: true });
    }
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});
