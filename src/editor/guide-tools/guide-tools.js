/**
 * guide-tools.js: entry of the editor's guide-tools sub-module; the
 * aspect-ratio frame and the perspective tool instance.
 *
 * INDEX
 *   createGuideTools      compose the guide tools; return what main.js calls
 *   initPerspectiveTool   create the perspective tool at boot (inside createGuideTools)
 *   getPerspective        the perspective tool, or null before boot (inside createGuideTools)
 *   wireControls          connect the guides select (inside createGuideTools)
 *
 * NOTES
 *   The perspective tool itself is ./perspective/ (perspective-tool.js); this file only
 *   creates it and hands it to the other concerns through getPerspective.
 */
import { initPerspective } from "./perspective/perspective-tool.js";
import { createAspectGuides } from "./aspect-guides.js";

/** In: deps {
 *     scene: SceneController; charactersById; scaleControl (../scale-control.js);
 *     getActiveSprite(); pinSprite(sprite), updateEditOverlays(): stage (../stage/);
 *     playSound(name): ../sfx.js; backdropPresets(): bundled backdrop file names (../scene-settings/);
 *     clientToStage(clientX, clientY): pointer -> stage px at any view zoom (../view-zoom/);
 *     isSceneModalOpen(): whether the asset configurer owns keyboard input;
 *     elements: { stage (#stage: hosts the perspective panel), stageContent (#stage-content:
 *       hosts the perspective overlay), stageCanvas, statusEl, guidesSelect, guidesOverlay, scaleRange,
 *       guidesSlot (bottom-strip spot for the guides button, B-039) } }
 * Out: { getPerspective, initPerspectiveTool, restoreGuides, applyGuides,
 *   updateGuidesOverlay, cycleGuides, wireControls }
 * Why: everything comes in explicitly, so this sub-module never imports main.js. */
export function createGuideTools(deps) {
  const { scene, charactersById, scaleControl, getActiveSprite, pinSprite, updateEditOverlays, playSound, backdropPresets, clientToStage } = deps;
  const { stage, stageContent, stageCanvas, statusEl, guidesSelect, scaleRange, guidesSlot } = deps.elements;
  const aspect = createAspectGuides(deps);
  /** Perspective tool (./perspective/perspective-tool.js); created at boot by initPerspectiveTool. */
  let persp = null;

  /** In: none (uses deps).
   * Out: no return value; creates the perspective tool and its panel controls.
   * Why: runs at boot after the chrome is restored, so the tool needs the active
   *   scene without owning editor boot or persistence. */
  function initPerspectiveTool() {
    persp = initPerspective({
      scene,
      stage,
      stageContent,
      stageCanvas,
      statusEl,
      footerAnchor: guidesSlot,
      // B-039 (D1): the aspect-ratio field lives in the guides panel.
      aspectControl: guidesSelect.closest("label"),
      panelAnchor: scaleRange.closest(".panel-section"),
      renderScale: scaleControl.render,
      getActiveSprite,
      pinSprite,
      updateEditOverlays,
      charactersById,
      playSound,
      backdropPresets,
      clientToStage,
      isSceneModalOpen: deps.isSceneModalOpen,
    });
  }

  /** In: none.
   * Out: the perspective tool, or null before initPerspectiveTool ran.
   * Why: stage, inspector, scenes, chrome and main.js reach the tool only through this. */
  function getPerspective() {
    return persp;
  }

  /** In: none (uses deps.elements).
   * Out: no return value; applies the guides select on change.
   * Why: called from main.js's wireEvents at the old "Guides + preview" spot. */
  function wireControls() {
    guidesSelect.addEventListener("change", aspect.applyGuides);
  }

  return {
    getPerspective,
    initPerspectiveTool,
    restoreGuides: aspect.restoreGuides,
    applyGuides: aspect.applyGuides,
    updateGuidesOverlay: aspect.updateGuidesOverlay,
    cycleGuides: aspect.cycleGuides,
    wireControls,
  };
}
