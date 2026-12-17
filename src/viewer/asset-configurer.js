/**
 * asset-configurer.js: mount one isolated asset preview for either host.
 *
 * INDEX
 *   createAssetConfigurer   render into a host element and return its controls
 *     buildLayout           PLACEHOLDER DOM: bar, left side (animations), tools field, stage with canvas, tool area
 *     statusText            PLACEHOLDER words for a runtime load status
 *     showCharacter         preview one exact library variant or clear the stage
 *     setMessage            show a message from the host
 *     inspect / drawnPixels state and pixel probes (tests, diagnostics)
 *     getSaveData / markSaved / setActiveBaseline   draft-to-file save handoff
 *     restorePreviewPng     after an undone in-place PNG save: restored file + pre-save edits (B-073)
 *     dispose               remove the asset, the observer and the DOM
 *   previewVariant          resolve an exact variant without silent fallback
 *   hostClips               the optional voiceClips option as a list of names (B-069)
 */
import { defaultVariant, SceneController } from "../runtime/scene.js";
import { isPngAsset } from "../runtime/png-replay.js";
import { createAssetDrafts } from "./asset-drafts.js";
import { baselineHash, prepareBaseline, setBaseline } from "./asset-baseline.js";
import { createBackgroundToggle } from "./background-toggle.js";
import { createPointerTools } from "./pointer-tools.js";
import { createPreviewNavigation } from "./preview-navigation.js";
import { createPreviewTools } from "./preview-tools.js";
import { createPreviewTransform } from "./preview-transform.js";
import { exportEditedPng } from "./png-export.js";
import { createSaveControls } from "./save-controls.js";

/**
 * In:   { host, saveAdapter? } — the element to render into (its content is kept; the
 *       configurer appends one root element that fills the host).
 * Out:  { element, bar, tools, showCharacter, setMessage, inspect, drawnPixels,
 *         getSaveData, markSaved, setActiveBaseline, dispose }.
 * Why:  both hosts share an isolated preview and can opt in to scene edits explicitly.
 * Side effects / errors: creates a non-persisting SceneController (persist: false,
 *       audioNoDb: true) so it never writes the editor's saved stage or audio.
 */
export function createAssetConfigurer({ host, saveAdapter = null }) {
  const pointerTools = createPointerTools({ onChange: (next, previous) => previewTools.toolChanged(next, previous) });
  const { root, bar, side, stage, canvas, tools, status } = buildLayout();
  host.appendChild(root);

  const scene = new SceneController(canvas, stage, [], { persist: false, audioNoDb: true });
  const getDraft = createAssetDrafts();
  const previewTools = createPreviewTools({ tools, side, scene, stage, canvas, pointerTools });
  const transform = createPreviewTransform({ bar, scene, canvas });
  createPreviewNavigation({ canvas, isPanning: () => pointerTools.current() === "pan", transform });
  const background = createBackgroundToggle({ bar, scene });
  let missingVariant = false;
  let active = null;
  let saveSeq = 0;
  const saves = new Map();
  let saveControls = null;
  bar.appendChild(status);

  scene.on("status", (sprite, loadStatus) => {
    if (sprite === scene.getActiveSprite()) status.value = statusText(loadStatus);
  });
  const resizeObserver = new ResizeObserver(() => scene.relayout());
  resizeObserver.observe(stage);

  /**
   * In:   none.
   * Out:  the root, bar, left side, stage, canvas, tool area and status elements; the left side
   *       (animation list, B-081) comes first, then the tools field directly left of the stage.
   * Why:  the standalone plumbing uses placeholder controls; inline styles give the
   *       canvas a size (the runtime sizes WebGL from the canvas's CSS box).
   */
  function buildLayout() {
    // PLACEHOLDER: not designed (layout only: bar on top, animation list left (owner, B-081),
    // tools field left of the stage (owner), stage, tools right).
    const rootEl = document.createElement("div");
    rootEl.dataset.viewer = "";
    rootEl.style.cssText = "display:flex;flex-direction:column;height:100%";
    // PLACEHOLDER: not designed (control bar).
    const barEl = document.createElement("div");
    barEl.dataset.viewerBar = "";
    const row = document.createElement("div");
    row.style.cssText = "display:flex;flex:1;min-height:0";
    const stageEl = document.createElement("div");
    stageEl.dataset.viewerStage = "";
    stageEl.style.cssText = "position:relative;flex:1;min-width:0";
    const canvasEl = document.createElement("canvas");
    canvasEl.style.cssText = "display:block;width:100%;height:100%";
    stageEl.appendChild(canvasEl);
    // PLACEHOLDER: not designed (right-hand tool area).
    const toolsEl = document.createElement("aside");
    toolsEl.dataset.viewerTools = "";
    toolsEl.style.cssText = "overflow:auto";
    // PLACEHOLDER: not designed (left side; style.css bounds the list inside it).
    const sideEl = document.createElement("div");
    sideEl.dataset.viewerSide = "";
    row.append(sideEl, pointerTools.element, stageEl, toolsEl);
    rootEl.append(barEl, row);
    // PLACEHOLDER: not designed (status line).
    const statusEl = document.createElement("output");
    statusEl.dataset.viewerStatus = "";
    return { root: rootEl, bar: barEl, side: sideEl, stage: stageEl, canvas: canvasEl, tools: toolsEl, status: statusEl };
  }

  /**
   * In:   status ({ code, ...data }, see src/runtime/SUMMARY.md).
   * Out:  short text: the code, plus the errorCode for errors.
   * Why:  PLACEHOLDER: not designed; expose playback outcomes without final UI copy.
   */
  function statusText(loadStatus) {
    return loadStatus.code === "error" ? `error: ${loadStatus.errorCode}` : loadStatus.code;
  }

  /**
   * In:   library entry or null; optional variant ID, animation, draft key,
   *       initial PNG edit list, onImageEdits(list) -> Promise<boolean>, Spine companion edits
   *       (spineEdits) and onSpineEdits(companion|null) -> Promise<boolean>, colour ("#rrggbb"|null)
   *       and onColour(hex) -> Promise<boolean>, onFileSaved() (after an in-place save),
   *       onFileUndone() (after an in-place save of this asset is undone), and bubble (the opening
   *       sprite's speech-bubble settings or null) with onBubble(settings|null) -> Promise<boolean> (B-056),
   *       voiceClips (file names of the scene's uploaded voice clips, offered as a step's voice
   *       clip; absent or [] = none, B-069), and playback ({ get, set, onChange? } hooks to the opening
   *       sprite's playback settings; adds the Playback menu for a model, B-085).
   * Out:  the isolated preview sprite, or null when cleared or the variant is missing.
   * Why:  show the source plus the originating sprite's explicit edits without copying scene transforms.
   */
  function showCharacter(character, { variantId, animation, draftKey, imageEdits, onImageEdits,
    spineEdits, onSpineEdits, colour, onColour, onFileSaved, onFileUndone, bubble, onBubble, voiceClips, playback } = {}) {
    previewTools.clear();
    pointerTools.reset(false);
    scene.resetStage();
    transform.reset();
    status.value = "";
    const variant = character ? previewVariant(character, variantId) : null;
    missingVariant = character != null && variant == null;
    scene.setCharacters(variant == null ? [] : [character]);
    if (variant == null) {
      active = null;
      if (missingVariant) status.value = "variantMissing";
      return null;
    }
    const draft = getDraft(character, variant, draftKey ?? undefined);
    const variantEntry = character.variants?.[variant];
    const companionUrl = variantEntry?.companion ?? null;
    prepareBaseline(draft, "companion", companionUrl).catch(() => {});
    prepareBaseline(draft, "png", isPngAsset(character.url) ? character.url : null).catch(() => {});
    const tint = character.variants ? previewTools.prepareColour(draft, { colour, onColour }) : undefined;
    const sprite = scene.addSprite(character.id, { settings: { variant, animation, tint, imageEdits } });
    previewTools.show(sprite, character.url, draft,
      { assetIdentity: [character.id, variant, variantEntry?.skel ?? character.url],
        onImageEdits, hasCompanion: !!companionUrl, spineEdits, onSpineEdits, voiceClips: hostClips(voiceClips), playback, bubble, onBubble });
    pointerTools.reset(sprite?.kind === "spine");
    transform.enable(sprite != null);
    active = { sprite, character, variant, draft, variantEntry, onFileSaved, onFileUndone, savedEdits: [] };
    saveControls?.assetChanged();
    return sprite;
  }

  /**
   * In:   text ("" clears).
   * Out:  none; shows the text in the status line.
   * Why:  the host reports its own steps (opening, nothing found) in the same place.
   */
  function setMessage(text) {
    status.value = text;
  }

  /**
   * In:   none.
   * Out:  preview identity, load/playback state, transforms (zoom, rotation, view centre),
   *       pointer tool, colour, background and PNG state.
   * Why:  tests and diagnostics read state without reaching into the runtime.
   */
  function inspect() {
    const sprite = scene.getActiveSprite();
    const model = sprite?.model;
    return {
      characterId: sprite?.characterId ?? null,
      variantId: sprite?.variant ?? null,
      kind: sprite?.kind ?? null,
      status: sprite?.status?.code ?? (missingVariant ? "variantMissing" : null),
      animations: model ? [...model.animationNames] : [],
      animation: model?.currentAnimation ?? null,
      loop: model?.loop ?? null,
      zoom: (model?.layoutConfig.scale ?? 1) * 100,
      rotation: model?.rotation ?? 0,
      centre: transform.centre(),
      tool: pointerTools.current(),
      colour: sprite?.kind === "spine" ? sprite.tint : null,
      png: previewTools.inspectPng(),
      spine: previewTools.inspectSpine(),
      background: background.value(),
    };
  }

  /**
   * In:   none.
   * Out:  number of drawn canvas pixels after one synchronous render.
   * Why:  proves the asset is visible (public SceneController diagnostics).
   */
  function drawnPixels() {
    scene.renderOnce();
    return scene.canvasPixels()?.drawn ?? 0;
  }

  /** In: none. Out: promise of the current draft as a host-neutral save payload, or null.
   * Why: save adapters never inspect viewer internals; only explicit edits become files. */
  async function getSaveData() {
    if (!active?.sprite) return null;
    const { character, variant, draft, variantEntry, sprite } = active;
    if (sprite.kind === "spine") {
      if (!draft.companion) return null;
      const id = `save-${++saveSeq}`;
      const baseHash = await baselineHash(draft, "companion", variantEntry?.companion ?? null);
      saves.set(id, { draft, field: "companion", character, variant, kind: "spine", onFileSaved: active.onFileSaved });
      return { id, kind: "spine", characterId: character.id, variantId: variant,
        asset: { skel: variantEntry.skel, atlas: variantEntry.atlas,
          ...(variantEntry.companion && { companion: variantEntry.companion }) },
        companion: draft.companion, baseHash };
    }
    if (sprite.kind === "image" && isPngAsset(character.url)) {
      const edits = scene.getSpriteImageEdits(sprite.id);
      if (!edits?.ops.length) return null;
      const id = `save-${++saveSeq}`;
      const baseHash = await baselineHash(draft, "png", character.url);
      const blob = await exportEditedPng(character.url, edits);
      saves.set(id, { draft, field: "png", character, variant, kind: "png", blob, sprite, edits,
        onFileSaved: active.onFileSaved });
      return { id, kind: "png", characterId: character.id, variantId: variant,
        url: character.url, baseHash, imageEdits: edits, blob };
    }
    return null;
  }

  /** In: payload id returned by getSaveData and the resulting file hash (or null if restored absent).
   * Out: promise of whether the id was known; updates the draft baseline after an in-place save,
   *   then calls the shown asset's onFileSaved() (PNG and Spine) so the host can clear the sprite's edits.
   * Why: future saves compare against the bytes this session wrote, and edits now in the source file
   *   must not stay on the sprite (PNG edits would replay twice); the PNG preview then re-reads the
   *   saved file, or it would show the old decoded pixels without the edits (B-070).
   * Side effects: a PNG save pushes the preview's pre-save edits on `active.savedEdits` for undo (B-073). */
  async function markSaved(id, hash) {
    const entry = saves.get(id);
    if (!entry) return false;
    setBaseline(entry.draft, entry.field, hash);
    if (entry.onFileSaved) await entry.onFileSaved();
    if (entry.kind === "png" && active?.sprite === entry.sprite) {
      active.savedEdits.push(entry.edits);
      await scene.setSpriteImageEdits(entry.sprite.id, { v: 1, ops: [] });
      await scene.reloadFileImage(entry.character.id);
    }
    return true;
  }

  /** In: hash returned from undo for the active draft; Out: whether it updated a baseline.
   * Why: undo restores previous bytes and must reset conflict detection to those bytes;
   *   the host's onFileUndone() then puts back the sprite's pre-save edits (B-064), and a PNG
   *   preview does the same on its own scene (B-073).
   * Side effects: calls the shown asset's onFileUndone() and the PNG preview restore without awaiting them. */
  function setActiveBaseline(hash) {
    if (!active?.draft) return false;
    const field = active.sprite?.kind === "spine" ? "companion" : "png";
    setBaseline(active.draft, field, hash);
    void active.onFileUndone?.();
    if (field === "png" && active.sprite) void restorePreviewPng(active);
    return true;
  }

  /** In: the active session whose in-place PNG save was just undone.
   * Out: promise; the preview re-reads the restored file, then replays the edits it had before
   *   that save (none if this preview did not make the save, e.g. it was reopened since).
   * Why: B-073: replay starts from the pixels decoded at load, so without the reload the preview
   *   keeps the saved bytes with an empty list and later edits build on the saved file. */
  async function restorePreviewPng(session) {
    const edits = session.savedEdits.pop() ?? null;
    await scene.reloadFileImage(session.character.id);
    if (edits && active === session) await scene.setSpriteImageEdits(session.sprite.id, edits);
  }

  const api = {
    element: root, bar, stage, tools, showCharacter, setMessage, inspect, drawnPixels,
    getSaveData, markSaved, setActiveBaseline, dispose,
  };
  if (saveAdapter?.modes?.length) {
    saveControls = createSaveControls({ host: bar, configurer: api, adapter: saveAdapter });
  }

  /**
   * In:   none.
   * Out:  none.
   * Why:  an embedded host must be able to close the configurer.
   * Side effects / errors: removes the sprite (its render loop stops) and the
   *       DOM; the WebGL context is released by the browser later.
   */
  function dispose() {
    resizeObserver.disconnect();
    showCharacter(null);
    saveControls?.dispose?.();
    root.remove();
  }

  return api;
}

/** In: the host's voiceClips option (anything). Out: a fresh array of its string entries ([] otherwise).
 * Why: the option is optional (B-069); a host without a scene audio library passes nothing. */
function hostClips(voiceClips) {
  return Array.isArray(voiceClips) ? voiceClips.filter((name) => typeof name === "string") : [];
}

/** In: library entry and optional explicit variant ID.
 * Out: resolved ID ("main" for URL-only media), or null for a missing ID.
 * Why: SceneController otherwise falls back silently if a requested variant is absent. */
function previewVariant(character, requested) {
  if (!character.variants) return requested == null || requested === "main" ? "main" : null;
  const variant = requested ?? defaultVariant(character);
  return Object.hasOwn(character.variants, variant) && character.variants[variant] ? variant : null;
}
