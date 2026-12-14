/**
 * shapes.js: the hitbox shape model and cleaning saved shape data.
 *
 * INDEX
 *   SHAPE_TYPES     the four shape types, in a fixed order
 *   MAX_VERTICES    most vertices a polygon or freehand shape keeps
 *   normaliseShape  validated, cleaned copy of raw shape data, or null
 *   _cleanPoints    internal: finite, de-duplicated flat point list, or null
 *   _decimate       internal: evenly keep at most `max` vertices
 *   _hasArea        internal: whether an outline is not all on one line
 *
 * NOTES
 *   Shapes are plain data in one local 2D space (units-agnostic numbers; in
 *   practice a bone's local space, see bone-space.js):
 *     { type: "rect",     x, y, w, h }          corner (x, y), w > 0, h > 0
 *     { type: "ellipse",  cx, cy, rx, ry }      centre, radii > 0, axis-aligned
 *     { type: "polygon",  points: [x, y, ...] } >= 3 vertices, closed implicitly
 *     { type: "freehand", points: [x, y, ...] } a drawn lasso, closed implicitly
 *   Every other function in src/drawing/ trusts shapes that went through
 *   normaliseShape (or were built in this exact form).
 */

export const SHAPE_TYPES = Object.freeze(["rect", "ellipse", "polygon", "freehand"]);
export const MAX_VERTICES = 2048;

/** In: raw: anything (usually parsed JSON from a saved file).
 * Out: a new shape with only the documented fields, or null when it is unusable
 *   (unknown type, non-finite numbers, zero size, fewer than 3 distinct vertices).
 * Why: loaders and the runtime must be able to trust shapes without re-checking;
 *   negative rect sizes / radii are flipped, vertex counts capped at MAX_VERTICES. */
export function normaliseShape(raw) {
  if (!raw || typeof raw !== "object") return null;
  switch (raw.type) {
    case "rect": {
      let { x, y, w, h } = raw;
      if (![x, y, w, h].every(Number.isFinite)) return null;
      if (w < 0) { x += w; w = -w; }
      if (h < 0) { y += h; h = -h; }
      return w > 0 && h > 0 ? { type: "rect", x, y, w, h } : null;
    }
    case "ellipse": {
      const { cx, cy } = raw;
      const rx = Math.abs(raw.rx), ry = Math.abs(raw.ry);
      if (![cx, cy, rx, ry].every(Number.isFinite)) return null;
      return rx > 0 && ry > 0 ? { type: "ellipse", cx, cy, rx, ry } : null;
    }
    case "polygon":
    case "freehand": {
      const points = _cleanPoints(raw.points);
      return points ? { type: raw.type, points } : null;
    }
    default:
      return null;
  }
}

/** In: raw: expected a flat [x, y, ...] array; anything else is rejected.
 * Out: new flat array without non-finite pairs, repeated neighbours or a closing
 *   copy of the first vertex, capped at MAX_VERTICES; null if < 3 vertices or no area.
 * Why: saved or hand-edited data may hold junk; outlines must be closed polygons. */
function _cleanPoints(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const x = raw[i], y = raw[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const n = out.length;
    if (n && out[n - 2] === x && out[n - 1] === y) continue;
    out.push(x, y);
  }
  while (out.length > 2 && out[out.length - 2] === out[0] && out[out.length - 1] === out[1]) out.length -= 2;
  if (out.length < 6) return null;
  const pts = out.length > MAX_VERTICES * 2 ? _decimate(out, MAX_VERTICES) : out;
  return _hasArea(pts) ? pts : null;
}

/** In: pts: flat point list with more than `max` vertices; max >= 2.
 * Out: new flat list of `max` vertices spread evenly along the index range,
 *   keeping the first and last vertex.
 * Why: caps oversized saved strokes while keeping their overall outline
 *   (truncating would cut the shape off instead). */
function _decimate(pts, max) {
  const n = pts.length >> 1, out = new Array(max * 2);
  for (let i = 0; i < max; i++) {
    const k = Math.round((i * (n - 1)) / (max - 1));
    out[i * 2] = pts[k * 2];
    out[i * 2 + 1] = pts[k * 2 + 1];
  }
  return out;
}

/** In: pts: flat point list with no repeated neighbours (so vertex 1 != vertex 0).
 * Out: true when some vertex lies off the line through the first two.
 * Why: an all-collinear outline can never be hit, so it is junk to reject; a
 *   signed-area test would also reject figure-eights whose lobes cancel out. */
function _hasArea(pts) {
  const x0 = pts[0], y0 = pts[1], dx = pts[2] - x0, dy = pts[3] - y0;
  for (let i = 4; i < pts.length; i += 2) {
    if (dx * (pts[i + 1] - y0) - dy * (pts[i] - x0) !== 0) return true;
  }
  return false;
}
