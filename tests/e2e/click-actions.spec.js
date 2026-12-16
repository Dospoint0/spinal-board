/**
 * B-009: wallpaper click routing through `.spinal.json` companions. A click on
 * a Spine sprite plays the companion action at that point (hitbox, else the
 * default on artwork); a click during a running finite action is ignored; endIdle
 * loops afterwards. A looping set (B-065) repeats all its steps, never reaches
 * endIdle and does not block clicks: a click starts the clicked action. Sprites
 * without a companion keep the legacy click path. A hitbox whose action has no steps
 * counts as absent: the click falls through to the default (owner, 2026-12-15).
 * Every click also plays the sprite's voice line and bubble; an action with its own
 * bubble shows only that bubble (owner, 2026-12-15; B-069; editor test). The looper's hitbox
 * uses a combined B-069 step (bubble + animation together), also through the export.
 * Covered in the editor's Preview mode (and Edit mode gating) and an offline
 * exported package; B-062: the live page (`wallpaper.html`, reading the
 * editor's current scene from localStorage) plays a hitbox action.
 *
 * INDEX
 *   writeLibrary    temporary hero (empty stage-wide hitbox + head hitbox + default) / looper (hitbox + looping default) / plain library
 *   installProbe    page helpers: models by role, stable click points, track name
 *   readRoles       per-role { track, active } snapshot
 *   clickAt         mouse click at a stage point on #stage-canvas
 *   expectRouting   the shared click assertions for one page
 *   expectHitboxPlays  the hero hitbox click plays its action, then its endIdle
 *   expectVoiceAndBubble  action clicks still play the voice line and one bubble
 */
import { test, expect } from "playwright/test";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { importSceneSprites } from "./helpers.js";

const ROOT = process.cwd();
const TMP = join(ROOT, ".fixtures", "tmp-click-actions");
const LIB = join(TMP, "lib");
const EXPORTS = join(ROOT, ".fixtures", "exports");
const CACHE = join(ROOT, ".fixtures", "cache", "4.1");

const HERO = {
  spinal: 2,
  defaultAction: { steps: [{ type: "animation", name: "shoot", repeat: 2 }], endIdle: "run" },
  hitboxes: [{
    // Owner 2026-12-15: a hitbox without steps counts as absent. This one covers the whole stage
    // and comes first, so every default / head / other-sprite click below falls through it.
    id: "h0", name: "Empty", bone: "root",
    shape: { type: "polygon", points: [-5000, -5000, 5000, -5000, 5000, 5000, -5000, 5000] },
    action: { steps: [] },
  }, {
    id: "h1", name: "Head", bone: "head",
    shape: { type: "polygon", points: [-150, -150, 150, -150, 150, 150, -150, 150] },
    action: { steps: [{ type: "animation", name: "jump" }], endIdle: "walk" },
  }],
};
const LOOPER = {
  spinal: 2,
  defaultAction: { loop: true, steps: [{ type: "animation", name: "jump" }, { type: "animation", name: "walk" }], endIdle: "run" },
  // B-069 combined step: the bubble and the animation start together (a bubble-only step
  // would wait for its bubble to go before the animation).
  hitboxes: [{ ...HERO.hitboxes[1], action: { steps: [{ bubble: { line: "next" }, animation: { name: "shoot", repeat: 2 } }], endIdle: "aim" } }],
};

const SPRITES = [
  { characterId: "hero", animation: "idle", clickAnimation: "none", x: 0.2, y: 0.5, scale: 0.6 },
  { characterId: "looper", animation: "idle", clickAnimation: "shoot", x: 0.5, y: 0.5, scale: 0.6 },
  { characterId: "plain", animation: "idle", clickAnimation: "shoot", x: 0.8, y: 0.5, scale: 0.6 },
];

/** In: none. Out: none; writes the three-character library under LIB.
 * Why: the cached spineboy with two companions and one without. */
function writeLibrary() {
  for (const stem of ["hero", "looper", "plain"]) {
    const folder = join(LIB, stem);
    mkdirSync(folder, { recursive: true });
    copyFileSync(join(CACHE, "spineboy-pro.skel"), join(folder, `${stem}.skel`));
    copyFileSync(join(CACHE, "spineboy.atlas"), join(folder, `${stem}.atlas`));
    copyFileSync(join(CACHE, "spineboy.png"), join(folder, "spineboy.png"));
  }
  writeFileSync(join(LIB, "hero", "hero.spinal.json"), JSON.stringify(HERO));
  writeFileSync(join(LIB, "looper", "looper.spinal.json"), JSON.stringify(LOOPER));
}

/** In: page (before navigation). Out: none; defines window.clickProbe.
 * Why: editor and wallpapers expose models differently; the probe finds each
 *   role by its companion and picks click points well inside one region. */
async function installProbe(page) {
  await page.addInitScript(() => {
    const models = () => window.__spineViewer?.players ?? window.__lwpg?.stage.drawOrder() ?? [];
    const role = (m) => (!m.companion ? "plain" : m.companion.defaultAction?.loop ? "looper" : "hero");
    const size = () => { const c = document.getElementById("stage-canvas"); return [c.clientWidth, c.clientHeight]; };
    /** Class of a stage point: only `m` under it, then which action it resolves to. */
    const classify = (all, m, x, y, w, h) => {
      if (!m.hitTest(x, y, w, h) || all.some((o) => o !== m && !o.hidden && o.hitTest(x, y, w, h))) return null;
      const a = m.spineActionAtPoint(x, y, w, h);
      if (!m.companion) return "artwork";
      if (a && a === m.companion.hitboxes.find((hb) => hb.id === "h1")?.action) return "hitbox";
      if (a && a === m.companion.defaultAction) return "default";
      return null;
    };
    window.clickProbe = {
      ready: () => {
        const all = models();
        return all.length === 3 && all.every((m) => m.skeleton && m.modelRect(1, 1)) &&
          all.filter((m) => m.companion).length === 2;
      },
      model: (r) => models().find((m) => role(m) === r),
      /** Stage point of class `cls` on role `r` whose ±10 px neighbours share it, nearest the class centroid. */
      point: (r, cls) => {
        const all = models(), m = all.find((x) => role(x) === r), [w, h] = size();
        const rect = m.modelRect(w, h), pts = [];
        for (let y = rect.top; y <= rect.bottom; y += 5) {
          for (let x = rect.left; x <= rect.right; x += 5) if (classify(all, m, x, y, w, h) === cls) pts.push([x, y]);
        }
        const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
        const solid = pts.filter(([x, y]) => [[10, 0], [-10, 0], [0, 10], [0, -10]]
          .every(([dx, dy]) => classify(all, m, x + dx, y + dy, w, h) === cls));
        solid.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
        return solid[0] ? { x: solid[0][0], y: solid[0][1] } : null;
      },
      read: (r) => {
        const m = window.clickProbe.model(r);
        return { track: m.state.tracks[0]?.animation?.name ?? null, active: m.spineActionActive };
      },
    };
  });
}

/** In: page, role. Out: { track, active } of that role's model. */
const readRoles = (page, r) => page.evaluate((r) => window.clickProbe.read(r), r);

/** In: page, stage point, optional { hold } to press without releasing.
 * Why: the editor and both wallpapers draw on #stage-canvas at stage px. */
async function clickAt(page, p, { hold = false } = {}) {
  const box = await page.locator("#stage-canvas").boundingBox();
  await page.mouse.move(box.x + p.x, box.y + p.y);
  await page.mouse.down();
  if (!hold) await page.mouse.up();
}

/** In: page with the three sprites loaded and the probe installed.
 * Out: none; asserts hitbox, ignore-while-running, endIdle, default, looping set repeat and
 *   click-through, and the plain sprite's legacy click. */
async function expectRouting(page) {
  await expect.poll(() => page.evaluate(() => window.clickProbe?.ready() ?? false), { timeout: 40000 }).toBe(true);
  const head = await page.evaluate(() => window.clickProbe.point("hero", "hitbox"));
  const body = await page.evaluate(() => window.clickProbe.point("hero", "default"));
  expect(head).not.toBeNull();
  expect(body).not.toBeNull();

  // Hitbox: plays its action; a second click (on the default region) while it runs is ignored.
  await clickAt(page, head);
  expect(await readRoles(page, "hero")).toEqual({ track: "jump", active: true });
  await clickAt(page, body);
  expect(await readRoles(page, "hero")).toEqual({ track: "jump", active: true });
  // After the steps: endIdle loops and clicks are accepted again.
  await expect.poll(() => readRoles(page, "hero"), { timeout: 10000 }).toEqual({ track: "walk", active: false });

  // Artwork outside playable hitboxes (inside the empty one): the default action, then its endIdle.
  await clickAt(page, body);
  expect(await readRoles(page, "hero")).toEqual({ track: "shoot", active: true });
  await expect.poll(() => readRoles(page, "hero"), { timeout: 10000 }).toEqual({ track: "run", active: false });

  // Looping set: plays all its steps, then starts again from the first; never reaches endIdle.
  const loopBody = await page.evaluate(() => window.clickProbe.point("looper", "default"));
  expect(loopBody).not.toBeNull();
  await clickAt(page, loopBody);
  expect(await readRoles(page, "looper")).toEqual({ track: "jump", active: false });
  const fast = { timeout: 10000, intervals: [25] };
  await expect.poll(() => readRoles(page, "looper"), fast).toEqual({ track: "walk", active: false });
  await expect.poll(() => readRoles(page, "looper"), fast).toEqual({ track: "jump", active: false });
  await expect.poll(() => readRoles(page, "looper"), fast).toEqual({ track: "walk", active: false });
  // A click during the looping set is not ignored: it starts the clicked (finite) action.
  // The head hitbox follows its bone, so find it on the current pose.
  const loopHead = await page.evaluate(() => window.clickProbe.point("looper", "hitbox"));
  expect(loopHead).not.toBeNull();
  await clickAt(page, loopHead);
  expect(await readRoles(page, "looper")).toEqual({ track: "shoot", active: true });
  await expect.poll(() => readRoles(page, "looper"), { timeout: 10000 }).toEqual({ track: "aim", active: false });

  // A sprite without a companion: legacy hold-to-play click animation.
  const p = await page.evaluate(() => window.clickProbe.point("plain", "artwork"));
  expect(p).not.toBeNull();
  await clickAt(page, p, { hold: true });
  expect(await readRoles(page, "plain")).toEqual({ track: "shoot", active: false });
  await page.mouse.up();
}

/** In: page with the three sprites loaded and the probe installed.
 * Out: none; asserts the hero hitbox click plays its (non-looping) action, then endIdle.
 * Why: the live page check needs only the hitbox path, not the full routing set. */
async function expectHitboxPlays(page) {
  await expect.poll(() => page.evaluate(() => window.clickProbe?.ready() ?? false), { timeout: 40000 }).toBe(true);
  const head = await page.evaluate(() => window.clickProbe.point("hero", "hitbox"));
  expect(head).not.toBeNull();
  await clickAt(page, head);
  expect(await readRoles(page, "hero")).toEqual({ track: "jump", active: true });
  await expect.poll(() => readRoles(page, "hero"), { timeout: 10000 }).toEqual({ track: "walk", active: false });
}

/** In: editor page after expectRouting (hero in its endIdle, looper in its hitbox endIdle).
 * Out: none; asserts a default-action click plays voice + sprite bubble with the action, and a
 *   hitbox action with a bubble step plays voice and shows only the action's bubble.
 * Why: owner 2026-12-15: actions replace only the click animation. Voice calls are counted at
 *   `playSpriteAudio` (the temporary library has no audio files). */
async function expectVoiceAndBubble(page) {
  // Back to the calm idle pose (as at the start of expectRouting) and let the mix settle,
  // so click points sampled below stay put.
  await page.evaluate(() => { for (const r of ["hero", "looper"]) window.clickProbe.model(r).setAnimation("idle"); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => {
    const { scene } = window.__spineViewer;
    const calls = (window.clickCalls = { voice: 0, bubble: 0 });
    const voice = scene.playSpriteAudio.bind(scene), bubble = scene.showSpriteBubble.bind(scene);
    scene.playSpriteAudio = (sprite) => { calls.voice++; return voice(sprite); };
    scene.showSpriteBubble = (sprite) => { calls.bubble++; return bubble(sprite); };
    for (const r of ["hero", "looper"]) {
      const sprite = scene.findSpriteByModel(window.clickProbe.model(r));
      scene.setSpriteBubble(sprite.id, { shape: "speech", lines: [`${r} line`] });
    }
  });
  const calls = () => page.evaluate(() => ({ ...window.clickCalls }));
  const bubbleOf = (r) => page.evaluate((r) => {
    const { scene } = window.__spineViewer;
    return scene.bubbleKeys().includes(scene.findSpriteByModel(window.clickProbe.model(r)).id);
  }, r);
  const body = await page.evaluate(() => window.clickProbe.point("hero", "default"));
  await clickAt(page, body);
  expect(await readRoles(page, "hero")).toEqual({ track: "shoot", active: true });
  expect(await calls()).toEqual({ voice: 1, bubble: 1 });
  await expect.poll(() => bubbleOf("hero")).toBe(true);
  // Ignored while the finite action runs: no second voice line or bubble.
  await clickAt(page, body);
  expect(await calls()).toEqual({ voice: 1, bubble: 1 });

  const head = await page.evaluate(() => window.clickProbe.point("looper", "hitbox"));
  await clickAt(page, head);
  expect(await readRoles(page, "looper")).toEqual({ track: "shoot", active: true });
  // One bubble: the action's bubble step, not a second one from the click.
  expect(await calls()).toEqual({ voice: 2, bubble: 2 });
  await expect.poll(() => bubbleOf("looper")).toBe(true);
  await expect.poll(() => readRoles(page, "looper"), { timeout: 10000 }).toEqual({ track: "aim", active: false });
}

test.beforeAll(() => {
  rmSync(TMP, { recursive: true, force: true });
  writeLibrary();
});
test.afterAll(() => rmSync(TMP, { recursive: true, force: true }));

test("editor: Preview routes clicks through companions; Edit mode does not", async ({ page, request }) => {
  await request.post("/api/content", { data: { dir: LIB } });
  try {
    await installProbe(page);
    await page.goto("/");
    await page.waitForFunction(() => window.__spineViewer?.CHARACTERS.length === 3);
    await importSceneSprites(page, "B-009 click routing editor", SPRITES);
    await expectRouting(page);
    await expectVoiceAndBubble(page);

    // Edit mode: the click selects or drags, never presses.
    await page.locator("#edit-btn").click();
    const head = await page.evaluate(() => window.clickProbe.point("hero", "hitbox"));
    const before = await readRoles(page, "hero");
    await clickAt(page, head);
    expect(await readRoles(page, "hero")).toEqual(before);
    await page.locator("#edit-btn").click();
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});

test("live wallpaper page plays a hitbox action (B-062)", async ({ page, context, request }) => {
  const errors = [];
  await request.post("/api/content", { data: { dir: LIB } });
  try {
    // The editor saves the imported scene as current; wallpaper.html reads it from localStorage.
    await page.goto("/");
    await page.waitForFunction(() => window.__spineViewer?.CHARACTERS.length === 3);
    await importSceneSprites(page, "B-062 live wallpaper click", SPRITES);
    await expect.poll(() => page.evaluate(() => window.__spineViewer.players.filter((m) => m.companion).length)).toBe(2);

    const live = await context.newPage();
    live.on("pageerror", (e) => errors.push(String(e)));
    await installProbe(live);
    await live.goto("/wallpaper.html");
    await live.waitForFunction(() => window.__lwpg?.ready === true, undefined, { timeout: 40000 });
    await expectHitboxPlays(live);
    expect(errors).toEqual([]);
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});

test("offline export routes clicks through companions", async ({ page, context, request }) => {
  const name = "B-009 click routing export";
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await request.post("/api/content", { data: { dir: LIB } });
  try {
    await page.goto("/");
    await page.waitForFunction(() => window.__spineViewer?.CHARACTERS.length === 3);
    await importSceneSprites(page, name, SPRITES);
    await expect.poll(() => page.evaluate(() => window.__spineViewer.players.filter((m) => m.companion).length)).toBe(2);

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
      await expectRouting(offline);
      expect(errors).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(join(EXPORTS, `${name}.zip`), { force: true });
    }
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});
