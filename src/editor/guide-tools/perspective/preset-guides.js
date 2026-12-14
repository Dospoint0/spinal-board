/**
 * preset-guides.js: applying the perspective presets (src/guides/presets.js)
 * as the scene's own guides on empty backdrops (transparent or solid colour).
 *
 * INDEX
 *   createPresetGuides   factory; returns the functions below
 *   isEmptyBackdrop      whether the backdrop is empty (no image or video)
 *   applyPreset          replace the scene's guides with a preset's
 *   applyDefaultPreset   apply the default preset when the backdrop and the guides are empty
 *   matchingPresetId     the preset the scene's guides still equal, or null
 *   _sameGuides          internal: whether two element lists have the same points and heights
 *
 * NOTES
 *   Owner decision 2026-12-14 (B-011): presets apply only when perspective is
 *   turned on with the master switch over an empty backdrop with no guides in force;
 *   existing guides are never replaced automatically. Applied guides are
 *   ordinary scene guides: no preset id is stored; the select shows a preset
 *   only while the guides still equal it (matchingPresetId).
 */
import { PERSPECTIVE_PRESETS, DEFAULT_PRESET_ID, presetGuides } from "../../../guides/presets.js";
import { GUIDE_POINT_PATHS, guidePoint } from "../../../guides/guide-elements.js";
import { guideId } from "./guide-id.js";

/** In: deps { scene, state (tool-state.js), model (perspective-model.js) }.
 * Out: { applyPreset, applyDefaultPreset, matchingPresetId }.
 * Why: the master switch and preset select share the same rules for replacing guides. */
export function createPresetGuides({ scene, state, model }) {
  /** In: none (scene background).
   * Out: true for a transparent or colour backdrop; false for an image or video
   *   (bundled backdrops included).
   * Why: presets are only offered where there is no picture to mark guides on.
   *   bgMode alone decides: while a scene's image is still loading, bgMode is
   *   already "image" (not empty); the runtime resets it to "transparent" if none loads. */
  function isEmptyBackdrop() {
    return scene.bgMode !== "image";
  }

  /** In: presetId (an id from PERSPECTIVE_PRESETS).
   * Out: true when applied; false for an unknown id or an ineligible scene.
   * Why: a preset becomes the scene's own guides (adjusted like hand-placed ones);
   *   switching presets replaces the whole guide set.
   * Side effects / errors: sets state.settings.guides; caller re-solves and persists. */
  function applyPreset(presetId) {
    if (!state.settings.enabled || !isEmptyBackdrop()) return false;
    const elements = presetGuides(presetId, guideId);
    if (!elements.length) return false;
    state.settings.guides = { elements };
    return true;
  }

  /** In: none (backdrop, effective guides).
   * Out: true when the default preset was applied.
   * Why: an explicit off→on transition can start from eye level on an empty backdrop;
   *   any guides already in force are kept.
   * Side effects / errors: as applyPreset when it applies. */
  function applyDefaultPreset() {
    if (model.effective().guides?.elements?.length) return false;
    return applyPreset(DEFAULT_PRESET_ID);
  }

  /** In: none (state.settings.guides).
   * Out: the id of an exact preset match on an empty backdrop (ids and frame
   *   metadata ignored), or null for absent or nonmatching guides.
   * Why: the select shows the applied preset without storing a preset id. */
  function matchingPresetId() {
    if (!isEmptyBackdrop()) return null;
    const elements = state.settings.guides?.elements;
    if (!elements?.length) return null;
    const match = PERSPECTIVE_PRESETS.find((p) => _sameGuides(elements, presetGuides(p.id, () => "")));
    return match ? match.id : null;
  }

  return { isEmptyBackdrop, applyPreset, applyDefaultPreset, matchingPresetId };
}

/** In: two guide element lists (stored u, v form).
 * Out: true when both have the same types, reference roles, heights and points, in order.
 * Why: stored points round-trip exactly through JSON, so exact equality
 *   tells an untouched preset from an adjusted one. */
function _sameGuides(a, b) {
  if (a.length !== b.length) return false;
  return a.every((el, i) => {
    const other = b[i];
    if (el.type !== other.type || !!el.eyeTest !== !!other.eyeTest || el.heightCm !== other.heightCm) return false;
    return (GUIDE_POINT_PATHS[el.type] || []).every((path) => {
      const p = guidePoint(el, path);
      const q = guidePoint(other, path);
      return p?.u === q?.u && p?.v === q?.v;
    });
  });
}
