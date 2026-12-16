/**
 * B-087 (b) hold trigger: pressing and holding a hitbox (or the sprite: the default) plays its
 * hold action. Where no hold action exists at the point, a press behaves exactly as before
 * (click action on press). Where one exists the press waits: a release before the threshold
 * plays the click (with the voice/bubble defaults), holding past it plays the hold action
 * instead (a looping hold set loops while held, then finishes its current pass after release
 * and returns to idle; Q18). Click and hold resolve separately (a hitbox with only a
 * hold action lets a quick click fall through to the default click). A press while a finite
 * action runs is ignored entirely. Editor Preview and an offline export.
 *
 * INDEX
 *   writeLibrary    temporary library: holder (click + hold actions) and clicker (click only)
 *   installProbe    page helpers: models by role, stable press points, track
 *   pressAt / readRole   mouse press at a stage point / { track, active } of a role
 *   expectHolds     the shared press assertions for one page (incl. Q18 looping hold release)
 *   (editor test also covers scene.endSpineActionAfterPass, Q19 Option A)
 */
import { test, expect } from "playwright/test";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { importSceneSprites } from "./helpers.js";

const ROOT = process.cwd();
const TMP = join(ROOT, ".fixtures", "tmp-hold-actions");
const LIB = join(TMP, "lib");
const EXPORTS = join(ROOT, ".fixtures", "exports");
const CACHE = join(ROOT, ".fixtures", "cache", "4.1");
/** Comfortably past the runtime's HOLD_THRESHOLD_MS (450 ms, owner 2026-12-16) / comfortably before it. */
const LONG = 900, SHORT = 60;
/** Poll options that catch each step of a looping set. */
const FAST = { timeout: 10000, intervals: [25] };

const HEAD = { type: "polygon", points: [-150, -150, 150, -150, 150, 150, -150, 150] };
const HOLDER = {
  spinal: 2,
  defaultAction: { steps: [{ animation: { name: "shoot" } }], endIdle: "run" },
  defaultHoldAction: { steps: [{ animation: { name: "jump" } }], endIdle: "walk" },
  // Head: a hold action only (looping set); its click falls through to the default click.
  hitboxes: [{
    id: "h1", name: "Head", bone: "head", shape: HEAD, action: { steps: [] },
    holdAction: { loop: true, steps: [{ animation: { name: "aim" } }, { animation: { name: "run" } }] },
  }],
};
const CLICKER = { spinal: 2, defaultAction: { steps: [{ animation: { name: "shoot" } }], endIdle: "run" } };
const SPRITES = [
  { characterId: "holder", animation: "idle", clickAnimation: "none", x: 0.3, y: 0.5, scale: 0.6 },
  { characterId: "clicker", animation: "idle", clickAnimation: "none", x: 0.7, y: 0.5, scale: 0.6 },
];

/** In: none. Out: none; writes the two-character library under LIB (cached 4.1 spineboy). */
function writeLibrary() {
  for (const [stem, companion] of [["holder", HOLDER], ["clicker", CLICKER]]) {
    const folder = join(LIB, stem);
    mkdirSync(folder, { recursive: true });
    copyFileSync(join(CACHE, "spineboy-pro.skel"), join(folder, `${stem}.skel`));
    copyFileSync(join(CACHE, "spineboy.atlas"), join(folder, `${stem}.atlas`));
    copyFileSync(join(CACHE, "spineboy.png"), join(folder, "spineboy.png"));
    writeFileSync(join(folder, `${stem}.spinal.json`), JSON.stringify(companion));
  }
}

/** In: page (before navigation). Out: none; defines window.holdProbe.
 * Why: the editor and the offline package expose models differently. */
async function installProbe(page) {
  await page.addInitScript(() => {
    const models = () => window.__spineViewer?.players ?? window.__lwpg?.stage.drawOrder() ?? [];
    const role = (m) => (m.companion?.defaultHoldAction ? "holder" : "clicker");
    const size = () => { const c = document.getElementById("stage-canvas"); return [c.clientWidth, c.clientHeight]; };
    /** "head" (hold hitbox), "body" (default hold on artwork) or "click" (clicker artwork), else null. */
    const classify = (all, m, x, y, w, h) => {
      if (all.some((o) => o !== m && o.hitTest(x, y, w, h))) return null;
      if (role(m) === "clicker") return m.hitTest(x, y, w, h) ? "click" : null;
      const c = m.effectiveCompanion;
      const hold = m.spineActionAtPoint(x, y, w, h, undefined, "hold");
      if (hold && hold === c.hitboxes[0].holdAction) return "head";
      if (hold && hold === c.defaultHoldAction && m.spineActionAtPoint(x, y, w, h) === c.defaultAction) return "body";
      return null;
    };
    window.holdProbe = {
      ready: () => {
        const all = models();
        return all.length === 2 && all.every((m) => m.skeleton && m.companion && m.modelRect(1, 1));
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
        const m = window.holdProbe.model(r);
        return { track: m.state.tracks[0]?.animation?.name ?? null, active: m.spineActionActive };
      },
      /** Records role `r`'s track name on every frame where it changes, until `recorded()`. */
      record: (r) => {
        const seen = (window.holdProbe.seen = []);
        const tick = () => {
          if (window.holdProbe.seen !== seen) return;
          const name = window.holdProbe.read(r).track;
          if (seen[seen.length - 1] !== name) seen.push(name);
          requestAnimationFrame(tick);
        };
        tick();
      },
      recorded: () => { const seen = window.holdProbe.seen; window.holdProbe.seen = null; return seen; },
      /** Back to the calm idle pose (cancels actions), so sampled points stay put. */
      calm: () => { for (const m of models()) m.setAnimation("idle"); },
    };
  });
}

/** In: page, role. Out: { track, active } of that role's model. */
const readRole = (page, r) => page.evaluate((r) => window.holdProbe.read(r), r);

/** In: page, stage point. Out: none; moves there and presses the mouse (no release). */
async function pressAt(page, p) {
  const box = await page.locator("#stage-canvas").boundingBox();
  await page.mouse.move(box.x + p.x, box.y + p.y);
  await page.mouse.down();
}

/** In: page, role, point class. Out: a fresh stable point after returning to idle. */
async function freshPoint(page, r, cls) {
  await page.evaluate(() => window.holdProbe.calm());
  await page.waitForTimeout(600);
  const p = await page.evaluate(([r, c]) => window.holdProbe.point(r, c), [r, cls]);
  expect(p).not.toBeNull();
  return p;
}

/** In: page with both sprites loaded and the probe installed. Out: none; asserts B-087 press rules. */
async function expectHolds(page) {
  await expect.poll(() => page.evaluate(() => window.holdProbe?.ready() ?? false), { timeout: 40000 }).toBe(true);

  // No hold action at the point: the click action plays on press, as before.
  let p = await freshPoint(page, "clicker", "click");
  await pressAt(page, p);
  expect(await readRole(page, "clicker")).toEqual({ track: "shoot", active: true });
  await page.mouse.up();

  // Hold action at the point: the press waits; a quick release plays the click action.
  p = await freshPoint(page, "holder", "body");
  await pressAt(page, p);
  expect(await readRole(page, "holder")).toEqual({ track: "idle", active: false });
  await page.waitForTimeout(SHORT);
  await page.mouse.up();
  expect(await readRole(page, "holder")).toEqual({ track: "shoot", active: true });
  await expect.poll(() => readRole(page, "holder"), { timeout: 10000 }).toEqual({ track: "run", active: false });

  // Holding past the threshold plays the hold action instead; the release adds nothing.
  p = await freshPoint(page, "holder", "body");
  await pressAt(page, p);
  await expect.poll(() => readRole(page, "holder"), { timeout: 3000, intervals: [25] }).toEqual({ track: "jump", active: true });
  await page.waitForTimeout(LONG - 450);
  await page.mouse.up();
  expect(await readRole(page, "holder")).toEqual({ track: "jump", active: true });
  // Ignored while the finite hold action runs: a quick press plays no click on release.
  await pressAt(page, p);
  await page.waitForTimeout(SHORT);
  await page.mouse.up();
  expect(await readRole(page, "holder")).toEqual({ track: "jump", active: true });
  await expect.poll(() => readRole(page, "holder"), { timeout: 10000 }).toEqual({ track: "walk", active: false });

  // A hitbox with only a hold action: a quick click falls through to the default click;
  // holding plays its looping hold set (repeats while held, never blocks).
  p = await freshPoint(page, "holder", "head");
  await pressAt(page, p);
  await page.waitForTimeout(SHORT);
  await page.mouse.up();
  expect(await readRole(page, "holder")).toEqual({ track: "shoot", active: true });
  p = await freshPoint(page, "holder", "head");
  await pressAt(page, p);
  await expect.poll(() => readRole(page, "holder"), FAST).toEqual({ track: "aim", active: false });
  await expect.poll(() => readRole(page, "holder"), FAST).toEqual({ track: "run", active: false });
  await expect.poll(() => readRole(page, "holder"), FAST).toEqual({ track: "aim", active: false });
  // Q18: released, it finishes the current pass (the rest of aim, then run), then returns to
  // idle and stays (frame-by-frame record: no further pass after the release).
  await page.evaluate(() => window.holdProbe.record("holder"));
  await page.mouse.up();
  await expect.poll(() => readRole(page, "holder"), FAST).toEqual({ track: "idle", active: false });
  expect(await page.evaluate(() => window.holdProbe.model("holder").spineActionRun)).toBeNull();
  await page.waitForTimeout(1500);
  expect(await readRole(page, "holder")).toEqual({ track: "idle", active: false });
  // Starts at "aim", or at "run" if the step changed just before the release.
  const seen = await page.evaluate(() => window.holdProbe.recorded());
  expect(seen[0] === "aim" ? seen : ["aim", ...seen]).toEqual(["aim", "run", "idle"]);
}

test.beforeAll(() => {
  rmSync(TMP, { recursive: true, force: true });
  writeLibrary();
});
test.afterAll(() => rmSync(TMP, { recursive: true, force: true }));

test("editor Preview: hold actions wait for release or the threshold; voice and bubble rules", async ({ page, request }) => {
  await request.post("/api/content", { data: { dir: LIB } });
  try {
    await installProbe(page);
    await page.goto("/");
    await page.waitForFunction(() => window.__spineViewer?.CHARACTERS.length === 2);
    await importSceneSprites(page, "B-087 hold editor", SPRITES);
    await expectHolds(page);

    // Q18: a release after another action replaced the looping hold set changes nothing.
    let p = await freshPoint(page, "holder", "head");
    await pressAt(page, p);
    await expect.poll(() => readRole(page, "holder"), FAST).toEqual({ track: "aim", active: false });
    await page.evaluate(() => {
      const { scene } = window.__spineViewer;
      const sprite = scene.findSpriteByModel(window.holdProbe.model("holder"));
      scene.playSpineAction(sprite.id, { loop: true, steps: [{ animation: { name: "walk" } }] });
    });
    await page.mouse.up();
    await page.waitForTimeout(2500);
    expect(await readRole(page, "holder")).toEqual({ track: "walk", active: false });
    expect(await page.evaluate(() => window.holdProbe.model("holder").spineActionRun?.lastPass)).toBe(false);

    // Q19 Option A: scene.endSpineActionAfterPass(spriteId) ends a running looping set after its
    // current pass (then prior track: no endIdle), true once; false otherwise.
    await freshPoint(page, "holder", "head");
    const ended = await page.evaluate(async () => {
      const { scene } = window.__spineViewer;
      const sprite = scene.findSpriteByModel(window.holdProbe.model("holder"));
      const out = { noSprite: scene.endSpineActionAfterPass(-1), idle: scene.endSpineActionAfterPass(sprite.id) };
      const finite = scene.playSpineAction(sprite.id, { steps: [{ animation: { name: "jump" } }] });
      out.finite = scene.endSpineActionAfterPass(sprite.id);
      out.finiteDone = await finite;
      window.holdEnded = scene.playSpineAction(sprite.id, { loop: true, steps: [{ animation: { name: "aim" } }, { animation: { name: "run" } }] });
      return out;
    });
    expect(ended).toEqual({ noSprite: false, idle: false, finite: false, finiteDone: true });
    await expect.poll(() => readRole(page, "holder"), FAST).toEqual({ track: "run", active: false });
    await expect.poll(() => readRole(page, "holder"), FAST).toEqual({ track: "aim", active: false });
    await page.evaluate(() => window.holdProbe.record("holder"));
    expect(await page.evaluate(() => {
      const { scene } = window.__spineViewer;
      const id = scene.findSpriteByModel(window.holdProbe.model("holder")).id;
      return [scene.endSpineActionAfterPass(id), scene.endSpineActionAfterPass(id)];
    })).toEqual([true, false]);
    expect(await page.evaluate(() => window.holdEnded)).toBe(true);
    expect(await readRole(page, "holder")).toEqual({ track: "idle", active: false });
    expect(await page.evaluate(() => window.holdProbe.model("holder").spineActionRun)).toBeNull();
    const seen = await page.evaluate(() => window.holdProbe.recorded());
    expect(seen[0] === "aim" ? seen : ["aim", ...seen]).toEqual(["aim", "run", "idle"]);

    // A looping click set is unchanged: it keeps looping after the release.
    await page.evaluate(() => {
      const { scene } = window.__spineViewer;
      const sprite = scene.findSpriteByModel(window.holdProbe.model("clicker"));
      scene.setSpriteSpineEdits(sprite.id, { spinal: 2, defaultAction: {
        loop: true, steps: [{ animation: { name: "shoot" } }, { animation: { name: "walk" } }] } });
    });
    p = await freshPoint(page, "clicker", "click");
    await pressAt(page, p);
    await page.waitForTimeout(SHORT);
    await page.mouse.up();
    await expect.poll(() => readRole(page, "clicker"), FAST).toEqual({ track: "shoot", active: false });
    await expect.poll(() => readRole(page, "clicker"), FAST).toEqual({ track: "walk", active: false });
    await expect.poll(() => readRole(page, "clicker"), FAST).toEqual({ track: "shoot", active: false });
    await expect.poll(() => readRole(page, "clicker"), FAST).toEqual({ track: "walk", active: false });

    // Voice and bubble: the click defaults play on the click (at release), and a hold plays them
    // with the hold action (same rule as clicks, owner 2026-12-16); nothing plays while waiting.
    await page.evaluate(() => {
      const { scene } = window.__spineViewer;
      const calls = (window.holdCalls = { voice: 0, bubble: 0 });
      const voice = scene.playSpriteAudio.bind(scene), bubble = scene.showSpriteBubble.bind(scene);
      scene.playSpriteAudio = (sprite) => { calls.voice++; return voice(sprite); };
      scene.showSpriteBubble = (sprite) => { calls.bubble++; return bubble(sprite); };
    });
    const calls = () => page.evaluate(() => ({ ...window.holdCalls }));
    p = await freshPoint(page, "holder", "body");
    await pressAt(page, p);
    expect(await calls()).toEqual({ voice: 0, bubble: 0 });
    await page.mouse.up();
    expect(await calls()).toEqual({ voice: 1, bubble: 1 });
    p = await freshPoint(page, "holder", "body");
    await pressAt(page, p);
    await expect.poll(calls, { timeout: 3000 }).toEqual({ voice: 2, bubble: 2 });
    await page.mouse.up();
    expect(await calls()).toEqual({ voice: 2, bubble: 2 });
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});

test("hold actions are saved in spineEdits, encoded only when set, and work in an offline export", async ({ page, context, request }) => {
  const name = "B-087 hold export";
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await request.post("/api/content", { data: { dir: LIB } });
  try {
    await installProbe(page);
    await page.goto("/");
    await page.waitForFunction(() => window.__spineViewer?.CHARACTERS.length === 2);
    await importSceneSprites(page, name, SPRITES);
    await expect.poll(() => page.evaluate(() => window.holdProbe.ready()), { timeout: 40000 }).toBe(true);
    // spineEdits carry hold actions like click actions (B-052 shape).
    const accepted = await page.evaluate((holder) => {
      const { scene } = window.__spineViewer;
      const sprite = scene.findSpriteByModel(window.holdProbe.model("holder"));
      const ok = scene.setSpriteSpineEdits(sprite.id, holder);
      return ok && scene.getSpriteSpineEdits(sprite.id).defaultHoldAction.steps.length === 1;
    }, HOLDER);
    expect(accepted).toBe(true);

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
      await expectHolds(offline);
      expect(errors).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(join(EXPORTS, `${name}.zip`), { force: true });
    }
  } finally {
    await request.post("/api/content", { data: { dir: "" } });
  }
});
