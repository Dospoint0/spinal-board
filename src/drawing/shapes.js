/**
 * shapes.js: the saved hitbox shape model and cleaning saved shape data.
 *
 * INDEX
 *   SHAPE_TYPES     the two saved shape types, in a fixed order
 *   MAX_VERTICES    most vertices a saved shape keeps
 *   normaliseShape  validated, cleaned copy of raw shape data, or null
 *   _cleanPolygon   internal: cleaned closed outline with area, or null
 *   _cleanPath      internal: finite, de-duplicated flat point list
 *   _decimate       internal: evenly keep at most `max` vertices
 *   _hasArea        internal: whether an outline is not all on one line
 *
 * NOTES
 *   Saved shapes are plain data in one local 2D space (units-agnostic numbers;
 *   in practice a bone's local space, see bone-space.js):
 *     { type: "polygon", points: [x, y, ...] }         >= 3 vertices, closed implicitly, has area
 *     { type: "stroke",  points: [x, y, ...], width }  >= 1 vertex, open polyline, width > 0
 *   `width` is the stroke's full thickness (round pen: radius = width / 2).
 *   Rectangles, squares, circles/ellipses and lassos are drawing aids only
 *   (drawing-aids.js); they are committed as polygons. Every other function in
 *   src/drawing/ trusts shapes that went through normaliseShape (or were built
 *   in this exact form).
 */

export const SHAPE_TYPES = Object.freeze(["polygon", "stroke"]);
export const MAX_VERTICES = 2048;

/** In: raw: anything (usually parsed JSON from a saved file).
 * Out: a new shape with only the documented fields, or null when it is unusable
 *   (type other than polygon/stroke, bad points, width not finite and > 0).
 * Why: loaders and the runtime must be able to trust shapes without re-checking;
 *   vertex counts are capped at MAX_VERTICES. */
export function normaliseShape(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (raw.type === "polygon") {
    const points = _cleanPolygon(raw.points);
    return points ? { type: "polygon", points } : null;
  }
  if (raw.type === "stroke") {
    const { width } = raw;
    if (!Number.isFinite(width) || width <= 0) return null;
    const path = _cleanPath(raw.points);
    if (!path || path.length < 2) return null;
    const points = path.length > MAX_VERTICES * 2 ? _decimate(path, MAX_VERTICES) : path;
    return { type: "stroke", points, width };
  }
  return null;
}

/** In: raw: expected a flat [x, y, ...] array; anything else is rejected.
 * Out: cleaned list (see _cleanPath) without a closing copy of the first vertex,
 *   capped at MAX_VERTICES; null if < 3 vertices or all on one line.
 * Why: polygons are closed implicitly, and an outline without area can never be hit. */
function _cleanPolygon(raw) {
  const out = _cleanPath(raw);
  if (!out) return null;
  while (out.length > 2 && out[out.length - 2] === out[0] && out[out.length - 1] === out[1]) out.length -= 2;
  if (out.length < 6) return null;
  const pts = out.length > MAX_VERTICES * 2 ? _decimate(out, MAX_VERTICES) : out;
  return _hasArea(pts) ? pts : null;
}

/** In: raw: expected a flat [x, y, ...] array; anything else is rejected.
 * Out: new flat array without non-finite pairs or repeated neighbours (not
 *   capped); null for a non-array.
 * Why: saved or hand-edited data may hold junk; a stroke may end where it began,
 *   so only polygons strip a closing copy (in _cleanPolygon). */
function _cleanPath(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const x = raw[i], y = raw[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const n = out.length;
    if (n && out[n - 2] === x && out[n - 1] === y) continue;
    out.push(x, y);
  }
  return out;
}

/** In: pts: flat point list with more than `max` vertices; max >= 2.
 * Out: new flat list of `max` vertices spread evenly along the index range,
 *   keeping the first and last vertex.
 * Why: caps oversized saved shapes while keeping their overall form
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
