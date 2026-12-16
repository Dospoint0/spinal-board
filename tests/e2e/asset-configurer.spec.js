/** Embedded asset configurer: preview-only transforms, file draft identity and pointer tools;
 *  B-052 per-sprite Spine edits and tint (kept on the originating sprite, siblings untouched,
 *  stored in the scene, shown on the stage, kept after a reload and in an offline export) and
 *  B-066 Reset of those Spine edits (disabled without edits, refused, accepted); B-080/B-081
 *  layout in the dialog (bounded Parts list, animation list on the left); B-084 picker Escape;
 *  B-077 Shift+E opens/closes the configurer (not while typing, in preview, with the button
 *  disabled or nothing selected) and no longer toggles edit mode; plain and Caps Lock E do.
 *  The in-place save that clears a sprite's Spine edits is in asset-saving.spec.js. */
import { test, expect } from "playwright/test";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { bootEditor, importSceneSprites } from "./helpers.js";

const SPINE_TOOLS = ["animations", "parts", "hitboxes", "actions", "colour", "crop"];
const PNG_TOOLS = ["crop", "resize", "rotate-flip", "colour-adjust", "colour-key", "fill"];
// B-056: the embedded host also gets the Speech bubble menu, last, for every asset kind.
const BUBBLE_TOOL = "bubble";
const PLAYBACK_TOOL = "playback"; // B-085: editor host only, Spine/Live2D only, before the bubble menu
const EXPORTS = join(process.cwd(), ".fixtures", "exports");

/** In: the dialog. Out: ordered tool identifiers.
 * Why: both hosts must use the approved D4 sequence. */
function tools(dialog) {
  return dialog.locator("[data-viewer-tool]").evaluateAll((nodes) => nodes.map((node) => node.dataset.viewerTool));
}

/** In: a native field locator and its new value. Out: dispatched user input.
 * Why: Chromium's colour picker and range controls also emit input as they change. */
function change(field, value) {
  return field.evaluate((node, next) => {
    node.value = next;
    node.dispatchEvent(new Event("input", { bubbles: true }));
    node.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

/** In: editor page. Out: the current scene's saved state (parsed).
 * Why: B-052 edits must land in the scene record of the originating sprite only. */
const sceneState = (page) => page.evaluate(async () => JSON.parse(JSON.stringify((await window.__spineViewer.scenes.fileObject()).state)));

/** In: a scene state, sprite index and fields. Out: a copy with those fields set on that sprite.
 * Why: expected state = before, plus the originating sprite's edit. */
function withSprite(state, index, fields) {
  const copy = structuredClone(state);
  Object.assign(copy.sprites[index], fields);
  return copy;
}

test("exact variant, preview-only transforms and per-asset draft survive switching editor entries", async ({ page }) => {
  await bootEditor(page);
  await importSceneSprites(page, "Asset configurer", [
    { characterId: "hero40", variant: "normal" },
    { characterId: "hero40", variant: "cover", rotation: 37, scale: 0.75 },
    { characterId: "samples/sample.png" },
  ]);
  const rows = page.locator("#layers-list .element-item");
  await expect(rows).toHaveCount(3);
  await page.waitForFunction(() => window.__spineViewer.players.every((player) => !!player.skeleton));
  const [normal, cover, png] = await page.evaluate(() => window.__spineViewer.sprites().map((sprite) => sprite.id));
  const row = (id) => page.locator(`#layers-list .element-item[data-sprite-id="${id}"]`);
  await row(cover).locator(".element-name").click();
  const open = page.locator("#asset-configurer-btn");
  const dialog = page.locator("#asset-configurer-dialog");
  const close = page.locator("#asset-configurer-close");
  const animation = dialog.locator("[data-viewer-animation]");
  const zoom = dialog.locator("[data-viewer-zoom]");
  const rotation = dialog.locator("[data-viewer-rotation]");
  const colour = dialog.locator("[data-viewer-colour]");
  const before = await sceneState(page);

  await open.click();
  await expect(dialog).toBeVisible();
  await expect(animation.getByRole("option")).toHaveCount(8); // cover, not the 11-animation normal variant
  expect(await tools(dialog)).toEqual([...SPINE_TOOLS, PLAYBACK_TOOL, BUBBLE_TOOL]);
  const initialZoom = await zoom.inputValue();
  await expect(rotation).toHaveValue("0"); // not the scene's 37°
  const initialColour = await colour.inputValue();
  await change(zoom, String(Number(initialZoom) * 1.5));
  await change(rotation, "63");
  await change(colour, "#25a649");
  await expect(colour).toHaveValue("#25a649");
  await page.keyboard.press("Delete");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  // B-052: the tint is kept on the originating (cover) sprite only; transforms stay preview-only.
  const tinted = withSprite(before, 1, { tint: "#25a649" });
  await expect.poll(() => sceneState(page)).toEqual(tinted);
  await expect(page.locator("#tint-color")).toHaveValue("#25a649"); // the inspector shows the active sprite's tint

  await row(normal).locator(".element-edit").click();
  await expect(animation.getByRole("option")).toHaveCount(11);
  await expect(colour).toHaveValue(initialColour);
  await close.click();
  await row(png).locator(".element-edit").click();
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  expect(await tools(dialog)).toEqual([...PNG_TOOLS, BUBBLE_TOOL]);
  await close.click();

  await row(cover).locator(".element-edit").click();
  await expect(animation.getByRole("option")).toHaveCount(8);
  await expect(colour).toHaveValue("#25a649");
  await expect(zoom).toHaveValue(initialZoom);
  await expect(rotation).toHaveValue("0");
  await close.click();
  expect(await sceneState(page)).toEqual(tinted);
  expect(await page.evaluate(() => window.__spineViewer.activeId)).toBe(cover);
});

test("B-080/B-081 embedded at 1280×800: the Parts list scrolls in its box, Hitboxes and the Actions heading are on screen, animations on the left", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#asset-configurer-btn").click();
  const dialog = page.locator("#asset-configurer-dialog");
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  const layout = await dialog.evaluate((node) => {
    const box = (el) => el.getBoundingClientRect();
    const side = node.querySelector("[data-viewer-tools]");
    const list = side.querySelector("[data-viewer-spine-parts]");
    return {
      sideBottom: box(side).bottom, sideScroll: side.scrollTop, listOverflows: list.scrollHeight > list.clientHeight,
      hitboxesBottom: box(side.querySelector('[data-viewer-tool="hitboxes"]')).bottom,
      actionsHeadingBottom: box(side.querySelector('[data-viewer-tool="actions"] > summary')).bottom,
      animationsRight: box(node.querySelector("[data-viewer-animation]")).right,
      canvasLeft: box(node.querySelector("[data-viewer-stage] canvas")).left,
    };
  });
  expect(layout.listOverflows).toBe(true);
  expect(layout.sideScroll).toBe(0);
  expect(layout.hitboxesBottom).toBeLessThanOrEqual(layout.sideBottom);
  expect(layout.actionsHeadingBottom).toBeLessThanOrEqual(layout.sideBottom);
  expect(layout.animationsRight).toBeLessThan(layout.canvasLeft);
});

test("B-084 embedded: Escape closes a step's animation picker first, then the configurer", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#asset-configurer-btn").click();
  const dialog = page.locator("#asset-configurer-dialog");
  await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
  await dialog.locator("[data-viewer-action-add]").click();
  const combobox = dialog.locator("[data-viewer-action-animation]");
  await combobox.click();
  await expect(combobox).toHaveAttribute("aria-expanded", "true");
  await dialog.locator("[data-viewer-action-animation-list] [data-viewer-action-animation-option=\"jump\"]").hover();
  await page.keyboard.press("Escape");
  await expect(combobox).toHaveAttribute("aria-expanded", "false");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("Escape closes the configurer before it reaches a pending perspective tool", async ({ page }) => {
  await bootEditor(page);
  await page.locator("#perspective-btn").click();
  await page.getByRole("button", { name: "Two 6 ft posts" }).click();
  const placement = page.locator("#persp-step-text");
  await expect(placement).toBeVisible();

  await page.locator("#asset-configurer-btn").click();
  const dialog = page.locator("#asset-configurer-dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(placement).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(placement).toBeHidden();
});

test("embedded Spine part and action edits stay on the originating sprite; the other sprite is untouched", async ({ page }) => {
  await bootEditor(page);
  await importSceneSprites(page, "Spine drafts", [{ characterId: "hero40", variant: "normal" }, { characterId: "hero40", variant: "cover" }]);
  await page.waitForFunction(() => window.__spineViewer.players.length === 2 && window.__spineViewer.players.every((p) => !!p.skeleton));
  const before = await sceneState(page);
  const dialog = page.locator("#asset-configurer-dialog");
  const edit = page.locator("#layers-list .element-edit");
  const part = dialog.locator("[data-viewer-spine-part]").first();
  const steps = dialog.locator("[data-viewer-action-step]");
  const close = page.locator("#asset-configurer-close");
  const firstRowId = await page.locator("#layers-list .element-item").first().getAttribute("data-sprite-id");
  const index = await page.evaluate((id) => window.__spineViewer.sprites().findIndex((s) => s.id === id), firstRowId);

  await edit.nth(0).click();
  await expect(part).toBeChecked();
  const slot = await part.getAttribute("data-viewer-spine-part");
  await part.uncheck();
  await dialog.locator("[data-viewer-action-add]").click();
  await expect(steps).toHaveCount(1);
  await close.click();
  const edited = await sceneState(page);
  expect(edited.sprites[index].spineEdits.parts.hidden).toEqual([slot]);
  const { spineEdits, ...rest } = edited.sprites[index];
  expect({ ...edited, sprites: edited.sprites.map((s, i) => (i === index ? rest : s)) }).toEqual(before);

  await edit.nth(1).click();
  await expect(part).toBeChecked();
  await expect(steps).toHaveCount(0);
  await close.click();
  await edit.nth(0).click();
  await expect(part).not.toBeChecked();
  await expect(steps).toHaveCount(1);
  await close.click();
  expect(await sceneState(page)).toEqual(edited);
});

test("embedded pointer tools: Interact by default, part picking, wheel zoom and a box that takes the first Escape", async ({ page }) => {
  await bootEditor(page);
  await importSceneSprites(page, "Pointer tools", [{ characterId: "hero40", variant: "normal" }]);
  await page.waitForFunction(() => window.__spineViewer.players.length === 1 && !!window.__spineViewer.players[0].skeleton);
  const dialog = page.locator("#asset-configurer-dialog");
  const tool = (id) => dialog.locator(`[data-viewer-pointer-tool="${id}"]`);
  const scene = () => page.evaluate(async () => JSON.stringify((await window.__spineViewer.scenes.fileObject()).state));
  const before = await scene();
  await page.locator("#layers-list .element-edit").first().click();
  await expect(dialog.locator("[data-viewer-status]")).toHaveText(/^loaded/);
  await expect(tool("interact")).toHaveAttribute("aria-pressed", "true");
  const canvas = await dialog.locator("[data-viewer-stage] canvas").boundingBox();
  const cx = canvas.x + canvas.width / 2;
  const cy = canvas.y + canvas.height / 2;

  await tool("select").click();
  await page.mouse.click(cx, cy);
  await expect(dialog.locator('[data-viewer-spine-parts] li[aria-current="true"]')).toHaveCount(1);
  const zoom = dialog.locator("[data-viewer-zoom]");
  const initialZoom = Number(await zoom.inputValue());
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, -200);
  await expect.poll(async () => Number(await zoom.inputValue())).toBeGreaterThan(initialZoom);

  const parts = dialog.locator("[data-viewer-spine-part]");
  const all = await parts.count();
  await page.mouse.move(cx - 10, cy - 10);
  await page.mouse.down();
  await page.mouse.move(cx, cy);
  await page.mouse.move(cx + 10, cy + 10);
  await page.mouse.up();
  await expect(dialog.locator("[data-viewer-part-box]")).toBeVisible();
  expect(await dialog.locator("[data-viewer-spine-part]:visible").count()).toBeLessThan(all);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("[data-viewer-part-box]")).toBeHidden();
  await expect(dialog.locator("[data-viewer-spine-part]:visible")).toHaveCount(all);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.locator("#layers-list .element-edit").first().click();
  await expect(tool("interact")).toHaveAttribute("aria-pressed", "true");
  await expect(zoom).toHaveValue(String(initialZoom));
  await page.locator("#asset-configurer-close").click();
  expect(await scene()).toBe(before);
});

/** In: editor or wallpaper page. Out: [{ hidden, visible, tint }] per model of the two sprites, in
 *   stage order left to right: the effective hidden parts, visible slot names and skeleton green.
 * Why: "shown on the stage" means the drawn model uses the sprite's edits, not just the record. */
const stageModels = (page) => page.evaluate(() => {
  const models = window.__spineViewer?.players ?? window.__lwpg.stage.drawOrder();
  const c = document.getElementById("stage-canvas");
  const [w, h] = [c.clientWidth, c.clientHeight];
  return models.slice().sort((a, b) => a.modelRect(w, h).left - b.modelRect(w, h).left).map((m) => ({
    hidden: m.effectiveCompanion?.parts?.hidden ?? [],
    visible: m.slotsInRect(0, 0, w, h, w, h),
    green: Math.round(m.skeleton.color.g * 100) / 100,
  }));
});

test("B-052: Spine edits and tint stay on the originating sprite, survive a reload and reach an offline export", async ({ page, context }) => {
  const name = "B-052 per-sprite edits";
  await bootEditor(page);
  // Two sprites of the same asset and variant (one shared draft key / save baseline): left, right.
  await importSceneSprites(page, name, [
    { characterId: "hero40", variant: "normal", x: 0.3, y: 0.6, scale: 0.5 },
    { characterId: "hero40", variant: "normal", x: 0.7, y: 0.6, scale: 0.5 },
  ]);
  await page.waitForFunction(() => window.__spineViewer.players.length === 2 && window.__spineViewer.players.every((p) => !!p.skeleton));
  const [left, right] = await page.evaluate(() => window.__spineViewer.sprites().map((s) => s.id));
  const dialog = page.locator("#asset-configurer-dialog");
  const editRow = (id) => page.locator(`#layers-list .element-item[data-sprite-id="${id}"] .element-edit`);
  const part = dialog.locator("[data-viewer-spine-part]").first();
  const colour = dialog.locator("[data-viewer-colour]");
  const close = page.locator("#asset-configurer-close");
  const stored = () => page.evaluate(() => {
    const v = window.__spineViewer;
    return v.sprites().map((s) => ({ edits: v.scene.getSpriteSpineEdits(s.id)?.parts?.hidden ?? null, tint: v.scene.sprites.get(s.id).tint }));
  });

  await editRow(left).click();
  await expect(part).toBeChecked();
  const slot = await part.getAttribute("data-viewer-spine-part");
  await part.uncheck();
  await change(colour, "#25a649");
  await close.click();

  // Stored on the originating sprite only, and drawn right away.
  await expect.poll(stored).toEqual([{ edits: [slot], tint: "#25a649" }, { edits: null, tint: "#ffffff" }]);
  const shown = await stageModels(page);
  expect(shown.map((m) => m.hidden)).toEqual([[slot], []]);
  expect(shown[0].visible).not.toContain(slot);
  expect(shown[0].green).toBeLessThan(shown[1].green);

  // Same draft key, but each opening starts from that sprite's own values.
  await editRow(right).click();
  await expect(part).toBeChecked();
  await expect(colour).toHaveValue("#ffffff");
  await close.click();
  await editRow(left).click();
  await expect(part).not.toBeChecked();
  await expect(colour).toHaveValue("#25a649");
  await close.click();
  expect(await stored()).toEqual([{ edits: [slot], tint: "#25a649" }, { edits: null, tint: "#ffffff" }]);

  await page.reload();
  await page.waitForFunction(() => window.__spineViewer?.players.length === 2 && window.__spineViewer.players.every((p) => !!p.skeleton));
  await expect.poll(stored).toEqual([{ edits: [slot], tint: "#25a649" }, { edits: null, tint: "#ffffff" }]);
  expect((await stageModels(page)).map((m) => m.hidden)).toEqual([[slot], []]);

  const exporting = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/export");
  await page.locator("#export-btn").click();
  expect((await exporting).ok()).toBe(true);
  try {
    const packageUrl = new URL(`/.fixtures/exports/${encodeURIComponent(name)}/`, page.url()).href;
    const offline = await context.newPage();
    await offline.route("**/*", (route) => (route.request().url().startsWith(packageUrl) ? route.continue() : route.abort()));
    await offline.goto(`${packageUrl}index.html`);
    await offline.waitForFunction(() => window.__lwpg?.ready === true, undefined, { timeout: 40000 });
    const baked = JSON.parse(await offline.locator("#lwpg-scene").textContent()).state.sprites;
    expect(baked.map((s) => [s.spineEdits?.parts?.hidden ?? null, s.tint])).toEqual([[[slot], "#25a649"], [null, "#ffffff"]]);
    await expect.poll(async () => (await stageModels(offline)).map((m) => m.hidden)).toEqual([[slot], []]);
    const drawn = await stageModels(offline);
    expect(drawn[0].visible).not.toContain(slot);
    expect(drawn[0].green).toBeLessThan(drawn[1].green);
  } finally {
    rmSync(join(EXPORTS, name), { recursive: true, force: true });
    rmSync(join(EXPORTS, `${name}.zip`), { force: true });
  }
});

test("B-066: Reset drops the sprite's Spine edits so the stage uses the file again", async ({ page }) => {
  await bootEditor(page);
  await importSceneSprites(page, "Spine reset", [{ characterId: "hero40", variant: "normal" }]);
  await page.waitForFunction(() => window.__spineViewer.players.length === 1 && !!window.__spineViewer.players[0].skeleton);
  const dialog = page.locator("#asset-configurer-dialog");
  const reset = dialog.locator("[data-viewer-spine-reset]");
  const part = dialog.locator("[data-viewer-spine-part]").first();
  const edits = () => page.evaluate(() => {
    const s = window.__spineViewer.scene;
    return s.getSpriteSpineEdits(s.findSpriteByModel(window.__spineViewer.players[0]).id);
  });
  await page.locator("#layers-list .element-edit").first().click();
  await expect(dialog.locator("[data-viewer-status]")).toHaveText(/^loaded/);

  // No edits: disabled.
  await expect(reset).toHaveText("Reset");
  await expect(reset).toBeDisabled();
  const slot = await part.getAttribute("data-viewer-spine-part");
  expect((await stageModels(page))[0].hidden).toEqual([]);
  await part.uncheck();
  await expect(reset).toBeEnabled();
  expect((await edits()).parts.hidden).toEqual([slot]);
  await expect.poll(async () => (await stageModels(page))[0].hidden).toEqual([slot]);

  // Refused by the owning scene: the edits stay and the status says so.
  await page.evaluate(() => {
    const s = window.__spineViewer.scene;
    s.__realSetSpineEdits = s.setSpriteSpineEdits;
    s.setSpriteSpineEdits = () => false;
  });
  await reset.click();
  await expect(dialog.locator("[data-viewer-spine-status]")).toHaveText("Edit not applied");
  await expect(part).not.toBeChecked();
  await expect(reset).toBeEnabled();
  await page.evaluate(() => {
    const s = window.__spineViewer.scene;
    s.setSpriteSpineEdits = s.__realSetSpineEdits;
    delete s.__realSetSpineEdits;
  });
  expect((await edits()).parts.hidden).toEqual([slot]);

  // Accepted: the sprite uses the file again, on the stage and in the scene record.
  await reset.click();
  await expect(reset).toBeDisabled();
  await expect(part).toBeChecked();
  expect(await edits()).toBeNull();
  await expect.poll(async () => (await stageModels(page))[0].hidden).toEqual([]);
  expect((await sceneState(page)).sprites[0]).not.toHaveProperty("spineEdits");
  await page.locator("#asset-configurer-close").click();
  await page.locator("#layers-list .element-edit").first().click();
  await expect(dialog.locator("[data-viewer-status]")).toHaveText(/^loaded/);
  await expect(reset).toBeDisabled();
  await expect(part).toBeChecked();
});

/** In: none. Out: a tiny valid mono 8 kHz WAV (0.2 s of silence) as a Buffer.
 * Why: B-069 (e) needs an uploaded voice clip; no audio assets live in the repo. */
function silentWav() {
  const n = 1600;
  const b = Buffer.alloc(44 + n);
  b.write("RIFF", 0); b.writeUInt32LE(b.length - 8, 4); b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34); b.write("data", 36); b.writeUInt32LE(n, 40); b.fill(128, 44);
  return b;
}

test("B-069 (e): the embedded configurer offers the scene's voice clips as an action step's Clip", async ({ page }) => {
  await bootEditor(page);
  await page.setInputFiles("#audio-upload", { name: "voice.wav", mimeType: "audio/wav", buffer: silentWav() });
  await expect(page.locator("#audio-custom .audio-item")).toHaveCount(1);
  const names = await page.evaluate(() => window.__spineViewer.scene.voiceClipNames());
  expect(names.length).toBeGreaterThan(0);

  const dialog = page.locator("#asset-configurer-dialog");
  await page.locator("#asset-configurer-btn").click();
  await dialog.locator("[data-viewer-action-add]").click();
  await dialog.locator("[data-viewer-action-voice]").first().selectOption("clip");
  const offered = await dialog.locator("[data-viewer-action-voice-clip]").first().locator("option").evaluateAll(
    (nodes) => nodes.map((n) => n.value).filter(Boolean));
  expect(offered).toEqual(names);
  await page.locator("#asset-configurer-close").click();

  // Cleanup: remove the uploaded file from the asset folder.
  await page.click("#audio-custom .audio-remove");
  await expect(page.locator("#audio-custom .audio-item")).toHaveCount(0);
});

test("B-077: Shift+E opens the configurer on the selected sprite and closes it; E alone toggles edit mode", async ({ page }) => {
  await bootEditor(page);
  const dialog = page.locator("#asset-configurer-dialog");
  const editBtn = page.locator("#edit-btn");
  const editing = () => editBtn.evaluate((el) => el.classList.contains("active"));
  const before = await editing();

  await page.keyboard.press("Shift+E");
  await expect(dialog).toBeVisible();
  // Focus is inside the modal dialog; Shift+E there closes it again.
  expect(await page.evaluate(() => document.getElementById("asset-configurer-dialog").contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Shift+E");
  await expect(dialog).toBeHidden();
  expect(await editing()).toBe(before); // Shift+E never toggles edit mode.

  // Typing in a field inside the dialog: Shift+E is text, not a shortcut.
  await page.keyboard.press("Shift+E");
  await expect(dialog).toBeVisible();
  await page.evaluate(() => {
    const field = document.createElement("input");
    field.id = "b077-probe";
    document.getElementById("asset-configurer-host").append(field);
    field.focus();
  });
  await page.keyboard.press("Shift+E");
  await expect(dialog).toBeVisible();
  await expect(page.locator("#b077-probe")).toHaveValue("E");
  await page.evaluate(() => document.getElementById("b077-probe").remove());
  await page.locator("#asset-configurer-close").click();
  await expect(dialog).toBeHidden();

  // Plain E, and Caps Lock "E" without Shift, still toggle edit mode.
  await page.locator("#top-bar .brand").click();
  await page.keyboard.press("e");
  expect(await editing()).toBe(!before);
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "E", bubbles: true })));
  expect(await editing()).toBe(before);
  await expect(dialog).toBeHidden();

  // Guards: typing in an editor field, preview, a disabled button, nothing selected.
  await page.locator("#zoom-input").focus();
  await page.keyboard.press("Shift+E");
  await expect(dialog).toBeHidden();
  await page.locator("#top-bar .brand").click();
  await page.keyboard.press("f");
  await expect(page.locator("body")).toHaveClass(/preview/);
  await page.keyboard.press("Shift+E");
  await expect(dialog).toBeHidden();
  await page.keyboard.press("f");
  await page.evaluate(() => (document.getElementById("asset-configurer-btn").disabled = true));
  await page.keyboard.press("Shift+E");
  await expect(dialog).toBeHidden();
  await page.evaluate(() => (document.getElementById("asset-configurer-btn").disabled = false));
  await importSceneSprites(page, "B-077 empty", []);
  await expect.poll(() => page.evaluate(() => window.__spineViewer.sprites().length)).toBe(0);
  await page.keyboard.press("Shift+E");
  await expect(dialog).toBeHidden();
});
