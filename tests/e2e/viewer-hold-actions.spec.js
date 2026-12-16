/**
 * Configurer hold actions (B-087 b): each trigger (hitbox or default) has a click and a hold action,
 * chosen with the Press select (PLACEHOLDER); drafts, host per-sprite edits and save data carry
 * `holdAction` / `defaultHoldAction`; the Interact tool plays the hold action on a press held past
 * the runtime threshold and the click on a quick release. Standalone viewer on a simulated static site.
 *
 * INDEX
 *   openSpine            serve the static site, open viewer.html and drop the hero40 Spine files
 *   showAsHost           re-show the opened asset with embedded-host options
 *   chooseStepAnimation  pick a step's animation in its combobox (B-084)
 *   addStep              add one animation step to the shown action
 *   Tests: default click/hold kept apart + Interact press/hold, Interact looping hold ends after its
 *     pass on release (fixme, Q18), hitbox hold via host round trip + reload + apply-to-all per kind,
 *     ZIP save carries the hold action, LEGACY hold steps converted
 */
import { test, expect } from "playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { serveStatic } from "./helpers.js";

const SITE = "https://example.test/spinal-board/";
const artifact = /^(?:viewer\.html|style\.css|dist\/viewer\/viewer\.js|vendor\/spine-[\d.]+\/(?:spine-webgl\.global\.js|LICENSE)|assets\/(?:[\w-]+\/)*[\w.-]+)$/;
const HERO40 = ".fixtures/library/characters/hero40";

/** In: page. Out: { errors, canvas, action(name), kind, inspection() } once the Spine asset is loaded. */
async function openSpine(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => { window.showDirectoryPicker = undefined; });
  await serveStatic(page, SITE, process.cwd(), (path) => artifact.test(path), []);
  await page.goto(`${SITE}viewer.html`);
  await page.waitForFunction(() => window.__spinalViewer?.ready === true);
  const files = await Promise.all(["hero40_00.skel", "hero40_00.atlas", "spineboy.png"].map(async (name) =>
    ({ name, b64: (await readFile(resolve(HERO40, name))).toString("base64") })));
  await page.evaluate((list) => {
    const dt = new DataTransfer();
    for (const { name, b64 } of list) dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name));
    const target = document.querySelector("[data-viewer]");
    target.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
    target.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, files);
  await waitLoaded(page);
  return {
    errors,
    canvas: await page.locator("[data-viewer-stage] canvas").boundingBox(),
    action: (name) => page.locator(`[data-viewer-action-${name}]`),
    kind: page.locator("[data-viewer-action-kind]"),
    inspection: () => page.evaluate(() => window.__spinalViewer.inspect().spine),
  };
}

/** In: page. Out: none; resolves once the shown Spine asset reports "loaded". */
async function waitLoaded(page) {
  await page.waitForFunction(() => {
    const s = window.__spinalViewer.inspect();
    return s.kind === "spine" && s.status === "loaded";
  });
}

/** In: page, a function run in the page that returns showCharacter options.
 *  Out: none; the last opened asset is shown again with those host options. */
async function showAsHost(page, build) {
  await page.evaluate(`window.__spinalViewer.showOpened((${build.toString()})())`);
  await waitLoaded(page);
}

/** In: an action step's animation combobox locator and a name. Out: none; picks that entry. */
async function chooseStepAnimation(combobox, name) {
  await combobox.click();
  await combobox.page().locator(`[data-viewer-action-animation-list]:visible [data-viewer-action-animation-option="${name}"]`).click();
}

/** In: the action locator helper and an animation name. Out: none; appends a step with that animation. */
async function addStep(action, name) {
  await action("add").click();
  await chooseStepAnimation(action("animation").last(), name);
}

/** In: action. Out: its step animation names. */
const names = (action) => action?.steps.map(({ animation }) => animation?.name) ?? null;

test("default click and hold actions are edited apart, and Interact plays the hold only past the threshold", async ({ page }) => {
  const { errors, canvas, action, kind, inspection } = await openSpine(page);
  expect(await kind.locator("option").evaluateAll((o) => o.map((n) => n.value))).toEqual(["click", "hold"]);
  await expect(kind).toHaveValue("click");
  await addStep(action, "jump");
  await kind.selectOption("hold");
  await expect(action("animation")).toHaveCount(0); // the hold action is still empty
  await addStep(action, "run");
  let companion = (await inspection()).companion;
  expect(names(companion.defaultAction)).toEqual(["jump"]);
  expect(names(companion.defaultHoldAction)).toEqual(["run"]);
  await kind.selectOption("click");
  await expect(action("animation")).toHaveValue("jump");

  // Play follows the shown kind (fast steps so each run ends quickly).
  for (const shown of ["click", "hold"]) {
    await kind.selectOption(shown);
    await action("speed").fill("10");
    await action("speed").press("Tab");
  }
  const status = page.locator("[data-viewer-spine-status]");
  const played = async () => names((await inspection()).played);
  await action("play").click();
  await expect(status).toHaveText("Played");
  expect(await played()).toEqual(["run"]);

  // Interact: holding past the threshold plays the hold action; a quick press plays the click.
  const centre = [canvas.x + canvas.width / 2, canvas.y + canvas.height / 2];
  await page.evaluate(() => { document.querySelector("[data-viewer-spine-status]").value = ""; });
  await page.mouse.click(...centre);
  await expect(status).toHaveText("Played");
  expect(await played()).toEqual(["jump"]);
  await page.evaluate(() => { document.querySelector("[data-viewer-spine-status]").value = ""; });
  await page.mouse.move(...centre);
  await page.mouse.down();
  await page.waitForTimeout(200);
  await expect(status).toHaveText(""); // still waiting: nothing played yet
  await expect(status).toHaveText("Played");
  expect(await played()).toEqual(["run"]);
  await page.mouse.up();

  // Without hold steps the press plays the click at once (no wait), even while held.
  await action("remove").click();
  companion = (await inspection()).companion;
  expect(companion.defaultHoldAction.steps).toEqual([]);
  await page.evaluate(() => { document.querySelector("[data-viewer-spine-status]").value = ""; });
  await page.mouse.move(...centre);
  await page.mouse.down();
  await expect(status).toHaveText("Played");
  expect(await played()).toEqual(["jump"]);
  await page.mouse.up();
  expect(errors).toEqual([]);
});

// PROVISIONAL: depends on a public runtime member that ends a looping action after its current pass
// (B-087 Q18 for the configurer; `spineActionRun` is runtime-internal). Fails today: the loop never ends.
test.fixme("Interact: a held looping hold action loops while held, finishes its current pass after release, then idles", async ({ page }) => {
  const { errors, canvas, action, kind, inspection } = await openSpine(page);
  const idle = (await page.evaluate(() => window.__spinalViewer.inspect())).animation;
  await addStep(action, "jump");
  await kind.selectOption("hold");
  await addStep(action, "run");
  const status = page.locator("[data-viewer-spine-status]");
  const clearStatus = () => page.evaluate(() => { document.querySelector("[data-viewer-spine-status]").value = ""; });
  const played = async () => names((await inspection()).played);

  // One pass of the hold action, timed with Play while it is still finite.
  let start = Date.now();
  await action("play").click();
  await expect(status).toHaveText("Played");
  const pass = Date.now() - start;
  await action("loop").check();
  expect((await inspection()).companion.defaultHoldAction.loop).toBe(true);

  // Held: the looping hold set keeps going past several passes.
  const centre = [canvas.x + canvas.width / 2, canvas.y + canvas.height / 2];
  await clearStatus();
  await page.mouse.move(...centre);
  await page.mouse.down();
  await expect(status).toHaveText("Playing");
  expect(await played()).toEqual(["run"]);
  await page.waitForTimeout(3 * pass);
  await expect(status).toHaveText("Playing");

  // Released: it completes (not cancelled) within its current pass, then the preview is idle.
  start = Date.now();
  await page.mouse.up();
  await expect(status).toHaveText("Played", { timeout: pass + 2000 });
  expect(Date.now() - start).toBeLessThan(pass + 1500);
  expect((await page.evaluate(() => window.__spinalViewer.inspect())).animation).toBe(idle);

  // A quick press still plays the click.
  await clearStatus();
  await page.mouse.click(...centre);
  await expect(status).toHaveText("Played");
  expect(await played()).toEqual(["jump"]);
  expect(errors).toEqual([]);
});

test("host: a hitbox hold action goes to onSpineEdits, reloads from spineEdits, and apply-to-all keeps kinds apart", async ({ page }) => {
  const { errors, canvas, action, kind, inspection } = await openSpine(page);
  await showAsHost(page, () => ({
    onSpineEdits: async (companion) => { (window.__calls ??= []).push(JSON.parse(JSON.stringify(companion))); return true; },
  }));
  const last = () => page.evaluate(() => window.__calls.at(-1));
  const count = () => page.evaluate(() => window.__calls?.length ?? 0);
  const field = (name) => page.locator(`[data-viewer-hitbox-control="${name}"]`);
  await field("kind").selectOption("rect");
  await field("name").fill("Hold region");
  await field("draw").click();
  const x = canvas.x + canvas.width * 0.4;
  const y = canvas.y + canvas.height * 0.4;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y + 40);
  await page.mouse.move(x + 60, y + 80);
  await page.mouse.up();
  await expect.poll(count).toBe(1);

  // The new hitbox is the selected trigger.
  await kind.selectOption("hold");
  await addStep(action, "run");
  await expect.poll(async () => names((await last()).hitboxes[0].holdAction)).toEqual(["run"]);
  expect((await last()).hitboxes[0].action.steps).toEqual([]);
  expect((await last()).defaultHoldAction).toBeNull();
  expect(await last()).toEqual((await inspection()).draft);

  // Default hold action, then reload the sprite's edits: both come back.
  await page.locator("[data-viewer-action-trigger]").selectOption("");
  await addStep(action, "walk");
  await expect.poll(async () => names((await last()).defaultHoldAction)).toEqual(["walk"]);
  const kept = await last();
  await page.evaluate((companion) => { window.__seed = companion; }, kept);
  await showAsHost(page, () => ({ spineEdits: window.__seed, onSpineEdits: async (c) => { window.__calls.push(c); return true; } }));
  expect((await inspection()).draft).toEqual(kept);
  await expect(kind).toHaveValue("hold");
  await expect(action("animation")).toHaveValue("walk");
  await page.locator("[data-viewer-action-trigger]").selectOption({ label: "Hold region" });
  await expect(action("animation")).toHaveValue("run");

  // Apply to all from a hold action writes every hold action and no click action.
  await action("drag").click({ button: "right" });
  await action("apply-all").click();
  const applied = (await inspection()).draft;
  expect(names(applied.defaultHoldAction)).toEqual(["run"]);
  expect(names(applied.hitboxes[0].holdAction)).toEqual(["run"]);
  expect(applied.defaultAction).toBeNull();
  expect(applied.hitboxes[0].action.steps).toEqual([]);
  expect(errors).toEqual([]);
});

test("the standalone ZIP save carries the hold action in the companion", async ({ page }, testInfo) => {
  const { errors, action, kind } = await openSpine(page);
  await kind.selectOption("hold");
  await addStep(action, "run");
  const data = await page.evaluate(async () => (await window.__spinalViewer.getSaveData()).companion);
  expect(names(data.defaultHoldAction)).toEqual(["run"]);
  const downloading = page.waitForEvent("download");
  await page.locator("[data-viewer-save-btn]").click();
  const zip = testInfo.outputPath("hold.zip");
  await (await downloading).saveAs(zip);
  const entry = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).split("\n").find((name) => name.endsWith(".spinal.json"));
  const file = JSON.parse(execFileSync("unzip", ["-p", zip, entry], { encoding: "utf8" }));
  expect(names(file.defaultHoldAction)).toEqual(["run"]);
  expect(file).not.toHaveProperty("defaultAction");
  expect(errors).toEqual([]);
});

test("LEGACY one-type steps in hold actions are converted like click ones", async ({ page }) => {
  const { errors, inspection } = await openSpine(page);
  await showAsHost(page, () => ({
    spineEdits: { spinal: 2, defaultHoldAction: { steps: [{ type: "animation", name: "run" }] },
      hitboxes: [{ id: "h", bone: "root", shape: { type: "polygon", points: [0, 0, 10, 0, 10, 10] },
        holdAction: { steps: [{ type: "bubble" }] } }] },
    onSpineEdits: async () => true,
  }));
  const draft = (await inspection()).draft;
  expect(draft.defaultHoldAction.steps).toEqual([{ animation: { name: "run", repeat: 1, speed: 1 }, voice: null, bubble: null, parts: null }]);
  expect(draft.hitboxes[0].holdAction.steps).toEqual([{ animation: null, voice: null, bubble: { line: "next" }, parts: null }]);
  expect(errors).toEqual([]);
});
