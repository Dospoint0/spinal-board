/**
 * auto-size.js: sizing a character from a solved perspective: which height
 * applies, where its head and feet are inside its box, and how tall its box
 * must be where its feet stand.
 *
 * INDEX
 *   MIN_MARKER_GAP      smallest head-to-feet gap (fraction of the box height)
 *   characterMarkers    head/feet markers to use from a stored profile
 *   dragMarker          new value of a head or feet marker being dragged
 *   isDefaultMarkers    whether markers are (almost) the box edges
 *   resolveHeight       real height to use: sprite, character or scene default
 *   autoSizeBox         box height for a character standing at a point
 *   uprightHeightPx     canvas px height of an upright object at a canvas point
 *
 * NOTES
 *   ppm is frame px per metre of upright height at the feet (from
 *   solvePerspective's pxPerMeter); a frame's s converts frame px to canvas px.
 *   Markers are fractions of the sprite's box height from its top (0 = top).
 */

export const MIN_MARKER_GAP = 0.05;

/** In: head, foot: stored marker fractions (may be missing).
 * Out: { head, foot } to use; the box edges (0, 1) when unset or too close.
 * Why: props, hair or effects can make a sprite's box taller than the character. */
export function characterMarkers(head, foot) {
  const h = Number.isFinite(head) ? head : 0;
  const f = Number.isFinite(foot) ? foot : 1;
  return f - h > MIN_MARKER_GAP ? { head: h, foot: f } : { head: 0, foot: 1 };
}

/** In: which ("head" | "foot"), frac: pointer y as a fraction of the box,
 *   current marks { head, foot }.
 * Out: the new value for that marker.
 * Why: markers may sit slightly outside the box but never cross each other. */
export function dragMarker(which, frac, marks) {
  const v = Math.min(1.2, Math.max(-0.2, frac));
  return which === "head" ? Math.min(v, marks.foot - MIN_MARKER_GAP) : Math.max(v, marks.head + MIN_MARKER_GAP);
}

/** In: head, foot marker fractions.
 * Out: true when they are within 0.2 % of the box edges.
 * Why: such markers are not worth storing; the profile then drops them. */
export function isDefaultMarkers(head, foot) {
  return head < 0.002 && foot > 0.998;
}

/** In: spriteCm (per-sprite override), profileCm (per character asset),
 *   defaultCm (scene default); any may be missing.
 * Out: { cm, from: "sprite" | "character" | "scene" }.
 * Why: the most specific positive height wins; `from` lets the UI say which. */
export function resolveHeight(spriteCm, profileCm, defaultCm) {
  if (Number(spriteCm) > 0) return { cm: Number(spriteCm), from: "sprite" };
  if (Number(profileCm) > 0) return { cm: Number(profileCm), from: "character" };
  return { cm: defaultCm, from: "scene" };
}

/** In: { boxH, aspect (box width / height), head, foot, ppm (at the feet, 1 m),
 *   heightM, charScale, override, relative (solve is relative), relK (anchor or null),
 *   frameScale (frame -> canvas), canvasH }.
 * Out: { invalid, relK, anchored, boxH }: invalid when the feet have no usable
 *   scale (box kept); anchored when relK was just set from this box.
 * Why: the character's px height is ppm × height × scales; on relative guides
 *   the first character sized sets the overall scale. */
export function autoSizeBox(s) {
  let ppm = s.ppm;
  if (!(ppm > 0 && Number.isFinite(ppm))) return { invalid: true, relK: s.relK, anchored: false, boxH: s.boxH };
  let relK = s.relK;
  let anchored = false;
  if (s.relative) {
    if (!(relK > 0)) {
      relK = s.boxH * (s.foot - s.head) / (s.frameScale * ppm * s.heightM * s.charScale * s.override);
      anchored = true;
    }
    ppm *= relK;
  }
  const charPx = ppm * s.heightM * s.charScale * s.override * s.frameScale;
  const boxH = Math.min(s.canvasH * 5, Math.max(1, 1 / s.aspect, charPx / (s.foot - s.head)));
  return { invalid: false, relK, anchored, boxH };
}

/** In: solved (solvePerspective result, absolute or relative), relK (or null),
 *   frame f, canvas px (x, y), height cm.
 * Out: canvas px height; 0 above the horizon; null on relative guides not yet anchored.
 * Why: the height ruler under the mouse. Runs every overlay frame: no allocation. */
export function uprightHeightPx(solved, relK, f, x, y, cm) {
  if (solved.status === "relative" && !(relK > 0)) return null;
  const ppm = solved.pxPerMeter((x - f.ox) / f.s, (y - f.oy) / f.s, relK);
  if (!(ppm > 0)) return 0;
  return ppm * (cm / 100) * f.s;
}
