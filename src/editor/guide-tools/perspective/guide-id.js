/**
 * guide-id.js: ids for new guide elements (hand-placed guides and presets).
 *
 * INDEX
 *   guideId   unique id for a new guide element
 */

/** In: prefix ("side", "post", "pair", "rect", "eye").
 * Out: a practically unique id string.
 * Why: guide ids must stay unique within a set (validGuideSet); placed guides
 *   and preset guides share one id scheme. */
export function guideId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
