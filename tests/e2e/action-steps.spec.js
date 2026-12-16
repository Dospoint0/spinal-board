/**
 * B-069 trigger-action steps (owner 2026-12-15/16): a step `{ animation, voice, bubble, parts }`
 * starts all its parts together; the next step starts when the step's animation ends (voice
 * and bubble carry on); a step without an animation waits for its voice and bubble. Voices are
 * sprite lines (number or "next") or a clip of the scene's audio library by file name; bubbles
 * are sprite lines or own text. A clicked action replaces the matching sprite default (voice,
 * bubble); a click during a finite action is ignored entirely; looping sets keep working.
 * Driven through `scene.playSpineAction` / `scene.pressSprite` in the editor.
 *
 * INDEX
 *   wav            code-generated silent 8-bit mono WAV of a given length
 *   writeLibrary   temporary "actor" (two voice lines) and "other" (one library clip)
 *   probe          page helpers on window.stepProbe: sprite ids, track, audio, bubble, presses
 *   setup          load the two-sprite scene and install the probe
 */
import { test, expect } from "playwright/test";
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { importSceneSprites } from "./helpers.js";

const ROOT = process.cwd();
const TMP = join(ROOT, ".fixtures", "tmp-action-steps");
const LIB = join(TMP, "lib");
const CACHE = join(ROOT, ".fixtures", "cache", "4.1");

// Headless Chromium may refuse unprompted audio; the steps must really play their clips.
test.use({ launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] } });

/** In: seconds. Out: a silent 8 kHz 8-bit mono WAV buffer of that length.
 * Why: real, decodable clips with known durations (no audio assets in the repo). */
function wav(seconds) {
  const n = Math.round(8000 * seconds);
  const b = Buffer.alloc(44 + n);
  b.write("RIFF", 0); b.writeUInt32LE(b.length - 8, 4); b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40); b.fill(128, 44);
  return b;
}

/** In: none. Out: none; writes actor (actor.wav 1 s, actor_01.wav 4 s) and other (other.wav 1 s).
 * Why: sprite lines by number/"next" and a clip owned by another sprite of the scene. */
function writeLibrary() {
  const clips = { actor: { "actor.wav": 1, "actor_01.wav": 4 }, other: { "other.wav": 1 } };
  for (const [stem, files] of Object.entries(clips)) {
    const folder = join(LIB, stem);
    mkdirSync(folder, { recursive: true });
    copyFileSync(join(CACHE, "spineboy-pro.skel"), join(folder, `${stem}.skel`));
    copyFileSync(join(CACHE, "spineboy.atlas"), join(folder, `${stem}.atlas`));
    copyFileSync(join(CACHE, "spineboy.png"), join(folder, "spineboy.png"));
    for (const [name, seconds] of Object.entries(files)) writeFileSync(join(folder, name), wav(seconds));
  }
}

/** In: page (before navigation). Out: none; defines window.stepProbe.
 * Why: every test reads the same playback state and counts default vs action media calls. */
async function probe(page) {
  await page.addInitScript(() => {
    const scene = () => window.__spineViewer.scene;
    const sprite = (c) => [...scene().sprites.values()].find((s) => s.characterId === c);
    window.stepProbe = {
      ready: () => ["actor", "other"].every((c) => sprite(c)?.status?.code === "loaded" && sprite(c).audioEntry?.custom?.length),
      id: (c) => sprite(c).id,
      read: (c = "actor") => {
        const s = sprite(c);
        return {
          track: s.model.state.tracks[0]?.animation?.name ?? null,
          active: s.model.spineActionActive,
          audio: s.audio && !s.audio.paused ? decodeURIComponent(s.audio.src.split("/").pop()) : null,
          bubble: scene().bubbleKeys().includes(s.id),
          gunHidden: s.model._assetHiddenParts.has("gun"),
        };
      },
      /** Counts default voice/bubble calls (no options) and action bubbles (with options). */
      count: () => {
        const sc = scene(), calls = (window.stepCalls = { voice: 0, bubble: 0, actionBubble: [] });
        const voice = sc.playSpriteAudio.bind(sc), bubble = sc.showSpriteBubble.bind(sc);
        sc.playSpriteAudio = (s) => { calls.voice++; return voice(s); };
        sc.showSpriteBubble = (s, opts) => {
          if (opts) calls.actionBubble.push(opts.text ?? opts.line); else calls.bubble++;
          return bubble(s, opts);
        };
      },
      /** Gives the actor `defaultAction` as its effective companion and presses its artwork. */
      press: (defaultAction) => {
        const sc = scene(), s = sprite("actor"), c = document.getElementById("stage-canvas");
        sc.stopSpineAction(s.id);
        sc._stopSpriteAudio(s);
        sc.setSpriteSpineEdits(s.id, { spinal: 2, defaultAction, hitboxes: [] });
        const [w, h] = [c.clientWidth, c.clientHeight], r = s.model.modelRect(w, h);
        for (let y = r.top + (r.bottom - r.top) * 0.4; y <= r.bottom; y += 4) {
          for (let x = r.left; x <= r.right; x += 4) {
            if (s.model.hitTest(x, y, w, h)) { sc.pressSprite(s, x, y); sc.releaseSprite(); return true; }
          }
        }
        return false;
      },
    };
  });
}

/** In: page, request. Out: none; the actor/other scene is loaded and its audio resolved.
 * Why: the actor's bubble lasts 1 s so bubble waits stay short. */
async function setup(page, request) {
  await request.post("/api/content", { data: { dir: LIB } });
  await probe(page);
  await page.goto("/");
  await page.waitForFunction(() => window.__spineViewer?.CHARACTERS.length === 2);
  await importSceneSprites(page, "B-069 action steps", [
    { characterId: "actor", animation: "idle", clickAnimation: "none", x: 0.3, y: 0.5, scale: 0.6 },
    { characterId: "other", animation: "idle", clickAnimation: "none", x: 0.75, y: 0.5, scale: 0.6 },
  ]);
  await page.waitForFunction(() => window.stepProbe.ready(), undefined, { timeout: 40000 });
  await page.evaluate(() => {
    const scene = window.__spineViewer.scene;
    scene.setSpriteBubble(window.stepProbe.id("actor"), { shape: "speech", seconds: 1, lines: ["line zero", "line one"] });
  });
}

const read = (page) => page.evaluate(() => window.stepProbe.read());
const play = (page, action) => page.evaluate((a) => {
  window.stepDone = null;
  window.__spineViewer.scene.playSpineAction(window.stepProbe.id("actor"), a).then((r) => { window.stepDone = r; });
}, action);

test.beforeAll(() => {
  rmSync(TMP, { recursive: true, force: true });
  writeLibrary();
});
test.afterAll(() => rmSync(TMP, { recursive: true, force: true }));
test.afterEach(({ request }) => request.post("/api/content", { data: { dir: "" } }));

test("a step starts animation, voice, bubble and parts together; voice and bubble carry on", async ({ page, request }) => {
  await setup(page, request);
  await play(page, { steps: [
    { animation: { name: "jump" }, voice: { line: 1 }, bubble: { text: "Hello" }, parts: { hide: ["gun"] } },
    { animation: { name: "walk" } },
  ] });
  expect(await read(page)).toEqual({ track: "jump", active: true, audio: "actor_01.wav", bubble: true, gunHidden: true });
  // Advances when jump (~1.3 s) ends; the 4 s voice keeps playing into the next step.
  await expect.poll(() => read(page), { timeout: 5000, intervals: [50] })
    .toMatchObject({ track: "walk", active: true, audio: "actor_01.wav" });
  await expect.poll(() => page.evaluate(() => window.stepDone), { timeout: 5000 }).toBe(true);
});

test("a step without an animation waits for its voice, then for its bubble", async ({ page, request }) => {
  await setup(page, request);
  // Own clip by name from the scene's audio library (owned by the other sprite; Option C).
  await play(page, { steps: [{ voice: { clip: "other.wav" } }, { animation: { name: "jump" } }] });
  expect(await read(page)).toMatchObject({ track: "idle", active: true, audio: "other.wav" });
  await page.waitForTimeout(500);
  expect(await read(page)).toMatchObject({ track: "idle", active: true });
  await expect.poll(() => read(page), { timeout: 5000, intervals: [50] }).toMatchObject({ track: "jump", active: true });
  await expect.poll(() => page.evaluate(() => window.stepDone), { timeout: 5000 }).toBe(true);

  // Bubble line 1 (1 s display): the next step waits until it goes.
  await page.evaluate(() => window.stepProbe.count());
  await play(page, { steps: [{ bubble: { line: 1 } }, { animation: { name: "walk" } }] });
  expect(await page.evaluate(() => window.stepCalls.actionBubble)).toEqual([1]);
  await expect.poll(() => read(page)).toMatchObject({ bubble: true, active: true });
  expect((await read(page)).track).not.toBe("walk");
  await expect.poll(() => read(page), { timeout: 8000, intervals: [50] }).toMatchObject({ track: "walk", bubble: false });
});

test("voice lines by number and next, missing lines and clips play nothing and never hang", async ({ page, request }) => {
  await setup(page, request);
  const voiceOf = async (voice) => {
    await play(page, { steps: [{ voice, parts: { show: ["gun"] } }] });
    const audio = (await read(page)).audio;
    await page.evaluate(() => window.__spineViewer.scene.stopSpineAction(window.stepProbe.id("actor")));
    await page.evaluate(() => window.__spineViewer.scene._stopSpriteAudio(window.__spineViewer.scene.sprites.get(window.stepProbe.id("actor"))));
    return audio;
  };
  expect(await voiceOf({ line: 0 })).toBe("actor.wav");
  expect(await voiceOf({ line: 1 })).toBe("actor_01.wav");
  expect(await voiceOf({ line: "next" })).toBe("actor.wav");
  expect(await voiceOf({ line: "next" })).toBe("actor_01.wav");
  expect(await voiceOf({ line: "next" })).toBe("actor.wav");
  // Missing line / clip: nothing plays and the step moves on at once (the run completes).
  for (const voice of [{ line: 7 }, { clip: "nope.wav" }]) {
    await play(page, { steps: [{ voice, parts: { hide: ["gun"] } }] });
    await expect.poll(() => page.evaluate(() => window.stepDone)).toBe(true);
    expect(await read(page)).toMatchObject({ audio: null, active: false, gunHidden: true });
  }
});

test("a clicked action replaces only the matching sprite default; ignored clicks stay silent", async ({ page, request }) => {
  await setup(page, request);
  await page.evaluate(() => window.stepProbe.count());
  const calls = () => page.evaluate(() => ({ ...window.stepCalls }));
  const press = async (action) => {
    await page.evaluate(() => Object.assign(window.stepCalls, { voice: 0, bubble: 0, actionBubble: [] }));
    expect(await page.evaluate((a) => window.stepProbe.press(a), action)).toBe(true);
    return calls();
  };
  // Animation only: both defaults play.
  expect(await press({ steps: [{ animation: { name: "jump" } }] })).toEqual({ voice: 1, bubble: 1, actionBubble: [] });
  // A voice in any step skips the default voice; the default bubble still shows.
  expect(await press({ steps: [{ animation: { name: "jump" } }, { voice: { line: 0 } }] }))
    .toEqual({ voice: 0, bubble: 1, actionBubble: [] });
  expect((await read(page)).audio).toBeNull(); // the voice belongs to step 2, after jump
  // A bubble skips the default bubble; the default voice still plays.
  expect(await press({ steps: [{ animation: { name: "jump" }, bubble: { text: "Own" } }] }))
    .toEqual({ voice: 1, bubble: 0, actionBubble: ["Own"] });
  // LEGACY one-type bubble step: same rule, shows the next sprite line.
  expect(await press({ steps: [{ type: "bubble" }, { type: "animation", name: "jump" }] }))
    .toEqual({ voice: 1, bubble: 0, actionBubble: ["next"] });

  // Click during the finite action: ignored entirely (no voice, no bubble, audio unchanged).
  const before = await read(page);
  expect(before.active).toBe(true);
  await page.evaluate(() => Object.assign(window.stepCalls, { voice: 0, bubble: 0, actionBubble: [] }));
  await page.evaluate(() => {
    const scene = window.__spineViewer.scene, s = scene.sprites.get(window.stepProbe.id("actor"));
    scene.pressSprite(s, 0, 0);
    scene.releaseSprite();
  });
  expect(await calls()).toEqual({ voice: 0, bubble: 0, actionBubble: [] });
  expect(await read(page)).toEqual(before);
});

test("a looping set of combined steps repeats its voices and bubbles", async ({ page, request }) => {
  await setup(page, request);
  await page.evaluate(() => window.stepProbe.count());
  await play(page, { loop: true, steps: [
    { animation: { name: "jump" }, bubble: { line: "next" } },
    { animation: { name: "walk" }, voice: { line: 0 } },
  ] });
  const fast = { timeout: 10000, intervals: [25] };
  expect(await read(page)).toMatchObject({ track: "jump", active: false });
  await expect.poll(() => read(page), fast).toMatchObject({ track: "walk", audio: "actor.wav" });
  await expect.poll(() => read(page), fast).toMatchObject({ track: "jump" });
  expect(await page.evaluate(() => window.stepCalls.actionBubble)).toEqual(["next", "next"]);
  expect(await page.evaluate(() => window.__spineViewer.scene.stopSpineAction(window.stepProbe.id("actor")))).toBe(true);
  await expect.poll(() => page.evaluate(() => window.stepDone)).toBe(false);
});

test("voiceClipNames lists the scene's clip names once each, in scene sprite order (B-069 e)", async ({ page, request }) => {
  await setup(page, request);
  const names = () => page.evaluate(() => window.__spineViewer.scene.voiceClipNames());
  expect(await names()).toEqual(["actor.wav", "actor_01.wav", "other.wav"]);
  // Scene order decides; a second sprite of the same character adds no duplicates.
  await importSceneSprites(page, "B-069 clip names", [
    { characterId: "other", animation: "idle", clickAnimation: "none", x: 0.2, y: 0.5, scale: 0.4 },
    { characterId: "actor", animation: "idle", clickAnimation: "none", x: 0.5, y: 0.5, scale: 0.4 },
    { characterId: "actor", animation: "idle", clickAnimation: "none", x: 0.8, y: 0.5, scale: 0.4 },
  ]);
  await page.waitForFunction(() => {
    const sprites = [...window.__spineViewer.scene.sprites.values()];
    return sprites.length === 3 && sprites.every((s) => s.audioEntry?.custom?.length);
  }, undefined, { timeout: 40000 });
  expect(await names()).toEqual(["other.wav", "actor.wav", "actor_01.wav"]);
});
