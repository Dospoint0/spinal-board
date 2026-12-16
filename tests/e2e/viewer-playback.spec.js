/**
 * Configurer Playback menu (B-085, B-086, B-087 a): the opening sprite's base animation, click
 * (hold-to-play) animation, loop and speed, read and written through the optional host
 * `playback` hooks. Runs on the standalone viewer page against a simulated static site, like
 * viewer-action-steps.spec.js; a page-side stub stands in for the editor's sprite.
 *
 * INDEX
 *   openSpine     serve the static site, open viewer.html and drop the hero40 Spine files
 *   showWithHost  re-show the opened asset with a stub host (window.__host) holding the settings
 *   Tests: absent standalone, shows and writes the host's values, refusals revert, host changes
 *     show (sync both ways), switching the asset unsubscribes
 */
import { test, expect } from "playwright/test";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { openMenus, serveStatic } from "./helpers.js";

const SITE = "https://example.test/spinal-board/";
const artifact = /^(?:viewer\.html|style\.css|dist\/viewer\/viewer\.js|vendor\/spine-[\d.]+\/(?:spine-webgl\.global\.js|LICENSE)|assets\/(?:[\w-]+\/)*[\w.-]+)$/;
const HERO40 = ".fixtures/library/characters/hero40";

/** In: page. Out: { errors, animations } once the hero40 Spine asset is loaded standalone. */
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
  const animations = await page.evaluate(() => window.__spinalViewer.inspect().animations);
  return { errors, animations };
}

/** In: page. Out: none; resolves once the shown Spine asset reports "loaded". */
async function waitLoaded(page) {
  await page.waitForFunction(() => {
    const s = window.__spinalViewer.inspect();
    return s.kind === "spine" && s.status === "loaded";
  });
}

/** In: page, initial settings. Out: none; the asset is re-shown with a stub host in window.__host:
 *  { settings, patches (every set() call), refuse (set returns false while true), listeners,
 *  unsubscribed (count), change(patch) (simulates an inspector edit) }. */
async function showWithHost(page, settings) {
  await page.evaluate((initial) => {
    const host = window.__host = { settings: { ...initial }, patches: [], refuse: false, listeners: new Set(), unsubscribed: 0 };
    host.change = (patch) => { Object.assign(host.settings, patch); for (const l of host.listeners) l(); };
    window.__spinalViewer.showOpened({ playback: {
      get: () => ({ ...host.settings }),
      set: async (patch) => {
        host.patches.push(patch);
        if (host.refuse) return false;
        Object.assign(host.settings, patch);
        return true;
      },
      onChange: (listener) => {
        host.listeners.add(listener);
        return () => { host.unsubscribed++; host.listeners.delete(listener); };
      },
    } });
  }, settings);
  await waitLoaded(page);
}

const control = (page, name) => page.locator(`[data-viewer-playback-${name}]`);

test("Playback menu is absent standalone and shows only with the host playback hooks", async ({ page }) => {
  const { errors } = await openSpine(page);
  await expect(page.locator("[data-viewer-tool]")).not.toHaveCount(0);
  await expect(page.locator('[data-viewer-tool="playback"]')).toHaveCount(0);
  // A partial hook object (no set) does not add the menu either.
  await page.evaluate(() => window.__spinalViewer.showOpened({ playback: { get: () => ({}) } }));
  await waitLoaded(page);
  await expect(page.locator('[data-viewer-tool="playback"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("Playback menu shows the sprite's settings and writes changes through the host", async ({ page }) => {
  const { errors, animations } = await openSpine(page);
  expect(animations.length).toBeGreaterThan(2);
  const [idle, other] = animations;
  await showWithHost(page, { animation: idle, clickAnimation: "none", loop: true, speed: 1 });

  const menu = page.locator('[data-viewer-tool="playback"]');
  // Q3: the menu starts collapsed (only Animations and Parts start open).
  await expect(menu).not.toHaveAttribute("open");
  await openMenus(page, "playback");
  // Right side: after the Spine menus, before the Speech bubble menu (none here: no onBubble).
  expect(await page.locator("[data-viewer-tools] > [data-viewer-tool]").evaluateAll((n) => n.map((e) => e.dataset.viewerTool)))
    .toEqual(["parts", "hitboxes", "actions", "colour", "crop", "playback"]);
  await expect(control(page, "animation")).toHaveValue(idle);
  expect(await control(page, "animation").locator("option").evaluateAll((o) => o.map((n) => n.value))).toEqual(animations);
  expect(await control(page, "click").locator("option").evaluateAll((o) => o.map((n) => n.value))).toEqual(["none", ...animations]);
  await expect(control(page, "click")).toHaveValue("none");
  await expect(control(page, "loop")).toBeChecked();
  await expect(control(page, "speed")).toHaveValue("1");

  await control(page, "animation").selectOption(other);
  await control(page, "click").selectOption(other);
  await control(page, "loop").uncheck();
  await control(page, "speed").selectOption("0.5");
  await expect.poll(() => page.evaluate(() => window.__host.patches)).toEqual([
    { animation: other }, { clickAnimation: other }, { loop: false }, { speed: 0.5 },
  ]);
  expect(await page.evaluate(() => window.__host.settings)).toEqual({ animation: other, clickAnimation: other, loop: false, speed: 0.5 });
  // The configurer's own preview is not driven by the sprite's settings.
  expect(await page.evaluate(() => window.__spinalViewer.inspect().loop)).toBe(true);
  expect(errors).toEqual([]);
});

test("Playback menu: a refused change reverts, host changes show, and switching unsubscribes", async ({ page }) => {
  const { errors, animations } = await openSpine(page);
  const [idle, other] = animations;
  await showWithHost(page, { animation: idle, clickAnimation: "missing_anim", loop: true, speed: 1 });
  await openMenus(page, "playback");
  // A name the model lacks is shown, not silently replaced.
  await expect(control(page, "click")).toHaveValue("missing_anim");
  await expect(control(page, "click").locator('option[value="missing_anim"]')).toHaveText("missing_anim (missing)");

  await page.evaluate(() => { window.__host.refuse = true; });
  await control(page, "animation").selectOption(other);
  await expect(control(page, "animation")).toHaveValue(idle);
  await control(page, "loop").click(); // uncheck() would fail: the refusal checks it again
  await expect(control(page, "loop")).toBeChecked();
  await expect.poll(() => page.evaluate(() => window.__host.patches.length)).toBe(2);
  expect(await page.evaluate(() => window.__host.settings.animation)).toBe(idle);

  // An inspector edit on the same sprite shows in the open menu.
  await page.evaluate((name) => window.__host.change({ animation: name, clickAnimation: name, loop: false, speed: 2 }), other);
  await expect(control(page, "animation")).toHaveValue(other);
  await expect(control(page, "click")).toHaveValue(other);
  await expect(control(page, "loop")).not.toBeChecked();
  await expect(control(page, "speed")).toHaveValue("2");

  // Re-showing without hooks removes the menu and drops the host's listener.
  await page.evaluate(() => window.__spinalViewer.showOpened({}));
  await waitLoaded(page);
  await expect(page.locator('[data-viewer-tool="playback"]')).toHaveCount(0);
  expect(await page.evaluate(() => ({ off: window.__host.unsubscribed, left: window.__host.listeners.size }))).toEqual({ off: 1, left: 0 });
  expect(errors).toEqual([]);
});
