/**
 * Viewer action editor writes combined steps (B-069 (d)): one step can hold an animation, a
 * voice, a bubble and parts together; old one-type steps are converted when loaded; the
 * scene's voice clips come from the optional host `voiceClips` option.
 * Runs on the standalone viewer page against a simulated static site, like viewer.spec.js.
 *
 * INDEX
 *   openSpine      serve the static site, open viewer.html and drop the hero40 Spine files
 *   showAsHost     re-show the opened asset with embedded-host options
 *   chooseStepAnimation   pick a step's animation in its combobox (B-084)
 *   Tests: standalone combined step (no Clip option, empty steps refused), host voice clips,
 *     LEGACY steps converted on load and written combined, B-084 animation picker auditions
 */
import { test, expect } from "playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { openAllMenus, serveStatic } from "./helpers.js";

const SITE = "https://example.test/spinal-board/";
const artifact = /^(?:viewer\.html|style\.css|dist\/viewer\/viewer\.js|vendor\/spine-[\d.]+\/(?:spine-webgl\.global\.js|LICENSE)|assets\/(?:[\w-]+\/)*[\w.-]+)$/;
const HERO40 = ".fixtures/library/characters/hero40";

/** In: page. Out: { errors, inspection(), action(name), slots } once the Spine asset is loaded.
 *  Why: every test edits the default action of the hero40 preview. */
async function openSpine(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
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
  const slots = await page.locator("[data-viewer-spine-part]").evaluateAll((nodes) => nodes.map((n) => n.dataset.viewerSpinePart));
  return {
    errors, slots,
    inspection: () => page.evaluate(() => window.__spinalViewer.inspect().spine),
    action: (name) => page.locator(`[data-viewer-action-${name}]`),
  };
}

/** In: an action step's animation combobox locator and a name ("" = None).
 *  Out: none; opens the picker and clicks that entry (B-084 replaced the native select). */
async function chooseStepAnimation(combobox, name) {
  await combobox.click();
  await combobox.page().locator(`[data-viewer-action-animation-list]:visible [data-viewer-action-animation-option="${name}"]`).click();
}

/** In: page. Out: none; resolves once the shown Spine asset reports "loaded". */
async function waitLoaded(page) {
  await page.waitForFunction(() => {
    const s = window.__spinalViewer.inspect();
    return s.kind === "spine" && s.status === "loaded";
  });
  await openAllMenus(page); // Q3: most menus start collapsed
}

/** In: page, a function run in the page that returns showCharacter options.
 *  Out: none; the last opened asset is shown again with those host options. */
async function showAsHost(page, build) {
  await page.evaluate(`window.__spinalViewer.showOpened((${build.toString()})())`);
  await waitLoaded(page);
}

test("standalone: one step holds animation, voice line, own bubble text and parts; an empty step is refused", async ({ page }) => {
  const { errors, slots, inspection, action } = await openSpine(page);
  await action("add").click();
  await chooseStepAnimation(action("animation"), "jump");
  // No scene audio library standalone: voice offers line and next only.
  expect(await action("voice").locator("option").evaluateAll((o) => o.map((n) => n.value))).toEqual(["", "line", "next"]);
  await action("voice").selectOption("line");
  await action("voice-line").fill("3");
  await action("voice-line").press("Tab");
  await action("bubble").selectOption("text");
  await action("bubble-text").fill("Hello there");
  await action("bubble-text").press("Tab");
  await action("show").selectOption(slots[0]);
  const step = () => inspection().then((s) => s.draft.defaultAction.steps[0]);
  expect(await step()).toEqual({
    animation: { name: "jump", repeat: 1, speed: 1 },
    voice: { line: 2 },
    bubble: { text: "Hello there" },
    parts: { show: [slots[0]], hide: [] },
  });
  await action("play").click();
  await expect(page.locator("[data-viewer-spine-status]")).toHaveText("Played", { timeout: 15000 });

  // Removing parts one by one: the last remaining part cannot be removed.
  await chooseStepAnimation(action("animation"), "");
  await expect(action("repeat")).toBeHidden();
  await action("voice").selectOption("");
  await action("bubble").selectOption("");
  expect(await step()).toEqual({ animation: null, voice: null, bubble: null, parts: { show: [slots[0]], hide: [] } });
  await action("show").selectOption([]);
  await expect(action("show")).toHaveValues([slots[0]]);
  expect(await step()).toEqual({ animation: null, voice: null, bubble: null, parts: { show: [slots[0]], hide: [] } });
  await action("bubble").selectOption("next");
  await action("show").selectOption([]);
  expect(await step()).toEqual({ animation: null, voice: null, bubble: { line: "next" }, parts: null });
  await action("bubble").selectOption("");
  await expect(action("bubble")).toHaveValue("next");
  expect(errors).toEqual([]);
});

test("host voiceClips: a step's voice can name a clip of the scene's audio library", async ({ page }) => {
  const { errors, action } = await openSpine(page);
  await showAsHost(page, () => ({
    voiceClips: ["hello.ogg", "laugh.ogg"],
    onSpineEdits: async (companion) => { window.__last = JSON.parse(JSON.stringify(companion)); return true; },
  }));
  await action("add").click();
  await action("voice").selectOption("clip");
  await expect(action("voice-clip")).toHaveValue("hello.ogg");
  await action("voice-clip").selectOption("laugh.ogg");
  const last = () => page.evaluate(() => window.__last.defaultAction.steps[0]);
  await expect.poll(last).toMatchObject({ voice: { clip: "laugh.ogg" } });
  // Copy/paste carries the combined step with Loop and End idle (pasted back after removing it).
  await action("loop").check();
  await action("drag").click({ button: "right" });
  await action("copy").click();
  await action("remove").click();
  await action("steps").focus();
  await action("steps").press("Control+v");
  await expect.poll(() => page.evaluate(() => window.__last.defaultAction))
    .toMatchObject({ loop: true, steps: [{ voice: { clip: "laugh.ogg" } }] });
  expect(errors).toEqual([]);
});

test("LEGACY one-type steps show as combined steps and are written back combined", async ({ page }) => {
  const { errors, slots, inspection, action } = await openSpine(page);
  await page.evaluate((slot) => {
    window.__seed = { spinal: 2, hitboxes: [], defaultAction: { endIdle: "idle", steps: [
      { type: "animation", name: "jump", repeat: 2 }, { type: "parts", show: [], hide: [slot] }, { type: "bubble" },
    ] } };
  }, slots[0]);
  await showAsHost(page, () => ({
    spineEdits: window.__seed,
    onSpineEdits: async (companion) => { window.__last = JSON.parse(JSON.stringify(companion)); return true; },
  }));
  await expect(action("step")).toHaveCount(3);
  await expect(action("animation").nth(0)).toHaveValue("jump");
  await expect(action("repeat").nth(0)).toHaveValue("2");
  await expect(action("hide").nth(1)).toHaveValue(slots[0]);
  await expect(action("bubble").nth(2)).toHaveValue("next");
  const combined = [
    { animation: { name: "jump", repeat: 2, speed: 1 }, voice: null, bubble: null, parts: null },
    { animation: null, voice: null, bubble: null, parts: { show: [], hide: [slots[0]] } },
    { animation: null, voice: null, bubble: { line: "next" }, parts: null },
  ];
  expect((await inspection()).draft.defaultAction.steps).toEqual(combined);
  // Any edit writes combined steps only.
  await action("loop").check();
  await expect.poll(() => page.evaluate(() => window.__last?.defaultAction)).toEqual({ loop: true, steps: combined, endIdle: "idle" });
  expect(errors).toEqual([]);
});

test("B-084: hovering or arrowing through a step's animation picker auditions it; leaving, Escape or choosing restores", async ({ page }) => {
  const { errors, inspection, action } = await openSpine(page);
  const viewer = () => page.evaluate(() => window.__spinalViewer.inspect());
  const { animation: playing, animations } = await viewer();
  await action("add").click();
  const combobox = action("animation");
  const step = () => inspection().then((s) => s.draft.defaultAction.steps[0].animation?.name ?? null);
  const first = await step();
  const option = (name) => page.locator(`[data-viewer-action-animation-list]:visible [data-viewer-action-animation-option="${name}"]`);
  const audition = () => inspection().then((s) => s.audition);

  await combobox.click();
  await expect(combobox).toHaveAttribute("aria-expanded", "true");
  // Every model animation plus None; opening alone plays nothing new.
  expect(await page.locator("[data-viewer-action-animation-list]:visible [role=option]")
    .evaluateAll((nodes) => nodes.map((node) => node.dataset.viewerActionAnimationOption))).toEqual(["", ...animations]);
  expect(await audition()).toBeNull();

  // Hover plays the entry in the preview; the selected animation and the step stay.
  await option("death").hover();
  await expect.poll(audition).toBe("death");
  await option("jump").hover();
  await expect.poll(audition).toBe("jump");
  expect((await viewer()).animation).toBe(playing);
  expect(await step()).toBe(first);
  // Leaving the list returns the preview; the list stays open.
  await page.mouse.move(2, 2);
  await expect.poll(audition).toBeNull();
  await expect(combobox).toHaveAttribute("aria-expanded", "true");

  // Keyboard highlight auditions too; Escape closes and restores without changing the step.
  await page.keyboard.press("ArrowDown");
  const highlighted = await page.locator(`#${await combobox.getAttribute("aria-activedescendant")}`).getAttribute("data-viewer-action-animation-option");
  expect(highlighted).not.toBe(first);
  await expect.poll(audition).toBe(highlighted);
  await page.keyboard.press("Escape");
  await expect(combobox).toHaveAttribute("aria-expanded", "false");
  await expect.poll(audition).toBeNull();
  expect(await step()).toBe(first);

  // Choosing sets the step and restores the preview.
  await combobox.click();
  await option("jump").hover();
  await expect.poll(audition).toBe("jump");
  await option("jump").click();
  await expect.poll(step).toBe("jump");
  await expect(combobox).toHaveValue("jump");
  await expect.poll(audition).toBeNull();
  // Keyboard choice: open, End (the last animation), Enter.
  await combobox.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await expect.poll(audition).toBe(animations.at(-1));
  await page.keyboard.press("Enter");
  await expect.poll(step).toBe(animations.at(-1));
  await expect.poll(audition).toBeNull();
  expect((await viewer()).animation).toBe(playing);
  expect(errors).toEqual([]);
});
