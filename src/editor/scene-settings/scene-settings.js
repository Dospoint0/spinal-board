/**
 * scene-settings.js: entry of the editor's scene-settings sub-module; the
 * background-mode controls for scene-wide settings: background, backdrop image
 * adjustments (B-033b) and master audio volume.
 *
 * INDEX
 *   createSceneSettings   compose the scene-settings controls; return what main.js calls
 *   syncVolumeControl     show the scene's audio volume on the slider (inside createSceneSettings)
 *   wireVolumeControl     connect the volume slider (inside createSceneSettings)
 */
import { ANIME_BACKDROP_PREFIX, createBackgroundControls } from "./background-controls.js";
import { createBackdropAdjustControls } from "./backdrop-adjust-controls.js";

/** In: deps {
 *     scene: SceneController; getCurrentSceneId(): the current scene id (main.js);
 *     late-bound: clientToStage(x, y) (../view-zoom/), isEditMode() (../stage/),
 *       isBackgroundShown() (../panel-modes/), getActiveSprite() (main.js);
 *     elements: { backgroundSelect, backgroundColorInput, backgroundFile, audioVolumeRange, statusEl,
 *       the backdrop adjustment inputs (see backdrop-adjust-controls.js), stageContent, stageCanvas } }
 * Out: { backdrops: { prefix, presetNames() }, syncBackgroundControls, syncVolumeControl,
 *   wireVolumeControl, wireBackgroundControls }
 * Why: everything comes in explicitly, so this sub-module never imports main.js. */
export function createSceneSettings(deps) {
  const { scene } = deps;
  const { audioVolumeRange } = deps.elements;
  const background = createBackgroundControls(deps);
  const adjust = createBackdropAdjustControls(deps);

  /** In: none (reads scene.audioVolume).
   * Out: no return value; sets the slider (0–100).
   * Why: a loaded scene brings its own volume. */
  function syncVolumeControl() {
    audioVolumeRange.value = String(Math.round(scene.audioVolume * 100));
  }

  /** In: none.
   * Out: no return value; the slider sets and persists scene.audioVolume.
   * Why: called from main.js's wireEvents at the old "Global audio volume" spot. */
  function wireVolumeControl() {
    audioVolumeRange.addEventListener("input", () => {
      scene.audioVolume = Number(audioVolumeRange.value) / 100;
      scene.persistStage();
    });
  }

  return {
    backdrops: { prefix: ANIME_BACKDROP_PREFIX, presetNames: background.backdropPresetNames },
    syncBackgroundControls: () => {
      background.syncBackgroundControls();
      adjust.syncBackdropAdjustControls();
    },
    syncVolumeControl,
    wireVolumeControl,
    wireBackgroundControls: () => {
      background.wireBackgroundControls();
      adjust.wireBackdropAdjustControls();
    },
  };
}
