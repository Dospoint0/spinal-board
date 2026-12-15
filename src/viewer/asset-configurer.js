/**
 * asset-configurer.js: mount one isolated asset preview for either host.
 *
 * INDEX
 *   createAssetConfigurer   render into a host element and return its controls
 *     buildLayout           PLACEHOLDER DOM: bar, stage with canvas, tool area
 *     statusText            PLACEHOLDER words for a runtime load status
 *     showCharacter         preview one exact library variant or clear the stage
 *     setMessage            show a message from the host
 *     inspect / drawnPixels state and pixel probes (tests, diagnostics)
 *     dispose               remove the asset, the observer and the DOM
 *   previewVariant          resolve an exact variant without silent fallback
 */
import { defaultVariant, SceneController } from "../runtime/scene.js";
import { createAssetDrafts } from "./asset-drafts.js";
import { createBackgroundToggle } from "./background-toggle.js";
import { createPreviewTools } from "./preview-tools.js";
import { createPreviewTransform } from "./preview-transform.js";

/**
 * In:   { host } — the element to render into (its content is kept; the
 *       configurer appends one root element that fills the host).
 * Out:  { element, bar, tools, showCharacter, setMessage, inspect, drawnPixels, dispose }.
 * Why:  both hosts share an isolated preview and can opt in to scene edits explicitly.
 * Side effects / errors: creates a non-persisting SceneController (persist: false,
 *       audioNoDb: true) so it never writes the editor's saved stage or audio.
 */
export function createAssetConfigurer({ host }) {
  const { root, bar, stage, canvas, tools, status } = buildLayout();
  host.appendChild(root);

  const scene = new SceneController(canvas, stage, [], { persist: false, audioNoDb: true });
  const getDraft = createAssetDrafts();
  const previewTools = createPreviewTools({ tools, scene, stage, canvas });
  const transform = createPreviewTransform({ bar, scene });
  const background = createBackgroundToggle({ bar, scene });
  let missingVariant = false;
  bar.appendChild(status);

  scene.on("status", (sprite, loadStatus) => {
    if (sprite === scene.getActiveSprite()) status.value = statusText(loadStatus);
  });
  const resizeObserver = new ResizeObserver(() => scene.relayout());
  resizeObserver.observe(stage);

  /**
   * In:   none.
   * Out:  the root, bar, stage, canvas, tool area and status elements.
   * Why:  the standalone plumbing uses placeholder controls; inline styles give the
   *       canvas a size (the runtime sizes WebGL from the canvas's CSS box).
   */
  function buildLayout() {
    // PLACEHOLDER: not designed (layout only: bar on top, stage left, tools right).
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
    toolsEl.style.cssText = "overflow:auto;max-width:48%";
    row.append(stageEl, toolsEl);
    rootEl.append(barEl, row);
    // PLACEHOLDER: not designed (status line).
    const statusEl = document.createElement("output");
    statusEl.dataset.viewerStatus = "";
    return { root: rootEl, bar: barEl, stage: stageEl, canvas: canvasEl, tools: toolsEl, status: statusEl };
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
   *       initial PNG edit list and onImageEdits(list) -> Promise<boolean>.
   * Out:  the isolated preview sprite, or null when cleared or the variant is missing.
   * Why:  show file pixels and explicit image edits without copying scene transforms.
   */
  function showCharacter(character, { variantId, animation, draftKey, imageEdits, onImageEdits } = {}) {
    previewTools.clear();
    scene.resetStage();
    transform.reset();
    status.value = "";
    const variant = character ? previewVariant(character, variantId) : null;
    missingVariant = character != null && variant == null;
    scene.setCharacters(variant == null ? [] : [character]);
    if (variant == null) {
      if (missingVariant) status.value = "variantMissing";
      return null;
    }
    const draft = character.variants ? getDraft(character, variant, draftKey ?? undefined) : null;
    const tint = draft ? previewTools.prepareColour(draft) : undefined;
    const sprite = scene.addSprite(character.id, { settings: { variant, animation, tint, imageEdits } });
    previewTools.show(sprite, character.url, draft, onImageEdits, !!character.variants?.[variant]?.companion);
    transform.enable(sprite != null);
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
   * Out:  preview identity, load/playback state, transforms, colour, background and PNG state.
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
      zoom: (model?.layoutConfig.scale ?? 1) * 100,
      rotation: model?.rotation ?? 0,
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
    root.remove();
  }

  return { element: root, bar, tools, showCharacter, setMessage, inspect, drawnPixels, dispose };
}

/** In: library entry and optional explicit variant ID.
 * Out: resolved ID ("main" for URL-only media), or null for a missing ID.
 * Why: SceneController otherwise falls back silently if a requested variant is absent. */
function previewVariant(character, requested) {
  if (!character.variants) return requested == null || requested === "main" ? "main" : null;
  const variant = requested ?? defaultVariant(character);
  return Object.hasOwn(character.variants, variant) && character.variants[variant] ? variant : null;
}
