/**
 * presets.js: perspective presets for empty backdrops (transparent or solid
 * colour): fixed camera set-ups turned into ordinary, editable guides.
 *
 * INDEX
 *   PERSPECTIVE_PRESETS   the fixed preset list: id, camera height (cm), horizon (fraction of frame height)
 *   DEFAULT_PRESET_ID     the preset for explicit activation over an empty backdrop with no guides
 *   PRESET_POST_LAYOUT    where the preset's height posts stand (frame fractions)
 *   presetGuides          guide elements (stored u, v form) that solve to a preset
 *   _postFor              internal: one post standing at a foot point for a preset
 *
 * NOTES
 *   EDITABLE DEFAULTS: every number a preset uses lives in PERSPECTIVE_PRESETS
 *   and PRESET_POST_LAYOUT; change them there only.
 *   A preset is three height posts (DEFAULT_GUIDE_HEIGHT_CM tall) on the
 *   floor of a level camera: two near, one farther back. Their feet are not
 *   collinear, so solvePerspective fits them exactly (status "absolute", no
 *   level-camera assumption) and yields a horizontal horizon at horizonV and a
 *   camera height of cameraHeightCm.
 *   Aspect ratio: presets do NOT need the frame. With a level camera, a post
 *   whose foot is at v_f has its head at v_f - (v_f - horizonV) * post / camera;
 *   both the horizon and the camera height the solver recovers depend only on
 *   v fractions, so the same (u, v) points hold for any frame width/height.
 *   With the defaults below, every point stays inside the frame (0.35..0.9 in v).
 *   No labels here: display names for preset ids live in the editor.
 */
import { DEFAULT_GUIDE_HEIGHT_CM } from "./perspective.js";
import { guideElementsFromPoints } from "./guide-elements.js";

/** Fixed list (owner decision 2026-12-14). horizonV: 0 = top, 1 = bottom of the frame. */
export const PERSPECTIVE_PRESETS = Object.freeze([
  Object.freeze({ id: "eyeLevel", cameraHeightCm: 160, horizonV: 0.5 }),
  Object.freeze({ id: "lowAngle", cameraHeightCm: 50, horizonV: 0.75 }),
  Object.freeze({ id: "highAngle", cameraHeightCm: 300, horizonV: 0.25 }),
]);

export const DEFAULT_PRESET_ID = "eyeLevel";

/** Post feet: two near feet at nearFootV, one far foot farDepth of the way
 * from the near feet back to the horizon (0 = at the near feet, 1 = on the horizon). */
export const PRESET_POST_LAYOUT = Object.freeze({
  nearFootV: 0.9,
  nearFootU: Object.freeze([0.25, 0.75]),
  farFootU: 0.5,
  farDepth: 0.5,
});

/** In: presetId (an id from PERSPECTIVE_PRESETS), newId(prefix) -> unique id string.
 * Out: array of three new post elements with { u, v } points (as hand-placed posts);
 *   [] for an unknown id.
 * Why: a preset applies as ordinary guides the user can then adjust; the editor
 *   stores { elements: presetGuides(...) } as the scene's guides. */
export function presetGuides(presetId, newId) {
  const preset = PERSPECTIVE_PRESETS.find((p) => p.id === presetId);
  if (!preset) return [];
  const { nearFootV, nearFootU, farFootU, farDepth } = PRESET_POST_LAYOUT;
  const farFootV = nearFootV + (preset.horizonV - nearFootV) * farDepth;
  return [
    _postFor(preset, nearFootU[0], nearFootV, newId),
    _postFor(preset, nearFootU[1], nearFootV, newId),
    _postFor(preset, farFootU, farFootV, newId),
  ];
}

/** In: preset, foot point (u, v), newId(prefix).
 * Out: one post element, DEFAULT_GUIDE_HEIGHT_CM tall, standing at (u, v).
 * Why: on a level camera's floor an upright's image height is proportional to
 *   its foot's distance below the horizon, scaled by post height / camera height. */
function _postFor(preset, u, v, newId) {
  const headV = v - ((v - preset.horizonV) * DEFAULT_GUIDE_HEIGHT_CM) / preset.cameraHeightCm;
  return guideElementsFromPoints("post", [{ u, v }, { u, v: headV }], newId)[0];
}
