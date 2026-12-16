/**
 * Editor wiring of the configurer's Playback menu (B-085, B-086 Option A: per sprite in the
 * scene): a change in the menu reaches the opening sprite on the stage and the inspector, is
 * saved with the scene and survives a reload; an inspector change shows in the open menu; a
 * sibling of the same asset is untouched. The standalone viewer (no menu) and the menu's own
 * refusal/revert behaviour are covered by viewer-playback.spec.js.
 *
 * INDEX
 *   playbackOf   the stage sprites' playback settings (animation, click, loop, speed)
 *   inspectorSet set an inspector playback control by script (the Asset view hides the inspector)
 */
import { test, expect } from "playwright/test";
import { bootEditor, importSceneSprites, ASSET_VIEW, openMenus } from "./helpers.js";

/** In: editor page. Out: [{ animation, clickAnimation, loop, speed }] per stage sprite. */
const playbackOf = (page) => page.evaluate(() => window.__spineViewer.sprites().map((s) => {
  const sprite = window.__spineViewer.scene.sprites.get(s.id);
  return { animation: sprite.model.currentAnimation, clickAnimation: sprite.clickAnimation, loop: sprite.model.loop, speed: sprite.model.speed };
}));

/** In: editor page, inspector element id, value (string, or boolean for a checkbox).
 * Out: none; the control takes the value and fires change, as a user edit would.
 * Why: while the configurer is open the scene (and the inspector) is inert to the pointer. */
function inspectorSet(page, id, value) {
  return page.evaluate(({ id, value }) => {
    const node = document.getElementById(id);
    if (typeof value === "boolean") node.checked = value;
    else node.value = value;
    node.dispatchEvent(new Event("change", { bubbles: true }));
  }, { id, value });
}

test("B-085: the configurer's Playback menu edits the opening sprite, follows the inspector and survives a reload", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await bootEditor(page);
  await importSceneSprites(page, "B-085 playback", [
    { characterId: "hero40", variant: "normal", x: 0.3, y: 0.6, scale: 0.5 },
    { characterId: "hero40", variant: "normal", x: 0.7, y: 0.6, scale: 0.5 },
  ]);
  await page.waitForFunction(() => window.__spineViewer.players.length === 2 && window.__spineViewer.players.every((p) => !!p.skeleton));
  const [left] = await page.evaluate(() => window.__spineViewer.sprites().map((s) => s.id));
  await page.evaluate((id) => window.__spineViewer.scene.activateSprite(id), left);
  const names = await page.evaluate((id) => window.__spineViewer.scene.sprites.get(id).model.animationNames, left);
  const before = await playbackOf(page);
  const other = names.find((n) => n !== before[0].animation);
  const click = names.find((n) => n !== before[0].clickAnimation && n !== other);

  await page.locator("#asset-configurer-btn").click();
  const dialog = page.locator(ASSET_VIEW);
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  const control = (name) => dialog.locator(`[data-viewer-playback-${name}]`);
  await expect(dialog.locator('[data-viewer-tool="playback"]')).toHaveCount(1);
  await openMenus(dialog, "playback"); // Q3: starts collapsed
  await expect(control("animation")).toHaveValue(before[0].animation);
  await expect(control("speed")).toHaveValue(String(before[0].speed));

  // Configurer -> stage sprite and inspector; the sibling keeps its own settings.
  await control("animation").selectOption(other);
  await control("click").selectOption(click);
  await control("loop").uncheck();
  await control("speed").selectOption("0.5");
  const changed = { animation: other, clickAnimation: click, loop: false, speed: 0.5 };
  await expect.poll(() => playbackOf(page)).toEqual([changed, before[1]]);
  await expect(page.locator("#animation-select")).toHaveValue(other);
  await expect(page.locator("#click-select")).toHaveValue(click);
  await expect(page.locator("#loop-check")).not.toBeChecked();
  await expect(page.locator("#speed-select")).toHaveValue("0.5");

  // Inspector -> open menu (no scene event for these changes).
  await inspectorSet(page, "speed-select", "2");
  await expect(control("speed")).toHaveValue("2");
  await inspectorSet(page, "loop-check", true);
  await expect(control("loop")).toBeChecked();
  await inspectorSet(page, "click-select", "none");
  await expect(control("click")).toHaveValue("none");
  await inspectorSet(page, "animation-select", before[0].animation);
  await expect(control("animation")).toHaveValue(before[0].animation);
  await inspectorSet(page, "animation-select", other);
  await expect(control("animation")).toHaveValue(other);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  const saved = { animation: other, clickAnimation: "none", loop: true, speed: 2 };
  await expect.poll(() => playbackOf(page)).toEqual([saved, before[1]]);
  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.players.length === 2 && window.__spineViewer.players.every((p) => !!p.skeleton));
  await expect.poll(() => playbackOf(page)).toEqual([saved, before[1]]);
  expect(errors).toEqual([]);
});
