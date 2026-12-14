/**
 * inspector.js: entry of the editor's inspector sub-module; builds the sprite
 * inspector (settings panel for the active sprite) from main.js's dependencies.
 *
 * INDEX
 *   createInspector        compose the inspector parts; return what main.js calls
 *   syncControlsToActive   show the active sprite's settings in every section (inside createInspector)
 *   wireControls           connect every inspector control (inside createInspector)
 *
 * NOTES
 *   The parts call each other through `parts`, an object filled right after
 *   they are created; they only look functions up in it when called.
 */
import { createPlaybackControls } from "./playback-controls.js";
import { createAppearanceControls } from "./appearance-controls.js";
import { createAudioPanel } from "./audio-panel.js";
import { createSnippetControls } from "./snippet-controls.js";
import { createBubbleControls } from "./bubble-controls.js";
import { createLookControls } from "./look-controls.js";

/** In: deps {
 *     scene: SceneController; charactersById: its live id -> character Map;
 *     browserMode: true for the static editor without a library server;
 *     scaleControl: the shared scale slider (../scale-control.js);
 *     getPerspective(): the perspective tool or null; getActiveSprite(), getActivePlayer();
 *     setSpriteScale(scale), updateEditOverlays(): stage editing (../stage/);
 *     populateLayerSelect(): layers (../layers/); setPreview(on): editor chrome (../chrome/);
 *     statusText(status): runtime status object -> status line text (../status-text.js);
 *     autoMatchSprite(id) (optional): one-shot Scene look auto-match (B-037);
 *     elements: inspector nodes keyed by their main.js names (see main.js) }
 * Out: { syncControlsToActive, onActiveAnimationsChanged, populateBubbleBones,
 *   rebuildAudioPanel, stopBubblePlacement, populateSpeedSelect, wireControls }
 * Why: everything comes in explicitly, so this sub-module never imports main.js. */
export function createInspector(deps) {
  const ctx = { ...deps };
  const parts = {};
  Object.assign(
    parts,
    createPlaybackControls(ctx),
    createAppearanceControls(ctx),
    createAudioPanel(ctx, parts),
    createSnippetControls(ctx),
    createBubbleControls(ctx),
    createLookControls(ctx)
  );
  const { scene, charactersById, getActiveSprite, populateLayerSelect, statusText } = deps;
  const {
    characterLabel, variantSelect, animationSelect, clickSelect, playPauseBtn,
    mirrorCheck, layerSelect, statusEl, speedSelect, loopCheck, audioVolumeRange,
  } = deps.elements;

  /** In: none (reads the active sprite and the scene).
   * Out: no return value; refreshes every inspector section (or clears them with no selection).
   * Why: each selection has its own playback, transform and appearance settings; which
   *   part of the panel shows is ../panel-modes/ (B-039). */
  function syncControlsToActive() {
    const sprite = getActiveSprite();
    if (!sprite) {
      characterLabel.textContent = "—";
      variantSelect.innerHTML = "";
      variantSelect.disabled = true;
      animationSelect.innerHTML = "";
      animationSelect.disabled = true;
      clickSelect.innerHTML = "";
      clickSelect.disabled = true;
      playPauseBtn.disabled = true;
      mirrorCheck.checked = false;
      mirrorCheck.disabled = true;
      layerSelect.innerHTML = "";
      layerSelect.disabled = true;
      statusEl.textContent = "";
      return;
    }
    const character = charactersById.get(sprite.characterId);
    characterLabel.textContent = character?.name ?? "—";
    parts.populateVariantSelectFor(sprite);
    if (sprite.model.animationNames.length) {
      parts.onActiveAnimationsChanged(sprite, sprite.model.animationNames, sprite.model.currentAnimation);
    } else {
      animationSelect.innerHTML = "";
      const opt = document.createElement("option");
      opt.textContent = "(no animations)";
      opt.disabled = true;
      opt.selected = true;
      animationSelect.appendChild(opt);
      animationSelect.disabled = true;
      clickSelect.innerHTML = "";
      clickSelect.disabled = true;
    }
    speedSelect.value = String(sprite.model.speed);
    loopCheck.checked = sprite.model.loop;
    parts.syncAppearanceControls(sprite);
    parts.syncLookControls(sprite);
    populateLayerSelect();
    layerSelect.disabled = false;
    if (scene.layers.some((l) => l.id === sprite.layer)) layerSelect.value = sprite.layer;
    else layerSelect.value = scene.layers[0]?.id ?? "";
    audioVolumeRange.value = String(Math.round(scene.audioVolume * 100));
    parts.syncBubbleControls(sprite);
    parts.rebuildAudioPanel();
    parts.updatePlayPauseLabel();
    statusEl.textContent = statusText(sprite.status);
  }

  /** In: none (uses deps.elements).
   * Out: no return value; adds the listeners of every inspector section.
   * Why: called from main.js's wireEvents where the first inspector listener was
   *   added; every listener targets an inspector node, except the bubble Escape
   *   key listener, which still follows onKeyDown on window. */
  function wireControls() {
    parts.wirePlaybackControls();
    parts.wireAppearanceControls();
    parts.wireAudioControls();
    parts.initBubbleControls();
    parts.wireSnippetControls();
    parts.wireLookControls();
  }

  return {
    syncControlsToActive,
    onActiveAnimationsChanged: parts.onActiveAnimationsChanged,
    populateBubbleBones: parts.populateBubbleBones,
    rebuildAudioPanel: parts.rebuildAudioPanel,
    stopBubblePlacement: parts.stopBubblePlacement,
    populateSpeedSelect: parts.populateSpeedSelect,
    wireControls,
  };
}
