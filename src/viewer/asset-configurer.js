/**
 * asset-configurer.js: the mountable asset configurer (B-010). Shows ONE
 * library entry (Spine model, PNG, GIF or video) on a coloured or transparent
 * background, with an empty tool area on the right. The standalone page
 * (viewer-page.js) mounts it now; the editor will mount the same factory later.
 *
 * INDEX
 *   createAssetConfigurer   render into a host element and return its controls
 *     buildLayout           PLACEHOLDER DOM: bar, stage with canvas, tool area
 *     statusText            PLACEHOLDER words for a runtime load status
 *     showCharacter         replace the shown asset with one library entry
 *     inspect / drawnPixels state and pixel probes (tests, diagnostics)
 *     dispose               remove the asset, the observer and the DOM
 */
import { SceneController } from "../runtime/scene.js";
import { createAnimationSelect } from "./animation-select.js";
import { createBackgroundToggle } from "./background-toggle.js";

/**
 * In:   { host } — the element to render into (its content is kept; the
 *       configurer appends one root element that fills the host).
 * Out:  { element, bar, tools, showCharacter, setMessage, inspect, drawnPixels, dispose }.
 * Why:  one implementation for the standalone page and the later embedded
 *       editor mode; the host decides how an asset is chosen.
 * Side effects / errors: creates a read-only SceneController (persist: false,
 *       audioNoDb: true) so it never writes the editor's saved stage or audio.
 */
export function createAssetConfigurer({ host }) {
  const { root, bar, stage, canvas, tools, status } = buildLayout();
  host.appendChild(root);

  const scene = new SceneController(canvas, stage, [], { persist: false, audioNoDb: true });
  const animation = createAnimationSelect({ bar, scene });
  const background = createBackgroundToggle({ bar, scene });
  bar.appendChild(status);

  scene.on("status", (sprite, loadStatus) => {
    status.value = statusText(loadStatus);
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
    // PLACEHOLDER: not designed (right-hand tool area, intentionally empty; see SUMMARY PLANNED).
    const toolsEl = document.createElement("aside");
    toolsEl.dataset.viewerTools = "";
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
   * In:   character (a library entry whose URLs already resolve), or null to clear.
   * Out:  the new sprite record, or null.
   * Why:  the configurer shows exactly one asset; opening another replaces it.
   * Side effects / errors: removes the previous sprite and replaces the scene's
   *       catalogue; load errors arrive as statuses, never as throws.
   */
  function showCharacter(character) {
    scene.resetStage();
    scene.setCharacters(character ? [character] : []);
    animation.reset();
    status.value = "";
    if (!character) return null;
    return scene.addSprite(character.id);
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
   * Out:  { characterId, kind, status, animations, animation, background } of the shown asset.
   * Why:  tests and diagnostics read state without reaching into the runtime.
   */
  function inspect() {
    const sprite = scene.getActiveSprite();
    const model = sprite?.model;
    return {
      characterId: sprite?.characterId ?? null,
      kind: sprite?.kind ?? null,
      status: sprite?.status?.code ?? null,
      animations: model ? [...model.animationNames] : [],
      animation: model?.currentAnimation ?? null,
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
    scene.resetStage();
    root.remove();
  }

  return { element: root, bar, tools, showCharacter, setMessage, inspect, drawnPixels, dispose };
}
